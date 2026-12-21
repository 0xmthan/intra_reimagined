// Custom profile photos: upload your own picture (or GIF) through our server and everyone using
// Intra Reimagined sees it instead of intra's photo. Intra itself never changes.
//
// The editor is opened by the camera button on your own profile photo. The server checks and
// stores the image (server/routes/profile.ts, with the banners' upload rules); here we only
// turn and shrink it (image.ts) and check its type and size before uploading.
import { setHTML } from '../../core/html';
import { rememberedLogin } from '../../core/me';
import { AVATAR_MAX_BYTES, BANNER_TYPES, checkAvatarUrl, saveAvatar } from '../data';
import { dataUrl, prepareImage } from './image';

interface Options {
  /** Current custom photo URL, or null when intra's photo is used. */
  current: string | null;
  /** intra's own photo, for the "default" preview. */
  intraPhoto?: string;
  onSaved: (url: string | null) => void;
}

// Last known custom photo per login, so it shows from the first paint (the URL only; the image
// itself is cached by the browser, forever, since its name is its hash).
const CACHE = 'intra-reimagined:avatar:';
/** Photos are shrunk to this before uploading: plenty for the full-screen view (click on the photo). */
const MAX_SIDE = 1024;

export function cachedAvatar(login: string): string | null | undefined {
  try {
    const v = localStorage.getItem(CACHE + login);
    // intra's own scripts can write this page's storage too: only accept one of our image URLs.
    return v === null ? undefined : (checkAvatarUrl(v) ?? undefined);
  } catch {
    return undefined;
  }
}

export function cacheAvatar(login: string, url: string | null) {
  try {
    if (url) localStorage.setItem(CACHE + login, url);
    else localStorage.removeItem(CACHE + login);
  } catch {
    /* ignore */
  }
  if (login === rememberedLogin()) applyOwnAvatar();
}

/** Your photo in intra's account menu (sidebar), from the cache: on every page. */
export function applyOwnAvatar() {
  const me = rememberedLogin();
  const url = me ? cachedAvatar(me) : undefined;
  for (const el of document.querySelectorAll<HTMLElement>('.user-profile-picture')) {
    if (url) {
      el.dataset.irIntraPhoto ??= el.style.backgroundImage; // intra's own, to go back to
      el.style.setProperty('background-image', `url("${url}")`, 'important');
      el.style.setProperty('background-size', 'cover', 'important');
      el.style.setProperty('background-position', 'center', 'important');
    } else if (el.dataset.irIntraPhoto !== undefined) {
      el.style.removeProperty('background-size');
      el.style.removeProperty('background-position');
      el.style.setProperty('background-image', el.dataset.irIntraPhoto); // without our !important
      delete el.dataset.irIntraPhoto;
    }
  }
}

const HOST = 'ir-avatar-editor';
const cssUrl = (u: string) => `url("${u.replace(/["\\\n]/g, '')}")`;

export function openAvatarEditor(o: Options) {
  if (document.querySelector(HOST)) return;
  const host = document.createElement(HOST);
  const root = host.attachShadow({ mode: 'open' });
  setHTML(
    root,
    `<style>${CSS}</style>
    <div class="backdrop">
      <div class="card" role="dialog" aria-modal="true" aria-labelledby="t">
        <h2 id="t">Profile photo</h2>
        <p class="sub">Shown instead of your intra photo to everyone using Intra Reimagined. Intra itself doesn't change.</p>
        <div class="preview"><span class="tag"></span></div>
        <div class="choices">
          <button class="choice" data-pick="intra">
            <span class="thumb intra"></span>
            <span><b>Intra photo</b><small>Your photo from intra (default)</small></span>
          </button>
          <button class="choice" data-pick="file">
            <span class="thumb custom"><span class="plus">+</span></span>
            <span><b>Your own image or GIF</b><small>PNG, JPG, GIF or WebP · square looks best</small></span>
          </button>
        </div>
        <input type="file" accept="${BANNER_TYPES.join(',')}" hidden>
        <p class="error" role="alert"></p>
        <div class="actions">
          <button class="ghost" data-act="cancel">Cancel</button>
          <button class="primary" data-act="save" disabled>Save</button>
        </div>
      </div>
    </div>`,
  );
  const $ = <T extends Element>(s: string) => root.querySelector<T>(s)!;

  // pending: what Save would do. undefined = nothing changed.
  let pending: { file: File | null } | undefined;
  const intra = o.intraPhoto ? cssUrl(o.intraPhoto) : 'none';
  $<HTMLElement>('.thumb.intra').style.backgroundImage = intra;

  const show = (url: string | null, label: string) => {
    $<HTMLElement>('.preview').style.backgroundImage = url ? cssUrl(url) : intra;
    $('.tag').textContent = label;
    root.querySelectorAll('.choice').forEach((c) => c.classList.toggle('on', (c as HTMLElement).dataset.pick === (url ? 'file' : 'intra')));
    if (url) $<HTMLElement>('.thumb.custom').style.backgroundImage = cssUrl(url);
  };
  const error = (msg: string) => ($('.error').textContent = msg);
  show(o.current, o.current ? 'Your photo' : 'Intra photo');

  const input = $<HTMLInputElement>('input[type=file]');
  let picks = 0; // getting a photo ready takes a moment: only the last choice counts
  root.addEventListener('click', (e) => {
    const t = e.target as Element;
    const pick = t.closest<HTMLElement>('[data-pick]')?.dataset.pick;
    if (pick === 'intra') {
      picks++;
      error('');
      pending = o.current ? { file: null } : undefined;
      show(null, 'Intra photo');
      $<HTMLButtonElement>('[data-act=save]').disabled = !pending;
    } else if (pick === 'file') input.click();
    else if (t.closest('[data-act=cancel]') || t === $('.backdrop')) close();
    else if (t.closest('[data-act=save]')) void save();
  });

  input.addEventListener('change', async () => {
    const picked = input.files?.[0];
    input.value = '';
    if (!picked) return;
    if (!BANNER_TYPES.includes(picked.type)) return error('Only PNG, JPG, GIF or WebP images.');
    error('');
    const mine = ++picks;
    let file: File;
    let preview: string;
    try {
      file = await prepareImage(picked, MAX_SIDE);
      preview = await dataUrl(file);
    } catch {
      if (mine === picks) error("Couldn't read that image. Try another one.");
      return;
    }
    if (mine !== picks) return;
    if (file.size > AVATAR_MAX_BYTES) return error(`Too big (${(file.size / 1024 / 1024).toFixed(1)} MB): up to 5 MB.`);
    pending = { file };
    show(preview, 'Preview');
    $<HTMLButtonElement>('[data-act=save]').disabled = false;
  });

  async function save() {
    if (!pending) return close();
    const btn = $<HTMLButtonElement>('[data-act=save]');
    btn.disabled = true;
    btn.textContent = 'Saving…';
    const r = await saveAvatar(pending.file);
    btn.textContent = 'Save';
    if ('error' in r) {
      btn.disabled = false;
      return error(r.error);
    }
    o.onSaved(r.url);
    close();
  }

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };
  function close() {
    document.removeEventListener('keydown', onKey, true);
    host.remove();
  }
  document.addEventListener('keydown', onKey, true);
  document.documentElement.append(host);
  $<HTMLButtonElement>('[data-pick=file]').focus();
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
  width: min(440px, 100%); box-sizing: border-box; max-height: calc(100vh - 32px); overflow: auto;
  padding: 24px; border-radius: 16px; background: var(--ir-surface); border: 1px solid rgba(var(--ir-ink), 0.09);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
}
h2 { margin: 0 0 4px; font-size: 20px; font-weight: 600; }
.sub { margin: 0 0 16px; color: var(--ir-muted); font-size: 14px; }
.preview {
  position: relative; width: 160px; height: 160px; margin: 0 auto; border-radius: 50%; overflow: hidden;
  background: var(--ir-surface-2) center / cover no-repeat; box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35);
}
.tag {
  position: absolute; left: 50%; bottom: 10px; transform: translateX(-50%); padding: 3px 10px; border-radius: 999px;
  background: rgba(0, 0, 0, 0.55); font-size: 12px; color: #fff; white-space: nowrap;
}
.choices { display: grid; gap: 8px; margin-top: 16px; }
.choice {
  display: flex; align-items: center; gap: 12px; padding: 10px; border-radius: 12px; text-align: left;
  background: rgba(var(--ir-ink), 0.04); border: 1px solid rgba(var(--ir-ink), 0.08); color: inherit;
  font: inherit; cursor: pointer;
}
.choice:hover { background: rgba(var(--ir-ink), 0.07); }
.choice.on { border-color: var(--ir-accent); background: rgba(var(--ir-accent-rgb), 0.1); }
.choice b { display: block; font-weight: 600; }
.choice small { display: block; color: var(--ir-muted); font-size: 12.5px; }
.thumb {
  flex: none; width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center;
  background: var(--ir-surface-3) center / cover no-repeat;
}
.plus { font-size: 22px; color: var(--ir-muted); }
.thumb.custom[style*="url"] .plus { display: none; }
.error { min-height: 1.2em; margin: 10px 0 0; color: #ff7a7a; font-size: 13.5px; }
.actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px; }
.actions button { font: inherit; font-weight: 600; padding: 9px 18px; border-radius: 10px; border: 0; cursor: pointer; }
.ghost { background: rgba(var(--ir-ink), 0.07); color: var(--ir-text); }
.ghost:hover { background: rgba(var(--ir-ink), 0.12); }
.primary { background: var(--ir-accent); color: #fff; }
.primary:disabled { opacity: 0.45; cursor: default; }
:focus-visible { outline: 2px solid var(--ir-accent); outline-offset: 2px; }
@keyframes fade { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .backdrop { animation: none; } }
`;
