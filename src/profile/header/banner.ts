// Banner editor, opened by the pen button on your own profile header: keep your coalition's cover
// (the default) or upload your own image or GIF, then drag and zoom it in a frame shaped like your
// header (like Twitter's banner crop). The server checks and stores the image as is (GIFs keep
// moving) plus where it sits: a focal point in % and a zoom (server/lib/banners.ts). The header
// draws it with the same math as the frame here (hero.css, .custom-banner .cover).
import { setHTML } from '../../core/html';
import {
  BANNER_MAX_BYTES,
  BANNER_MAX_ZOOM,
  BANNER_TYPES,
  DEFAULT_BANNER_POSITION,
  saveBanner,
  saveBannerPosition,
  type BannerPosition,
  type CustomBanner,
} from '../data';
import { dataUrl, prepareImage } from './image';

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface Options {
  /** Current custom banner, or null when the coalition cover is used. */
  current: CustomBanner | null;
  /** The coalition cover, for the "default" preview. */
  coalCover?: string;
  /** intra's own "edit profile" page (the pen's old job), still reachable from here. */
  editHref?: string;
  /** The header on screen: the frame takes its shape, so what you see is what shows. */
  frame?: Rect;
  /** Your photo in the header, drawn as a guide in the frame. */
  avatar?: Rect;
  onSaved: (banner: CustomBanner | null) => void;
}

const HOST = 'ir-banner-editor';
// Sharp on wide screens, and any shape stays within the server's 8 megapixels (server/lib/banners.ts).
const MAX_SIDE = 2880;
const cssUrl = (u: string) => `url("${u.replace(/["\\\n]/g, '')}")`;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round = (v: number) => Math.round(v * 100) / 100;
const samePos = (a: BannerPosition, b: BannerPosition) => a.x === b.x && a.y === b.y && a.zoom === b.zoom;

export function openBannerEditor(o: Options) {
  if (document.querySelector(HOST)) return;
  const host = document.createElement(HOST);
  const root = host.attachShadow({ mode: 'open' });
  setHTML(
    root,
    `<style>${CSS}</style>
    <div class="backdrop">
      <div class="card" role="dialog" aria-modal="true" aria-labelledby="t">
        <h2 id="t">Profile banner</h2>
        <p class="sub">Shown behind your profile header to everyone using Intra Reimagined.</p>
        <div class="frame" tabindex="-1" aria-label="Banner position. Drag, scroll to zoom, or use the arrow keys.">
          <div class="img"></div>
          <div class="scrim"></div>
          <div class="ghost" hidden></div>
          <span class="tag"></span>
          <span class="hint" hidden>Drag to reposition</span>
        </div>
        <div class="tools" hidden>
          <span class="zi" aria-hidden="true">−</span>
          <input class="zoom" type="range" min="1" max="${BANNER_MAX_ZOOM}" step="0.01" value="1" aria-label="Zoom">
          <span class="zi big" aria-hidden="true">+</span>
          <button class="ghost-btn" data-act="reset">Reset</button>
        </div>
        <div class="choices">
          <button class="choice" data-pick="coal">
            <span class="thumb coal"></span>
            <span><b>Coalition</b><small>Your coalition's cover (default)</small></span>
          </button>
          <button class="choice" data-pick="file">
            <span class="thumb custom"><span class="plus">+</span></span>
            <span><b>Your own image or GIF</b><small>PNG, JPG, GIF or WebP · up to 10 MB · then drag and zoom to fit</small></span>
          </button>
        </div>
        <input type="file" accept="${BANNER_TYPES.join(',')}" hidden>
        <p class="error" role="alert"></p>
        <div class="actions">
          ${o.editHref ? `<a class="link" href="">Edit intra profile</a>` : '<span></span>'}
          <span class="buttons">
            <button class="ghost-btn" data-act="cancel">Cancel</button>
            <button class="primary" data-act="save" disabled>Save</button>
          </span>
        </div>
      </div>
    </div>`,
  );
  const $ = <T extends Element>(s: string) => root.querySelector<T>(s)!;
  if (o.editHref) $<HTMLAnchorElement>('.link').href = o.editHref;

  const frame = $<HTMLElement>('.frame');
  const img = $<HTMLElement>('.img');
  const zoom = $<HTMLInputElement>('.zoom');
  const saveBtn = $<HTMLButtonElement>('[data-act=save]');

  // The frame has the header's shape. On phones that's taller than wide: narrower then, so it fits.
  const aspect = o.frame && o.frame.width > 0 && o.frame.height > 0 ? o.frame.width / o.frame.height : 16 / 5;
  frame.style.aspectRatio = String(aspect);
  frame.style.width = `min(100%, ${aspect * 46}vh)`;
  // Your photo as a faint circle, where it sits in the header, so you can keep faces clear of it.
  if (o.frame && o.avatar && o.frame.width > 0) {
    const g = $<HTMLElement>('.ghost');
    const fx = (v: number) => `${(v / o.frame!.width) * 100}%`;
    const fy = (v: number) => `${(v / o.frame!.height) * 100}%`;
    g.style.left = fx(o.avatar.left - o.frame.left);
    g.style.top = fy(o.avatar.top - o.frame.top);
    g.style.width = fx(o.avatar.width);
    g.style.height = fy(o.avatar.height);
    g.hidden = false;
  }

  // What Save would do: the chosen image (file = new upload, null = coalition) and where it sits.
  let file: File | null | undefined; // undefined = image unchanged
  let src: string | null = o.current?.url ?? null; // what the frame shows (null = coalition cover)
  let pos: BannerPosition = { ...(o.current?.position ?? DEFAULT_BANNER_POSITION) };
  let natural: { w: number; h: number } | undefined; // the shown image's size, for drag math
  const coal = o.coalCover ? cssUrl(o.coalCover) : 'none';
  $<HTMLElement>('.thumb.coal').style.backgroundImage = coal;

  const dirty = () =>
    file !== undefined ? (file !== null || !!o.current) : !!o.current && !!src && !samePos(pos, o.current.position);
  const paint = () => {
    img.style.backgroundPosition = img.style.transformOrigin = `${pos.x}% ${pos.y}%`;
    img.style.transform = `scale(${pos.zoom})`;
    zoom.value = String(pos.zoom);
    saveBtn.disabled = !dirty();
  };
  const show = (url: string | null, label: string) => {
    src = url;
    natural = undefined;
    img.style.backgroundImage = url ? cssUrl(url) : coal;
    $('.tag').textContent = label;
    const custom = !!url;
    frame.classList.toggle('movable', custom);
    frame.tabIndex = custom ? 0 : -1;
    $<HTMLElement>('.tools').hidden = !custom;
    $<HTMLElement>('.hint').hidden = !custom;
    root.querySelectorAll('.choice').forEach((c) => c.classList.toggle('on', (c as HTMLElement).dataset.pick === (custom ? 'file' : 'coal')));
    if (url) {
      $<HTMLElement>('.thumb.custom').style.backgroundImage = cssUrl(url);
      const probe = new Image();
      probe.onload = () => {
        if (src === url) natural = { w: probe.naturalWidth, h: probe.naturalHeight };
      };
      probe.src = url;
    }
    paint();
  };
  const error = (msg: string) => ($('.error').textContent = msg);
  show(src, src ? 'Your banner' : 'Coalition cover');

  // ── moving: the image point at pos% stays at the frame's pos%, so its left edge is at
  // pos% × (frame − image). A drag of dx px moves that edge by dx: pos += dx / (frame − image). ──
  const overflow = () => {
    const { width: fw, height: fh } = frame.getBoundingClientRect();
    if (!natural || !fw || !fh) return undefined;
    const cover = Math.max(fw / natural.w, fh / natural.h) * pos.zoom;
    return { x: fw - natural.w * cover, y: fh - natural.h * cover }; // ≤ 0: how much is hidden
  };
  const moveBy = (dx: number, dy: number, from = pos) => {
    const ov = overflow();
    if (!ov) return;
    pos = {
      ...pos,
      x: ov.x < -0.5 ? round(clamp(from.x + (dx / ov.x) * 100, 0, 100)) : pos.x,
      y: ov.y < -0.5 ? round(clamp(from.y + (dy / ov.y) * 100, 0, 100)) : pos.y,
    };
    paint();
  };
  const setZoom = (z: number) => {
    pos = { ...pos, zoom: round(clamp(z, 1, BANNER_MAX_ZOOM)) };
    paint();
  };

  let drag: { id: number; x: number; y: number; from: BannerPosition } | undefined;
  frame.addEventListener('pointerdown', (e) => {
    if (!src || e.button !== 0) return;
    e.preventDefault();
    frame.setPointerCapture(e.pointerId);
    frame.focus({ preventScroll: true });
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, from: pos };
    frame.classList.add('dragging');
  });
  frame.addEventListener('pointermove', (e) => {
    if (drag?.id === e.pointerId) moveBy(e.clientX - drag.x, e.clientY - drag.y, drag.from);
  });
  const endDrag = (e: PointerEvent) => {
    if (drag?.id !== e.pointerId) return;
    drag = undefined;
    frame.classList.remove('dragging');
  };
  frame.addEventListener('pointerup', endDrag);
  frame.addEventListener('pointercancel', endDrag);
  frame.addEventListener(
    'wheel',
    (e) => {
      if (!src) return;
      e.preventDefault();
      setZoom(pos.zoom * Math.exp(-e.deltaY * 0.0015));
    },
    { passive: false },
  );
  frame.addEventListener('keydown', (e) => {
    if (!src) return;
    const step = e.shiftKey ? 40 : 10;
    const keys: Record<string, () => void> = {
      ArrowLeft: () => moveBy(step, 0),
      ArrowRight: () => moveBy(-step, 0),
      ArrowUp: () => moveBy(0, step),
      ArrowDown: () => moveBy(0, -step),
      '+': () => setZoom(pos.zoom + 0.1),
      '=': () => setZoom(pos.zoom + 0.1),
      '-': () => setZoom(pos.zoom - 0.1),
    };
    if (keys[e.key]) {
      e.preventDefault();
      keys[e.key]();
    }
  });
  zoom.addEventListener('input', () => setZoom(Number(zoom.value)));

  const input = $<HTMLInputElement>('input[type=file]');
  let picks = 0; // getting an image ready takes a moment: only the last choice counts
  root.addEventListener('click', (e) => {
    const t = e.target as Element;
    const pick = t.closest<HTMLElement>('[data-pick]')?.dataset.pick;
    if (pick === 'coal') {
      picks++;
      error('');
      file = o.current ? null : undefined;
      show(null, 'Coalition cover');
    } else if (pick === 'file') input.click();
    else if (t.closest('[data-act=reset]')) {
      pos = { ...DEFAULT_BANNER_POSITION };
      paint();
    } else if (t.closest('[data-act=cancel]') || t === $('.backdrop')) close();
    else if (t.closest('[data-act=save]')) void save();
  });

  input.addEventListener('change', async () => {
    const picked = input.files?.[0];
    input.value = '';
    if (!picked) return;
    if (!BANNER_TYPES.includes(picked.type)) return error('Only PNG, JPG, GIF or WebP images.');
    error('');
    const mine = ++picks;
    let ready: File;
    let preview: string;
    try {
      ready = await prepareImage(picked, MAX_SIDE);
      preview = await dataUrl(ready);
    } catch {
      if (mine === picks) error("Couldn't read that image. Try another one.");
      return;
    }
    if (mine !== picks) return;
    if (ready.size > BANNER_MAX_BYTES) return error(`Too big (${(ready.size / 1024 / 1024).toFixed(1)} MB): up to 10 MB.`);
    file = ready;
    pos = { ...DEFAULT_BANNER_POSITION };
    show(preview, 'Preview');
    frame.focus({ preventScroll: true });
  });

  async function save() {
    if (!dirty()) return close();
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';
    let saved: CustomBanner | null;
    if (file !== undefined || !o.current) {
      const r = await saveBanner(file ?? null, pos);
      if ('error' in r) return fail(r.error);
      saved = r.banner;
    } else {
      const r = await saveBannerPosition(pos);
      if ('error' in r) return fail(r.error);
      saved = { url: o.current.url, position: r.position };
    }
    o.onSaved(saved);
    close();
  }
  function fail(msg: string) {
    saveBtn.textContent = 'Save';
    saveBtn.disabled = false;
    error(msg);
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
  (src ? frame : $<HTMLButtonElement>('[data-pick=file]')).focus();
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
  width: min(640px, 100%); box-sizing: border-box; max-height: calc(100vh - 32px); overflow: auto;
  padding: 24px; border-radius: 16px; background: var(--ir-surface); border: 1px solid rgba(var(--ir-ink), 0.09);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
}
h2 { margin: 0 0 4px; font-size: 20px; font-weight: 600; }
.sub { margin: 0 0 16px; color: var(--ir-muted); font-size: 14px; }
.frame {
  position: relative; margin: 0 auto; border-radius: 12px; overflow: hidden; background: #0d0f14;
  touch-action: none; user-select: none; -webkit-user-select: none; outline-offset: 3px;
}
.frame.movable { cursor: grab; }
.frame.dragging { cursor: grabbing; }
/* Same math as the header (hero.css .custom-banner .cover): cover, then the point at pos% stays put. */
.img {
  position: absolute; inset: 0; background: center / cover no-repeat;
  will-change: transform;
}
.scrim {
  position: absolute; inset: 0; pointer-events: none;
  background: linear-gradient(180deg, transparent 35%, rgba(8, 10, 14, 0.5) 62%, rgba(8, 10, 14, 0.85));
}
.ghost {
  position: absolute; box-sizing: border-box; border-radius: 50%; pointer-events: none;
  border: 2px dashed rgba(255, 255, 255, 0.55); background: rgba(255, 255, 255, 0.08);
}
.tag, .hint {
  position: absolute; padding: 3px 10px; border-radius: 999px; pointer-events: none;
  background: rgba(0, 0, 0, 0.5); font-size: 12px; color: #fff;
}
.tag { right: 12px; bottom: 10px; }
.hint { left: 50%; top: 10px; transform: translateX(-50%); transition: opacity 160ms; }
.frame.dragging .hint, .frame:focus-visible .hint { opacity: 0; }
.tools { display: flex; align-items: center; gap: 10px; margin-top: 12px; }
.tools[hidden] { display: none; }
.zi { color: var(--ir-muted); font-size: 14px; width: 12px; text-align: center; }
.zi.big { font-size: 18px; }
.zoom { flex: 1; accent-color: var(--ir-accent); }
.choices { display: grid; gap: 8px; margin-top: 14px; }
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
  flex: none; width: 72px; height: 40px; border-radius: 8px; display: grid; place-items: center;
  background: var(--ir-surface-3) center / cover no-repeat;
}
.plus { font-size: 22px; color: var(--ir-muted); }
.thumb.custom[style*="url"] .plus { display: none; }
.error { min-height: 1.2em; margin: 10px 0 0; color: #ff7a7a; font-size: 13.5px; }
.actions { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 8px; flex-wrap: wrap; }
.link { color: var(--ir-muted); font-size: 13.5px; }
.link:hover { color: var(--ir-text); }
.buttons { display: flex; gap: 8px; margin-left: auto; }
button { font: inherit; }
.buttons button, .tools button { font-weight: 600; padding: 9px 18px; border-radius: 10px; border: 0; cursor: pointer; }
.tools button { padding: 6px 12px; font-size: 13px; }
.ghost-btn { background: rgba(var(--ir-ink), 0.07); color: var(--ir-text); }
.ghost-btn:hover { background: rgba(var(--ir-ink), 0.12); }
.primary { background: var(--ir-accent); color: #fff; }
.primary:disabled { opacity: 0.45; cursor: default; }
:focus-visible { outline: 2px solid var(--ir-accent); outline-offset: 2px; }
@keyframes fade { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .backdrop { animation: none; } }
`;
