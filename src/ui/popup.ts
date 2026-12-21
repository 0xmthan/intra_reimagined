// A popup over the page in our theme: an optional header, content that scrolls, and a row with a
// button (and a link). Used after an update (whats-new.ts) and for announcements (news.ts).
import { setHTML } from '../core/html';

const TAG = 'intra-reimagined-message';

export interface Popup {
  /** Read out by screen readers. */
  label: string;
  /** Markup over the content; dynamic values must be escaped. */
  head?: string;
  content?: Node;
  /** A picture filling the popup's left side (width / height `ratio` up to 1.2), or its top when it's wider or on phones. */
  picture?: { el: HTMLElement; ratio: number };
  /** Styles for `head` and `content`. */
  css?: string;
  button: string;
  link?: { label: string; href: string };
  /** A main button next to `button`; a plain click closes the popup with 'action'. `newTab`: the browser opens it. */
  action?: { label: string; href: string; newTab?: boolean };
  /** Small print at the bottom; its link closes the popup with 'note' (the caller goes there). */
  note?: { before: string; link: string; href: string; after: string };
}

export type PopupResult = 'closed' | 'action' | 'note';

/** Something else that closes on Escape should leave it alone while a popup is open. */
export const popupOpen = () => !!document.querySelector(TAG);

/** Shows it; resolves once it's closed: 'closed' by the button, Escape or a click outside. */
export function showPopup(p: Popup): Promise<PopupResult> {
  return new Promise((resolve) => {
    const host = document.createElement(TAG);
    const root = host.attachShadow({ mode: 'open' });
    setHTML(
      root,
      `<style>${CSS}${p.css ?? ''}</style>
      <div class="backdrop">
        <div class="card" role="dialog" aria-modal="true">
          <div class="main">
            ${p.head ? `<header>${p.head}</header>` : ''}
            <div class="content" tabindex="0"></div>
            <footer><div class="actions"><button type="button"></button></div></footer>
          </div>
        </div>
      </div>`,
    );
    const card = root.querySelector<HTMLElement>('.card')!;
    card.setAttribute('aria-label', p.label);
    if (p.picture) {
      p.picture.el.classList.add('picture');
      card.prepend(p.picture.el);
      card.classList.add(p.picture.ratio <= 1.2 ? 'side' : 'top');
      card.style.setProperty('--ratio', String(p.picture.ratio));
    }
    const content = root.querySelector('.content')!;
    if (p.content) content.append(p.content);
    else content.remove();
    const button = root.querySelector('button')!;
    button.textContent = p.button;
    if (p.link) {
      const a = document.createElement('a');
      a.href = p.link.href;
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = p.link.label;
      button.before(a);
    }

    /** A plain click (not one for a new tab or window) is ours. */
    const plain = (e: MouseEvent) => !e.button && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
    if (p.action) {
      const { label, href, newTab } = p.action;
      const a = document.createElement('a');
      a.className = 'action';
      a.href = href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = label;
      a.addEventListener('click', (e) => {
        if (!plain(e)) return;
        if (!newTab) e.preventDefault();
        close('action');
      });
      button.after(a);
    }
    if (p.note) {
      const note = document.createElement('p');
      note.className = 'note';
      const a = document.createElement('a');
      a.href = p.note.href;
      a.textContent = p.note.link;
      a.addEventListener('click', (e) => {
        if (!plain(e)) return;
        e.preventDefault();
        close('note');
      });
      note.append(p.note.before, a, p.note.after);
      root.querySelector('footer')!.append(note);
    }

    const before = document.activeElement;
    const close = (result: PopupResult) => {
      document.removeEventListener('keydown', onKey, true);
      host.remove();
      if (before instanceof HTMLElement) before.focus({ preventScroll: true });
      resolve(result);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation(); // not also whatever is open underneath
      close('closed');
    };
    button.addEventListener('click', () => close('closed'));
    const backdrop = root.querySelector('.backdrop')!;
    backdrop.addEventListener('mousedown', (e) => e.target === backdrop && close('closed'));
    document.addEventListener('keydown', onKey, true);
    document.documentElement.appendChild(host);
    button.focus();
  });
}

const CSS = `
:host { all: initial; }
.backdrop {
  position: fixed; inset: 0; z-index: 2147483647;
  display: grid; place-items: center; padding: 16px;
  background: rgba(8, 10, 14, 0.55); backdrop-filter: blur(6px);
  font: 15px/1.5 futura-pt, Helvetica, Arial, sans-serif; color: var(--ir-text);
  animation: fade 160ms ease-out;
}
.card {
  display: flex; flex-direction: column; box-sizing: border-box;
  width: min(480px, 100%); max-height: min(720px, calc(100vh - 32px));
  border-radius: 16px; overflow: hidden;
  background: var(--ir-surface); border: 1px solid var(--ir-border);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.3);
  animation: rise 200ms cubic-bezier(.2, .8, .2, 1);
}
header { padding: 22px 24px 18px; border-bottom: 1px solid var(--ir-border); }
.content { min-height: 0; overflow-y: auto; scrollbar-width: thin; overflow-wrap: anywhere; padding: 18px 24px; }
footer { padding: 14px 24px; border-top: 1px solid var(--ir-border); }
header + footer { border-top: 0; }
.actions { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
.note { margin: 12px 0 0; font-size: 12.5px; color: var(--ir-faint); }
.note a { color: var(--ir-muted); text-decoration: underline; }
.note a:hover { color: var(--ir-text); }
.actions a:not(.action) { color: var(--ir-muted); text-decoration: none; }
.actions a:not(.action):hover { color: var(--ir-text); text-decoration: underline; }
.actions button { margin-left: auto; }
.actions :is(button, .action) {
  font: inherit; font-weight: 600; cursor: pointer; padding: 9px 20px; text-decoration: none;
  border: 0; border-radius: 10px; background: var(--ir-text); color: var(--ir-surface); /* readable whatever the accent */
}
.actions :is(button, .action):hover { opacity: 0.88; }
.actions button:has(+ .action) { background: rgba(var(--ir-ink), 0.08); color: var(--ir-text); }
:focus-visible { outline: 2px solid var(--ir-accent); outline-offset: 2px; }
.content:focus-visible { outline-offset: -2px; }
/* With a picture: above the text, scrolling with it… */
.main { display: flex; flex-direction: column; min-height: 0; }
.picture { display: block; flex: none; }
.picture img { display: block; width: 100%; height: auto; }
:is(.top, .side) { width: min(560px, 100%); overflow-y: auto; scrollbar-width: thin; }
:is(.top, .side) .main { flex: none; }
:is(.top, .side) .content { overflow: visible; padding: 22px 26px; }
:is(.top, .side) footer { position: sticky; bottom: 0; padding: 14px 26px; background: var(--ir-surface); }
/* …or, when there's room, whole on the left, the text scrolling beside it. */
@media (min-width: 800px) {
  .side { --h: min(640px, calc(100vh - 48px), 500px / var(--ratio)); flex-direction: row; width: auto; max-width: 100%; height: var(--h); max-height: none; overflow: hidden; }
  .side .picture { width: calc(var(--h) * var(--ratio)); height: var(--h); }
  .side .picture img { height: 100%; }
  .side .main { flex: none; width: 400px; max-width: calc(100vw - 32px - var(--h) * var(--ratio)); }
  .side .content { flex: 1; overflow-y: auto; padding: 28px 28px 20px; }
  .side footer { position: static; padding: 0 28px 24px; border-top: 0; }
}
@keyframes fade { from { opacity: 0; } }
@keyframes rise { from { opacity: 0; transform: translateY(8px) scale(0.98); } }
@media (prefers-reduced-motion: reduce) { .backdrop, .card { animation: none; } }
`;
