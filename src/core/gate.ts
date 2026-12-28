// Popups and corner buttons that work before the extension changes anything on the page, and what
// was dismissed. A dismissal holds until the browser restarts: background.ts writes a new
// `browserSession` id at every browser start, and a dismissal is stored with the id it was made in.
// (Content scripts can't count on reading storage.session in Firefox, so this uses storage.local.)
// They live in a shadow root so intra's CSS (and ours) can't reach them.
import { setHTML } from './html';
import { MASCOT } from './mascot';

const IR_API = (import.meta.env.VITE_IR_API as string | undefined)?.replace(/\/+$/, '');

interface StorageArea {
  get(keys: string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}
const local = ((globalThis as { browser?: { storage: { local: StorageArea } } }).browser ??
  (globalThis as { chrome?: { storage: { local: StorageArea } } }).chrome)?.storage.local;
const SESSION = 'browserSession';
const KEY = 'dismissed';

/** Was this popup dismissed earlier in this browser session? (Unreadable storage = no.) */
export async function dismissed(key: string): Promise<boolean> {
  try {
    const r = (await local?.get([SESSION, KEY])) ?? {};
    return (r[KEY] as Record<string, unknown> | undefined)?.[key] === (r[SESSION] ?? 'none');
  } catch {
    return false;
  }
}

export async function dismiss(key: string) {
  try {
    const r = (await local?.get([SESSION, KEY])) ?? {};
    await local?.set({ [KEY]: { ...(r[KEY] as object | undefined), [key]: r[SESSION] ?? 'none' } });
  } catch {
    // no storage: the popup simply comes back on the next page
  }
}

/** The extension's mark (public/icon.svg without its square): white planet, ring cut out in teal. */
export const PLANET = `<svg viewBox="0 0 128 128" aria-hidden="true"><g transform="translate(64 64) scale(.88) rotate(-22) translate(-64 -64)" fill="none" stroke-linecap="round">
  <path d="M12 64A52 14 0 0 1 116 64" stroke="#fff" stroke-width="7"/>
  <circle cx="64" cy="64" r="27" fill="#fff" stroke="none"/>
  <path d="M116 64A52 14 0 0 1 12 64" stroke="#00babc" stroke-width="15"/>
  <path d="M116 64A52 14 0 0 1 12 64" stroke="#fff" stroke-width="7"/>
</g></svg>`;

interface Step {
  title: string;
  text: string;
  done: boolean;
  /** Its own button, until it's done. */
  button: string;
  run: () => void;
}

interface Prompt {
  title: string;
  /** `{terms}` and `{privacy}` become links; line breaks are kept. */
  body: string;
  /** The main button; steps have their own instead. */
  primary?: string;
  secondary: string;
  /** What's done and what's left, each with its button. */
  steps?: Step[];
  /** Small print under the buttons. */
  note?: string;
  /** Escape doesn't count as the secondary button. */
  mustAnswer?: boolean;
}

const CSS = `
:host { all: initial; }
.backdrop {
  position: fixed; inset: 0; z-index: 2147483647;
  display: grid; place-items: center; padding: 16px;
  background: rgba(8, 10, 14, 0.55);
  backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
  font: 15px/1.5 futura-pt, Helvetica, Arial, sans-serif;
  animation: fade 160ms ease-out;
  --bg: #ffffff; --text: #1d2129; --muted: #5b6270; --border: rgba(0, 0, 0, 0.08);
  --ghost: rgba(0, 0, 0, 0.05); --ghost-hover: rgba(0, 0, 0, 0.09);
}
@media (prefers-color-scheme: dark) {
  .backdrop {
    --bg: #14171d; --text: #e2e4ea; --muted: #a1a7b5; --border: rgba(255, 255, 255, 0.09);
    --ghost: rgba(255, 255, 255, 0.06); --ghost-hover: rgba(255, 255, 255, 0.11);
  }
}
.card {
  width: min(780px, 100%); max-height: 100%; box-sizing: border-box; overflow: auto; overscroll-behavior: contain;
  display: grid; grid-template-columns: 300px 1fr; border-radius: 20px;
  background: var(--bg); color: var(--text); border: 1px solid var(--border);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.3);
  animation: rise 200ms cubic-bezier(.2, .8, .2, 1);
}
.art { position: relative; min-height: 360px; }
.mascot { position: absolute; inset: 0; width: 100%; height: 100%; }
.float { animation: float 6s ease-in-out infinite; }
.main { display: flex; flex-direction: column; justify-content: center; min-width: 0; padding: 40px 40px 36px; }
.main:has(.apart) { padding-bottom: 16px; }
h2 { margin: 0 0 6px; font-size: 25px; font-weight: 600; line-height: 1.25; }
p { margin: 0; color: var(--muted); font-size: 16px; }
ol { list-style: none; margin: 26px 0 0; padding: 0; display: grid; gap: 18px; }
li { display: grid; grid-template-columns: 28px 1fr; gap: 14px; }
li p { font-size: 15px; }
b { display: block; font-size: 16px; font-weight: 600; line-height: 28px; }
.mark { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; background: rgba(127, 137, 155, 0.2); color: var(--muted); font-size: 14px; font-weight: 600; }
.now .mark { background: #00babc; color: #04282a; }
.done .mark { background: none; color: #00babc; }
.mark svg { width: 22px; height: 22px; }
#d { white-space: pre-line; }
#d a { color: var(--text); text-underline-offset: 2px; }
#d a:focus-visible { outline: 2px solid #00babc; outline-offset: 2px; }
.actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 30px; }
button {
  font: inherit; font-weight: 600; cursor: pointer; text-align: center; text-decoration: none;
  padding: 12px 22px; border-radius: 10px; border: 0;
  transition: background 120ms, filter 120ms;
}
button:focus-visible { outline: 2px solid #00babc; outline-offset: 2px; }
.primary { background: #00babc; color: #04282a; }
.primary:hover { filter: brightness(1.08); }
.secondary { background: var(--ghost); color: var(--text); }
.secondary:hover { background: var(--ghost-hover); }
li button { margin-top: 12px; padding: 10px 18px; }
.logo { height: 15px; margin-left: 4px; vertical-align: -2px; }
.apart { justify-content: flex-end; margin-top: 26px; padding-top: 14px; border-top: 1px solid var(--border); }
.apart button { padding: 9px 14px; margin-right: -14px; background: none; color: var(--muted); }
.apart button:hover { background: var(--ghost); color: var(--text); }
.note { margin-top: 14px; font-size: 13px; color: var(--muted); }
@keyframes fade { from { opacity: 0; } }
@keyframes rise { from { opacity: 0; transform: translateY(8px) scale(0.98); } }
.spinner { width: 28px; height: 28px; margin-bottom: 18px; box-sizing: border-box; border: 3px solid var(--ghost-hover); border-top-color: #00babc; border-radius: 50%; animation: spin 900ms linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes float { 50% { transform: translateY(-9px); } }
@media (max-width: 700px) {
  .card { grid-template-columns: 1fr; width: min(440px, 100%); }
  .art { min-height: 170px; }
  .main { padding: 26px 24px 24px; }
  h2 { font-size: 22px; }
  .main:has(.apart) { padding-bottom: 12px; }
  .actions:not(.apart) { margin-top: 24px; }
  .actions:not(.apart) button { flex: 1 1 auto; }
}
@media (prefers-reduced-motion: reduce) { .backdrop, .card, .float { animation: none; } }
`;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const DONE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Done"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
/** The label of every button that starts the login: in the popup, 42's logo stands for the number. */
export const LOGIN = 'Log in with 42';
const LOGO_42 = '<svg class="logo" viewBox="0 0 137.6 96.6" fill="currentColor" role="img" aria-label="42"><g transform="translate(-229.2 -372.7)"><path d="M229.2 443.9h50.7v25.4h25.3v-45.9h-50.6l50.6-50.7h-25.3l-50.7 50.7zM316.1 398.1l25.3-25.4h-25.3z"/><path d="m341.4 398.1-25.3 25.3v25.3h25.3v-25.3l25.4-25.3v-25.4h-25.4zM366.8 423.4l-25.4 25.3h25.4z"/></g></svg>';
const labelHTML = (label: string) => (label === LOGIN ? `Log in with ${LOGO_42}` : esc(label));

const legalLink = (path: string, label: string) => `<a href="${esc(`${IR_API}/${path}`)}" target="_blank" rel="noopener">${label}</a>`;
const bodyHTML = (text: string) => esc(text).replace('{terms}', legalLink('terms', 'Terms')).replace('{privacy}', legalLink('privacy', 'Privacy Policy'));

const stepHTML = (s: Step, i: number, now: boolean) =>
  `<li class="${s.done ? 'done' : now ? 'now' : ''}"${now ? ' aria-current="step"' : ''}><span class="mark">${s.done ? DONE : i + 1}</span><div><b>${esc(s.title)}</b><p>${esc(s.text)}</p>${s.done ? '' : `<button class="${now ? 'primary' : 'secondary'}" data-step="${i}">${labelHTML(s.button)}</button>`}</div></li>`;

/** Keeps the page behind the popup from scrolling, until the returned function is called. The popup itself still scrolls when it's taller than the window. */
function lockScroll(backdrop: HTMLElement, card: HTMLElement): () => void {
  const html = document.documentElement;
  const props = ['overflow', 'scrollbar-gutter'];
  const before = props.map((p) => [p, html.style.getPropertyValue(p), html.style.getPropertyPriority(p)]);
  // The scrollbar's room stays, so the page doesn't shift sideways.
  if (innerWidth > html.clientWidth) html.style.setProperty('scrollbar-gutter', 'stable', 'important');
  html.style.setProperty('overflow', 'hidden', 'important');
  // V3 scrolls a box inside the page, which the above doesn't stop.
  const stop = (e: Event) => {
    if (!card.contains(e.target as Node) || card.scrollHeight <= card.clientHeight) e.preventDefault();
  };
  for (const type of ['wheel', 'touchmove']) backdrop.addEventListener(type, stop, { passive: false });
  return () => {
    for (const [p, value, priority] of before) html.style.setProperty(p, value, priority);
  };
}

/** Shows the popup; resolves true for the primary button or a step's own, false for the secondary one (or Escape). */
export function ask(p: Prompt): Promise<boolean> {
  return new Promise((resolve) => {
    const host = document.createElement('intra-reimagined-popup');
    const root = host.attachShadow({ mode: 'closed' });
    setHTML(root, `<style>${CSS}</style>
      <div class="backdrop">
        <div class="card" role="dialog" aria-modal="true" aria-labelledby="t" aria-describedby="d">
          <div class="art">${MASCOT}</div>
          <div class="main">
          <h2 id="t">${esc(p.title)}</h2>
          <p id="d">${bodyHTML(p.body)}</p>
          ${p.steps ? `<ol>${p.steps.map((s, i, all) => stepHTML(s, i, all.findIndex((x) => !x.done) === i)).join('')}</ol>` : ''}
          <div class="actions${p.steps ? ' apart' : ''}">
            ${p.primary ? `<button class="primary" data-v="1">${labelHTML(p.primary)}</button>` : ''}
            <button class="secondary" data-v="0">${esc(p.secondary)}</button>
          </div>
          ${p.note ? `<div class="note">${esc(p.note)}</div>` : ''}
          </div>
        </div>
      </div>`);
    const unlock = lockScroll(root.querySelector<HTMLElement>('.backdrop')!, root.querySelector<HTMLElement>('.card')!);
    const done = (v: boolean) => {
      document.removeEventListener('keydown', onKey, true);
      unlock();
      host.remove();
      resolve(v);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !p.mustAnswer) done(false);
    };
    root.addEventListener('click', (e) => {
      const { v, step } = (e.target as Element).closest<HTMLElement>('button')?.dataset ?? {};
      if (v) done(v === '1');
      if (step) {
        done(true);
        p.steps![Number(step)].run();
      }
    });
    document.addEventListener('keydown', onKey, true);
    // At document_start there's no <body> yet; the root element is always there.
    document.documentElement.appendChild(host);
    root.querySelector<HTMLButtonElement>('.primary')?.focus();
  });
}

/** The same card while something is being done, without buttons; returns what closes it. */
export function busy(title: string, body: string): () => void {
  const host = document.createElement('intra-reimagined-popup');
  const root = host.attachShadow({ mode: 'closed' });
  setHTML(root, `<style>${CSS}</style>
    <div class="backdrop">
      <div class="card" role="status">
        <div class="art">${MASCOT}</div>
        <div class="main"><div class="spinner"></div><h2>${esc(title)}</h2><p>${esc(body)}</p></div>
      </div>
    </div>`);
  const unlock = lockScroll(root.querySelector<HTMLElement>('.backdrop')!, root.querySelector<HTMLElement>('.card')!);
  document.documentElement.appendChild(host);
  return () => {
    unlock();
    host.remove();
  };
}

const PILL_CSS = `
:host { all: initial; }
button {
  position: fixed; right: 16px; bottom: 16px; z-index: 2147483646;
  display: flex; align-items: center; gap: 0; height: 36px; padding: 0 9px;
  border: 0; border-radius: 18px; cursor: pointer;
  background: #00babc; color: #fff; box-shadow: 0 6px 18px rgba(0, 0, 0, 0.25);
  font: 600 13px/1 futura-pt, Helvetica, Arial, sans-serif;
  opacity: 0.85; transition: opacity 150ms, gap 150ms;
}
svg { width: 20px; height: 20px; flex: none; }
span { max-width: 0; overflow: hidden; white-space: nowrap; transition: max-width 200ms ease; }
button:hover, button:focus-visible { opacity: 1; gap: 8px; }
button:hover span, button:focus-visible span { max-width: 140px; }
button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) { button, span { transition: none; } }
`;

/** After "Not now": a small corner button (IR, expands to "Log in with 42" on hover) to log in later. */
export const loginPill = (onClick: () => void) => pill('Log in to Intra Reimagined with 42', LOGIN, onClick);

/** The same on Profile V3, where the login isn't the next step. */
export const setupPill = (onClick: () => void, label: string) => pill(`${label}: Intra Reimagined`, label, onClick);

/** Turned off in settings: the same corner button, to turn it back on. */
export const turnOnPill = (onClick: () => void) => pill('Turn on Intra Reimagined', 'Turn on', onClick);

function pill(title: string, label: string, onClick: () => void) {
  if (document.querySelector('intra-reimagined-login')) return;
  const host = document.createElement('intra-reimagined-login');
  const root = host.attachShadow({ mode: 'closed' });
  setHTML(root, `<style>${PILL_CSS}</style>
    <button aria-label="${esc(title)}" title="${esc(title)}">${PLANET}<span>${esc(label)}</span></button>`);
  root.querySelector('button')!.addEventListener('click', onClick);
  document.documentElement.appendChild(host);
}
