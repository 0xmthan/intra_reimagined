// How one of our own announcements looks: poster, title, text, who it's from. The same card in the
// drawer (news.ts), the popup for important ones and the admin panel's preview (admin.ts).
import { renderMarkdown } from '../core/markdown';
import { showPopup, type PopupResult } from '../ui/popup';
import type { Announcement } from '../profile/data';

export const SOURCE_LABEL: Record<Announcement['source'], string> = {
  ir: 'Intra Reimagined',
  council: 'Student Council',
  coalition: 'Coalition leaders',
  other: 'Other',
};

/** "Student Council", or a custom sender. */
export const sourceName = (a: Pick<Announcement, 'source' | 'sourceName'>) =>
  a.source === 'other' ? (a.sourceName ?? '') : SOURCE_LABEL[a.source];

type Shown = Pick<Announcement, 'source' | 'sourceName' | 'title' | 'body' | 'image' | 'eventId' | 'link' | 'buttonText'>;

export const BUTTON_LABEL = { event: 'See event', link: 'Open link' };

/** Its button: what it says and where it goes. */
function buttonOf(a: Shown): { label: string; href: string; newTab: boolean } | undefined {
  if (a.eventId) return { label: a.buttonText || BUTTON_LABEL.event, href: `https://profile.intra.42.fr/events/${a.eventId}`, newTab: false };
  if (a.link) return { label: a.buttonText || BUTTON_LABEL.link, href: a.link, newTab: true };
  return undefined;
}

function el(tag: string, cls: string, text = '') {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  return e;
}

/** The poster, opening whole in a new tab (not in a preview, where it isn't uploaded yet). */
function poster(src: string) {
  const img = document.createElement('img');
  img.src = src;
  img.alt = '';
  const box = el(src.startsWith('https:') ? 'a' : 'div', 'ira-poster');
  if (box instanceof HTMLAnchorElement) {
    box.href = src;
    box.target = '_blank';
    box.rel = 'noopener';
    box.setAttribute('aria-label', 'Open the poster');
  }
  box.append(img);
  return { box, img };
}

/**
 * Built from nodes, never markup: nothing in an announcement can become HTML. `openEvent` is for a
 * click on a button to an event; without it, the event opens in a new tab.
 */
export function announcementCard(a: Shown, when = '', openEvent?: (id: number) => void): HTMLElement {
  const card = el('div', 'ira');
  if (a.image) card.append(poster(a.image).box);
  // Signed at the end, like a letter: "— Student Council · 2 h ago".
  const sign = el('p', 'ira-sign');
  sign.append(el('span', 'ira-from', `— ${sourceName(a)}`));
  if (when) sign.append(el('span', '', ` · ${when}`));
  const body = el('div', 'ira-body');
  body.append(renderMarkdown(a.body));
  card.append(el('h3', 'ira-title', a.title), body);
  const b = buttonOf(a);
  if (b) {
    const link = el('a', 'ira-button', b.label) as HTMLAnchorElement;
    link.href = b.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    if (a.eventId && openEvent) {
      link.addEventListener('click', (e) => {
        if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // a new tab or window
        e.preventDefault();
        openEvent(a.eventId!);
      });
    }
    card.append(link);
  }
  card.append(sign);
  return card;
}

/** The popup, laid out for its poster's shape (so it waits for the poster, up to 5 seconds; without it if it won't load).
 * 'action': its button was clicked; a link is open by then, an event is the caller's to open. 'note':
 * the link to the settings, the caller's too. */
export async function announcementPopup(a: Shown, settings: string): Promise<PopupResult> {
  let picture: { el: HTMLElement; ratio: number } | undefined;
  if (a.image) {
    const { box, img } = poster(a.image);
    await Promise.race([img.decode().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
    if (img.naturalWidth && img.naturalHeight) picture = { el: box, ratio: img.naturalWidth / img.naturalHeight };
  }
  return showPopup({
    label: a.title,
    content: announcementCard({ ...a, image: null, eventId: null, link: null }), // the button is at the bottom
    picture,
    css: CARD_CSS,
    button: 'Got it',
    action: buttonOf(a),
    note: { before: "Don't want announcement popups? Turn them off in the ", link: 'settings', href: settings, after: '.' },
  });
}

export const CARD_CSS = `
/* Not intra's futura-pt: it has no ı, ş or ğ, so Turkish words would mix two fonts. */
.ira { overflow-wrap: anywhere; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
.ira .ira-poster { display: block; width: fit-content; max-width: 100%; margin: 0 0 14px; }
.ira .ira-poster img { display: block; max-width: 100%; max-height: 420px; border-radius: 12px; }
.ira .ira-button {
  display: inline-block; margin: 14px 0 0; padding: 8px 18px; border-radius: 10px; font-size: 14px; font-weight: 600; text-decoration: none;
  background: var(--ir-text); color: var(--ir-surface);
}
.ira .ira-button:hover { opacity: 0.88; }
.ira-sign { margin: 16px 0 0; font-size: 14px; color: var(--ir-faint); }
.ira-from { font-style: italic; font-weight: 600; color: var(--ir-text); }
.ira-title { margin: 0 0 6px; font-size: 19px; font-weight: 600; line-height: 1.3; color: var(--ir-text); }
.ira-body { font-size: 15px; line-height: 1.55; color: var(--ir-muted); }
.ira-body > :first-child { margin-top: 0; }
.ira-body > :last-child { margin-bottom: 0; }
.ira-body :is(p, ul, ol, pre, blockquote) { margin: 0 0 10px; }
.ira-body :is(ul, ol) { padding-left: 20px; }
.ira-body :is(h3, h4, h5) { margin: 14px 0 4px; font-size: 15px; font-weight: 600; color: var(--ir-text); }
.ira-body strong { font-weight: 600; color: var(--ir-text); }
.ira-body a { color: var(--ir-accent-soft); }
.ira-body code { padding: 1px 5px; border-radius: 5px; background: rgba(var(--ir-ink), 0.08); font: 13px ui-monospace, Menlo, monospace; }
.ira-body pre { overflow-x: auto; }
.ira-body blockquote { padding-left: 12px; border-left: 3px solid var(--ir-border); }
`;
