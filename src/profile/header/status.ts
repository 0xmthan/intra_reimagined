// Profile status: a short note (an emoji and/or a line of text) in a bubble above the photo, seen
// by everyone using Intra Reimagined who visits the profile, like a Discord or WhatsApp status.
// The bubble on your own profile opens this editor. The server checks and stores it
// (server/lib/status.ts); here we only keep the input within the same limits.
import { setHTML } from '../../core/html';
import { STATUS_MAX_TEXT, saveStatus, type ProfileStatus } from '../data';
import { EMOJI_PICKER_CSS, mountEmojiPicker } from './emoji-picker';

interface Options {
  current: ProfileStatus | null;
  onSaved: (s: ProfileStatus | null) => void;
}

const HOST = 'ir-status-editor';
const HOUR = 3_600_000;
const PRESETS: { emoji: string; text: string; clear: string }[] = [
  { emoji: '💻', text: 'Coding', clear: '4h' },
  { emoji: '🎧', text: 'Focus mode, ping me later', clear: '1h' },
  { emoji: '🤝', text: 'Open to help, come by', clear: 'today' },
  { emoji: '🔍', text: 'Looking for evaluators', clear: 'today' },
  { emoji: '🍔', text: 'At lunch', clear: '1h' },
  { emoji: '🏖️', text: 'Away', clear: 'never' },
];
const CLEAR: { id: string; label: string }[] = [
  { id: 'never', label: "Don't clear" },
  { id: '30m', label: '30 minutes' },
  { id: '1h', label: '1 hour' },
  { id: '4h', label: '4 hours' },
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This week' },
];

/** When a "clear after" choice ends, from now; null = never. "Today" is local midnight. */
function clearAt(id: string, now = Date.now()): number | null {
  switch (id) {
    case '30m':
      return now + HOUR / 2;
    case '1h':
      return now + HOUR;
    case '4h':
      return now + 4 * HOUR;
    case 'today': {
      const d = new Date(now);
      d.setHours(24, 0, 0, 0);
      return d.getTime();
    }
    case 'week':
      return now + 7 * 24 * HOUR - 60_000;
    default:
      return null;
  }
}

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const graphemes = (s: string) => [...segmenter.segment(s)].map((g) => g.segment);

/** "clears in 2h", "clears at 18:30", "clears Tue" (for the bubble's tooltip). */
export function clearsIn(at: number | null, now = Date.now()): string | undefined {
  if (at === null) return undefined;
  const left = at - now;
  if (left < HOUR) return `Clears in ${Math.max(1, Math.round(left / 60_000))} min`;
  if (left < 6 * HOUR) return `Clears in ${Math.round(left / HOUR)}h`;
  const d = new Date(at);
  if (d.toDateString() === new Date(now).toDateString() || left < 24 * HOUR)
    return `Clears at ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  return `Clears ${d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}`;
}

export function openStatusEditor(o: Options) {
  if (document.querySelector(HOST)) return;
  const host = document.createElement(HOST);
  const root = host.attachShadow({ mode: 'open' });
  setHTML(
    root,
    `<style>${CSS}</style>
    <div class="backdrop">
      <div class="card" role="dialog" aria-modal="true" aria-labelledby="t">
        <h2 id="t">Set a status</h2>
        <p class="sub">Shown above your photo to everyone using Intra Reimagined.</p>
        <div class="row">
          <button type="button" class="emoji" aria-label="Pick an emoji" aria-expanded="false"></button>
          <input class="text" type="text" autocomplete="off" maxlength="${STATUS_MAX_TEXT * 2}" placeholder="What's up?" aria-label="Status">
          <span class="count"></span>
        </div>
        <div class="ep" hidden></div>
        <button type="button" class="no-emoji" data-act="no-emoji" hidden>Remove emoji</button>
        <div class="presets">${PRESETS.map((p, i) => `<button class="preset" data-preset="${i}"><span>${p.emoji}</span>${p.text}</button>`).join('')}</div>
        <label class="clear">Clear after
          <select>${CLEAR.map((c) => `<option value="${c.id}">${c.label}</option>`).join('')}</select>
        </label>
        <p class="error" role="alert"></p>
        <div class="actions">
          ${o.current ? '<button class="ghost danger" data-act="remove">Clear status</button>' : '<span></span>'}
          <span class="buttons">
            <button class="ghost" data-act="cancel">Cancel</button>
            <button class="primary" data-act="save">Save</button>
          </span>
        </div>
      </div>
    </div>`,
  );
  const $ = <T extends Element>(s: string) => root.querySelector<T>(s)!;
  const emojiBtn = $<HTMLButtonElement>('button.emoji');
  const panel = $<HTMLElement>('.ep');
  let emoji = o.current?.emoji ?? '';
  const picker = mountEmojiPicker(panel, {
    onPick: (e) => {
      emoji = e;
      togglePicker(false);
      update();
      text.focus();
    },
  });
  const togglePicker = (open = panel.hidden) => {
    panel.hidden = !open;
    emojiBtn.setAttribute('aria-expanded', String(open));
    if (open) picker.focus();
  };
  const text = $<HTMLInputElement>('input.text');
  const clear = $<HTMLSelectElement>('select');
  const save = $<HTMLButtonElement>('[data-act=save]');
  const error = (msg: string) => ($('.error').textContent = msg);

  text.value = o.current?.text ?? '';
  // Keep the current expiry if it has one: the closest choice that doesn't outlast it.
  clear.value = o.current?.expiresAt == null ? (o.current ? 'never' : '4h') : 'today';
  if (o.current?.expiresAt != null) {
    const fits = CLEAR.filter((c) => c.id !== 'never').map((c) => ({ id: c.id, at: clearAt(c.id)! }));
    clear.value = fits.reduce((a, b) => (Math.abs(b.at - o.current!.expiresAt!) < Math.abs(a.at - o.current!.expiresAt!) ? b : a)).id;
  }

  const update = () => {
    const n = graphemes(text.value.replace(/\s+/g, ' ').trim()).length;
    const count = $('.count');
    count.textContent = n > STATUS_MAX_TEXT - 20 ? String(STATUS_MAX_TEXT - n) : '';
    count.classList.toggle('over', n > STATUS_MAX_TEXT);
    save.disabled = n > STATUS_MAX_TEXT || (!emoji && !n);
    emojiBtn.textContent = emoji || '🙂';
    emojiBtn.classList.toggle('placeholder', !emoji);
    $<HTMLElement>('.no-emoji').hidden = !emoji;
  };
  text.addEventListener('input', update);
  text.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !save.disabled) void submit();
  });
  update();

  root.addEventListener('click', (e) => {
    const t = e.target as Element;
    if (t.closest('.ep')) return; // the picker handles its own clicks
    const preset = t.closest<HTMLElement>('[data-preset]')?.dataset.preset;
    if (t.closest('button.emoji')) togglePicker();
    else if (t.closest('[data-act=no-emoji]')) {
      emoji = '';
      update();
    } else if (preset) {
      const p = PRESETS[Number(preset)];
      emoji = p.emoji;
      text.value = p.text;
      clear.value = p.clear;
      update();
      save.focus();
    } else if (t.closest('[data-act=cancel]') || t === $('.backdrop')) close();
    else if (t.closest('[data-act=save]')) void submit();
    else if (t.closest('[data-act=remove]')) void submit(true);
  });

  async function submit(remove = false) {
    const s: ProfileStatus | null = remove
      ? null
      : { emoji: emoji || null, text: text.value.replace(/\s+/g, ' ').trim() || null, expiresAt: clearAt(clear.value) };
    if (s && !s.emoji && !s.text) return remove || close();
    const btn = remove ? $<HTMLButtonElement>('[data-act=remove]') : save;
    const label = btn.textContent;
    root.querySelectorAll('button').forEach((b) => (b.disabled = true));
    btn.textContent = 'Saving…';
    const r = await saveStatus(s);
    btn.textContent = label;
    root.querySelectorAll('button').forEach((b) => (b.disabled = false));
    if ('error' in r) {
      update();
      return error(r.error);
    }
    o.onSaved(r.status);
    close();
  }

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    if (!panel.hidden) return togglePicker(false), emojiBtn.focus();
    close();
  };
  function close() {
    document.removeEventListener('keydown', onKey, true);
    host.remove();
  }
  document.addEventListener('keydown', onKey, true);
  document.documentElement.append(host);
  text.focus();
}

const CSS = `
:host { all: initial; }
.backdrop {
  position: fixed; inset: 0; z-index: 2147483000; display: grid; place-items: center; padding: 16px;
  background: rgba(0, 0, 0, 0.6); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
  font: 15px/1.45 futura-pt, Helvetica, Arial, sans-serif; color: var(--ir-text);
  animation: fade 140ms ease-out;
}
.card {
  width: min(480px, 100%); box-sizing: border-box; max-height: calc(100vh - 32px); overflow: auto;
  padding: 24px; border-radius: 16px; background: var(--ir-surface); border: 1px solid rgba(var(--ir-ink), 0.09);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
}
h2 { margin: 0 0 4px; font-size: 20px; font-weight: 600; }
.sub { margin: 0 0 16px; color: var(--ir-muted); font-size: 14px; }
input, select {
  font: inherit; color: inherit; box-sizing: border-box; border-radius: 10px;
  background: rgba(var(--ir-ink), 0.05); border: 1px solid rgba(var(--ir-ink), 0.12);
}
.row { position: relative; display: flex; gap: 8px; }
.emoji {
  width: 46px; flex: none; text-align: center; font-size: 21px; line-height: 1; padding: 0; cursor: pointer;
  border-radius: 10px; background: rgba(var(--ir-ink), 0.05); border: 1px solid rgba(var(--ir-ink), 0.12);
}
.emoji:hover, .emoji[aria-expanded="true"] { border-color: var(--ir-accent); }
.emoji.placeholder { filter: grayscale(1); opacity: 0.55; }
.no-emoji { margin-top: 6px; padding: 0; border: 0; background: none; color: var(--ir-muted); font: inherit; font-size: 12.5px; cursor: pointer; }
.no-emoji:hover { color: var(--ir-text); }
.no-emoji[hidden] { display: none; }
.text { flex: 1; min-width: 0; padding: 9px 44px 9px 12px; }
.count { position: absolute; right: 12px; top: 50%; transform: translateY(-50%); font-size: 12.5px; color: var(--ir-muted); }
.count.over { color: #ff7a7a; }
.presets { display: grid; gap: 4px; margin-top: 12px; }
.preset {
  display: flex; align-items: center; gap: 10px; padding: 7px 10px; border-radius: 10px; text-align: left;
  background: none; border: 0; color: inherit; font: inherit; font-size: 14px; cursor: pointer;
}
.preset:hover { background: rgba(var(--ir-ink), 0.06); }
.preset span { font-size: 17px; }
.clear { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 14px; font-size: 14px; color: var(--ir-muted); }
.clear select { padding: 7px 10px; color: var(--ir-text); }
.error { min-height: 1.2em; margin: 10px 0 0; color: #ff7a7a; font-size: 13.5px; }
.actions { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 8px; flex-wrap: wrap; }
.buttons { display: flex; gap: 8px; margin-left: auto; }
.actions button { font: inherit; font-weight: 600; padding: 9px 18px; border-radius: 10px; border: 0; cursor: pointer; }
.ghost { background: rgba(var(--ir-ink), 0.07); color: var(--ir-text); }
.ghost:hover { background: rgba(var(--ir-ink), 0.12); }
.ghost.danger { color: #ff7a7a; }
.primary { background: var(--ir-accent); color: #fff; }
button:disabled { opacity: 0.45; cursor: default; }
:focus-visible { outline: 2px solid var(--ir-accent); outline-offset: 2px; }
@keyframes fade { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .backdrop { animation: none; } }
${EMOJI_PICKER_CSS}`;
