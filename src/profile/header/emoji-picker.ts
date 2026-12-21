// Emoji picker for the status editor (status.ts): search, categories, recent picks and skin tones.
// Hand-rolled rather than a web component: content scripts can't define custom elements in
// Chrome (customElements is null there). The list comes from unicode-emoji-json, trimmed at build
// time (vite.config.ts, `virtual:ir-emoji`), so nothing is fetched while it runs.
import groups from 'virtual:ir-emoji';
import { setHTML } from '../../core/html';

interface Options {
  onPick: (emoji: string) => void;
}

const RECENT_KEY = 'intra-reimagined:emoji-recent';
const TONE_KEY = 'intra-reimagined:emoji-tone';
const MAX_RECENT = 18;
const PICTO = /\p{Extended_Pictographic}|\p{Regional_Indicator}|^[0-9#*]️?⃣$/u; // the last: keycaps (1️⃣)
const TONES = ['', '\u{1F3FB}', '\u{1F3FC}', '\u{1F3FD}', '\u{1F3FE}', '\u{1F3FF}'];
const TONE_SAMPLE = '✋';
/** One emoji per group for its tab. */
const GROUP_ICON: Record<string, string> = {
  'Smileys & Emotion': '😀',
  'People & Body': '👋',
  'Animals & Nature': '🐻',
  'Food & Drink': '🍔',
  'Travel & Places': '✈️',
  Activities: '⚽',
  Objects: '💡',
  Symbols: '❤️',
  Flags: '🏁',
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Our own page storage only ever holds what we wrote, but intra's scripts share it: check on read. */
function load<T>(key: string, check: (v: unknown) => v is T, fallback: T): T {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null');
    return check(v) ? v : fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage blocked: recents just aren't kept */
  }
}
const isRecent = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length <= MAX_RECENT && v.every((e) => typeof e === 'string' && e.length <= 32 && PICTO.test(e));
const isTone = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < TONES.length;

/** The emoji in skin tone `t` (0 = default): the modifier goes after each person in it (couples have
 * two), but not on the handshake that joins two people holding hands. */
function withTone(e: string, t: number) {
  if (!t) return e;
  const parts = e.split('\u200D');
  return parts
    .map((p) => (parts.length > 1 && p === '🤝' ? p : p.replace(/^(\p{Emoji_Modifier_Base})\uFE0F?/u, `$1${TONES[t]}`)))
    .join('\u200D');
}

/** Builds the picker inside `host` (a shadow root's element; styles: EMOJI_PICKER_CSS). */
export function mountEmojiPicker(host: HTMLElement, o: Options) {
  let tone = load(TONE_KEY, isTone, 0);
  let recent = load(RECENT_KEY, isRecent, ['💻', '📚', '🎧', '☕', '🍔', '🤝', '🔥', '🐛', '😴', '🏠']);

  const cell = (e: string, name: string, toned?: boolean) => {
    const shown = toned ? withTone(e, tone) : e;
    return `<button type="button" class="e" data-e="${esc(e)}"${toned ? ' data-tone="1"' : ''} data-name="${esc(name)}" title="${esc(name)}">${esc(shown)}</button>`;
  };

  setHTML(
    host,
    `<div class="ep-top">
      <input class="ep-search" type="search" placeholder="Search emoji" aria-label="Search emoji" autocomplete="off">
      <button type="button" class="ep-tone" aria-label="Skin tone" title="Skin tone">${withTone(TONE_SAMPLE, tone)}</button>
      <div class="ep-tones" hidden>${TONES.map((_, i) => `<button type="button" data-t="${i}" aria-label="Skin tone ${i || 'default'}">${withTone(TONE_SAMPLE, i)}</button>`).join('')}</div>
    </div>
    <nav class="ep-tabs">
      <button type="button" data-go="recent" title="Recent">🕘</button>
      ${groups.map(([g], i) => `<button type="button" data-go="${i}" title="${esc(g)}">${GROUP_ICON[g] ?? esc(groups[i][1][0]?.[0] ?? '')}</button>`).join('')}
    </nav>
    <div class="ep-scroll">
      <section data-g="recent"><h4>Recent</h4><div class="ep-grid recent"></div></section>
      ${groups.map(([g, list], i) => `<section data-g="${i}"><h4>${esc(g)}</h4><div class="ep-grid">${list.map(([e, n, t]) => cell(e, n, !!t)).join('')}</div></section>`).join('')}
      <p class="ep-none" hidden>No emoji found</p>
    </div>`,
  );
  const $ = <T extends Element>(s: string) => host.querySelector<T>(s)!;
  const search = $<HTMLInputElement>('.ep-search');
  const scroller = $<HTMLElement>('.ep-scroll');

  const paintRecent = () => {
    const names = new Map(groups.flatMap(([, l]) => l.map(([e, n]) => [e, n] as const)));
    setHTML($('.ep-grid.recent'), recent.map((e) => cell(e, names.get(e) ?? e)).join(''));
  };
  paintRecent();

  const filter = () => {
    const words = search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    let any = false;
    for (const sec of host.querySelectorAll<HTMLElement>('section')) {
      if (sec.dataset.g === 'recent') {
        sec.hidden = words.length > 0;
        continue;
      }
      let shown = 0;
      for (const b of sec.querySelectorAll<HTMLElement>('.e')) {
        const name = b.dataset.name!.toLowerCase();
        const hit = words.every((w) => name.includes(w));
        b.hidden = !hit;
        if (hit) shown++;
      }
      sec.hidden = !shown;
      any ||= shown > 0;
    }
    $<HTMLElement>('.ep-none').hidden = any || !words.length;
    scroller.scrollTop = 0;
  };
  search.addEventListener('input', filter);
  search.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    host.querySelector<HTMLElement>('section:not([hidden]) .e:not([hidden])')?.click();
  });

  const setTone = (t: number) => {
    tone = t;
    save(TONE_KEY, t);
    $('.ep-tone').textContent = withTone(TONE_SAMPLE, t);
    for (const b of host.querySelectorAll<HTMLElement>('.e[data-tone]')) b.textContent = withTone(b.dataset.e!, t);
  };

  host.addEventListener('click', (ev) => {
    const t = ev.target as Element;
    const pick = t.closest<HTMLElement>('.e');
    if (pick) {
      const e = pick.dataset.tone ? withTone(pick.dataset.e!, tone) : pick.dataset.e!;
      recent = [e, ...recent.filter((r) => r !== e)].slice(0, MAX_RECENT);
      save(RECENT_KEY, recent);
      paintRecent();
      return o.onPick(e);
    }
    const go = t.closest<HTMLElement>('[data-go]')?.dataset.go;
    if (go) {
      if (search.value) {
        search.value = '';
        filter();
      }
      const sec = host.querySelector<HTMLElement>(`section[data-g="${go}"]`);
      if (sec) scroller.scrollTop = sec.offsetTop - scroller.offsetTop;
      return;
    }
    if (t.closest('.ep-tone')) {
      $<HTMLElement>('.ep-tones').hidden = !$<HTMLElement>('.ep-tones').hidden;
      return;
    }
    const tn = t.closest<HTMLElement>('[data-t]')?.dataset.t;
    if (tn !== undefined) {
      setTone(Number(tn));
      $<HTMLElement>('.ep-tones').hidden = true;
    }
  });

  return { focus: () => search.focus() };
}

export const EMOJI_PICKER_CSS = `
.ep { margin-top: 8px; border-radius: 12px; border: 1px solid rgba(var(--ir-ink), 0.12); background: rgba(var(--ir-ink), 0.03); overflow: hidden; }
.ep[hidden] { display: none; }
.ep-top { position: relative; display: flex; gap: 6px; padding: 8px 8px 4px; }
.ep-search { flex: 1; min-width: 0; padding: 7px 10px; font-size: 14px; }
.ep-tone { width: 34px; flex: none; border-radius: 8px; border: 1px solid rgba(var(--ir-ink), 0.12); background: none; font-size: 17px; cursor: pointer; padding: 0; }
.ep-tones {
  position: absolute; right: 8px; top: 44px; z-index: 1; display: flex; gap: 2px; padding: 4px; border-radius: 10px;
  background: var(--ir-surface); border: 1px solid rgba(var(--ir-ink), 0.14); box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
}
.ep-tones[hidden] { display: none; }
.ep-tones button { width: 32px; height: 32px; border: 0; border-radius: 8px; background: none; font-size: 18px; cursor: pointer; padding: 0; }
.ep-tones button:hover { background: rgba(var(--ir-ink), 0.08); }
.ep-tabs { display: flex; justify-content: space-between; padding: 2px 6px; border-bottom: 1px solid rgba(var(--ir-ink), 0.08); }
.ep-tabs button { flex: 1; height: 30px; border: 0; border-radius: 8px; background: none; font-size: 16px; cursor: pointer; padding: 0; filter: grayscale(0.6); opacity: 0.8; }
.ep-tabs button:hover { filter: none; opacity: 1; background: rgba(var(--ir-ink), 0.06); }
.ep-scroll { position: relative; height: 232px; overflow-y: auto; padding: 0 6px 8px; overscroll-behavior: contain; }
.ep-scroll section[hidden] { display: none; }
.ep-scroll h4 {
  position: sticky; top: 0; margin: 0; padding: 8px 4px 4px; font-size: 12px; font-weight: 600;
  color: var(--ir-muted); background: var(--ir-surface); z-index: 0;
}
.ep-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(34px, 1fr)); }
.ep-grid .e { height: 34px; border: 0; border-radius: 8px; background: none; font-size: 21px; line-height: 1; cursor: pointer; padding: 0; }
.ep-grid .e[hidden] { display: none; }
.ep-grid .e:hover, .ep-grid .e:focus-visible { background: rgba(var(--ir-ink), 0.09); }
.ep-none { margin: 24px 0; text-align: center; color: var(--ir-muted); font-size: 14px; }
`;
