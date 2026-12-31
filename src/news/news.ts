// Campus announcements, our own (announcements.ts, until they end) and your notifications: instead of a long block under the profile header
// (and a bell in the sidebar), a slim bar that says how many are new, and a drawer with all the
// announcements, then ours, then all your notifications (intra's /notifications, page by page as you scroll).
// Opening the drawer marks announcements as seen (remembered in this browser, per announcement) and
// notifications as read (intra's own "mark all as read", as its bell did). The unread count is
// intra's bell's, which intra keeps up to date in its hidden top bar.
import css from './news.css?inline';
import { setHTML } from '../core/html';
import { openEventPanel } from '../profile/cards/logtime-events';
import { fetchAnnouncements, type Announcement } from '../profile/data';
import { CARD_CSS, announcementCard, announcementPopup } from './announcements';
import { openSettings, settingsUrl } from '../pages/settings';

const BAR_ID = 'ir-news-bar';
const DRAWER_ID = 'ir-news-drawer';
const SEEN_KEY = 'intra-reimagined:seen-news';
const MAX_SEEN = 300;

interface Item {
  id: string;
  title: string;
  at: number; // epoch ms
  ago: string;
  author: string;
  body: Element | null;
}

const ICON = {
  megaphone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1Z"/><path d="M15 9a3 3 0 0 1 0 6M18 6a7 7 0 0 1 0 12"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a2 2 0 0 0 3.4 0"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>',
};

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const txt = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

function readSeen(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}
function saveSeen(seen: Set<string>) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-MAX_SEEN)));
  } catch {
    /* storage blocked: everything just counts as new again next time */
  }
}

/** Our announcements in the same list of seen ones. */
const seenId = (a: Announcement) => `ir|${a.id}`;
/** The page may stay open past an announcement's end. */
const running = (list: Announcement[]) => list.filter((a) => a.endsAt > Date.now());

/** Redraws the bar with what's seen by now; set once there is one. */
let repaintBar: (() => void) | undefined;

interface Ext {
  storage: { local: { get(k: string): Promise<Record<string, unknown>> } };
}
const ext = ((globalThis as { browser?: Ext }).browser ?? (globalThis as { chrome?: Ext }).chrome) as Ext | undefined;

/** Installed less than a day ago (background.ts notes it). */
async function justInstalled(): Promise<boolean> {
  const at = (await ext?.storage.local.get('installedAt').catch(() => undefined))?.installedAt;
  return typeof at === 'number' && Date.now() - at < 86_400_000;
}

/** Our important announcements you haven't seen yet, one popup after the other. */
export async function popupImportantNews() {
  const settings = settingsUrl();
  if (location.hash === new URL(settings).hash) return; // not over the switch that turns them off
  if (await justInstalled()) return; // one thing at a time: they're in the drawer meanwhile
  const { popups, list } = await fetchAnnouncements();
  if (!popups) return; // switched off in the settings
  for (const a of list.filter((x) => x.important).reverse()) {
    if (readSeen().has(seenId(a)) || !running([a]).length) continue; // maybe seen in the drawer meanwhile
    const result = await announcementPopup(a, settings);
    saveSeen(readSeen().add(seenId(a)));
    repaintBar?.();
    if (result === 'note') openSettings('ir');
    if (result === 'action' && a.eventId) void openEventPanel(a.eventId);
    if (result !== 'closed') return; // off to something: the next ones wait for the next page
  }
}

/**
 * "KASIM HAVUZ EĞİTİMİ (16 KASIM - 11 ARALIK)" → "Kasım Havuz Eğitimi (16 Kasım - 11 Aralık)".
 * Only for titles written in capitals; Turkish letters use Turkish case rules (I→ı, İ→i).
 */
function unshout(title: string) {
  const letters = title.match(/\p{L}/gu) ?? [];
  const upper = letters.filter((c) => c !== c.toLocaleLowerCase()).length;
  if (letters.length < 4 || upper / letters.length < 0.8) return title;
  const lang = /[İıŞşĞğ]/.test(title) ? 'tr' : undefined;
  return title
    .toLocaleLowerCase(lang)
    .replace(/(^|[\s(\-–"'“/])(\p{L})/gu, (_, pre: string, ch: string) => pre + ch.toLocaleUpperCase(lang));
}

/** "2026-11-16 13:52:02 +0300" → epoch ms */
const parseLongDate = (s?: string) =>
  s ? new Date(s.replace(' ', 'T').replace(/ ([+-]\d{2})(\d{2})$/, '$1:$2')).getTime() || 0 : 0;

/** "just now", "5 min ago", "3 h ago", "2 days ago", then a date. */
function ago(at: number) {
  if (!at) return '';
  const min = Math.round((Date.now() - at) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} day${d === 1 ? '' : 's'} ago`;
  return new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function readItems(list: Element): Item[] {
  // Newest first.
  return [...list.querySelectorAll('.notification-item')].map((el) => {
    const raw = txt(el.querySelector('.notification-title .title'));
    const title = unshout(raw);
    const dateEl = el.querySelector<HTMLElement>('[data-long-date]');
    const info = txt(el.querySelector('.notification-title .info'));
    const at = parseLongDate(dateEl?.dataset.longDate);
    return {
      // Title + exact timestamp identify an announcement well enough to remember it.
      id: `${dateEl?.dataset.longDate ?? ''}|${raw}`,
      title,
      at,
      ago: ago(at) || txt(dateEl),
      author: info.match(/\bby\s+(.+)$/)?.[1] ?? '',
      body: el.querySelector('.notification-text'),
    };
  }).sort((a, b) => b.at - a.at);
}

// ---------- notifications (intra's /notifications page) ----------

interface Note {
  title: string;
  text: string;
  href?: string;
  at: number;
  ago: string;
}

/** intra's bell counter, in its (hidden) top bar. */
const counter = () => document.querySelector<HTMLElement>('[data-notification-drop] [data-counter-count]');
const unreadCount = () => Number(counter()?.dataset.counterCount) || 0;

/** One page of /notifications, newest first; `next`: the following page's number, if any. */
async function fetchNotes(page: number): Promise<{ notes: Note[]; next?: number } | undefined> {
  try {
    const res = await fetch(`/notifications?page=${page}`, { credentials: 'include' });
    if (!res.ok) return undefined;
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    const notes = [...doc.querySelectorAll('#notification-list .notification-item')].map((li) => {
      const link = li.closest('a')?.getAttribute('href');
      const body = li.querySelector('.notification-item--body')?.cloneNode(true) as Element | undefined;
      body?.querySelector('.notification-item--header')?.remove();
      const at = parseLongDate(li.querySelector<HTMLElement>('[data-long-date]')?.dataset.longDate);
      return {
        title: txt(li.querySelector('.notification--title')),
        text: txt(body),
        // Only intra's own pages (a "#" link goes nowhere).
        href: link && /^https:\/\/[a-z]+\.intra\.42\.fr\//.test(link) ? link : undefined,
        at,
        ago: ago(at),
      };
    });
    const next = doc.querySelector('.pagination a[rel="next"]') ? page + 1 : undefined;
    return { notes, next };
  } catch {
    return undefined;
  }
}

/** intra's "mark all as read" (the form on /notifications), then the bell's count goes to 0. */
async function markAllRead() {
  const token = document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content;
  if (!token) return;
  try {
    const res = await fetch('/notifications/read_all', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-CSRF-Token': token, 'X-Requested-With': 'XMLHttpRequest' },
      body: `authenticity_token=${encodeURIComponent(token)}`,
    });
    const c = counter();
    if (res.ok && c) {
      c.dataset.counterCount = '0';
      c.textContent = '0';
    }
  } catch {
    /* stays unread: the next opening tries again */
  }
}

export function initNews() {
  if (document.getElementById(BAR_ID)) return;
  // Only the list itself: intra keeps the profile banner (our header) in the same box.
  const list = document.querySelector('.notification-list');
  // No announcements: intra leaves the list out. Your home page still gets the bar, for the bell.
  const banner = location.pathname === '/' ? document.querySelector('.container-item.profile-item') : null;
  if (!list && !banner) return;
  const items = list ? readItems(list) : [];

  const host = document.createElement('div');
  host.id = BAR_ID;
  const root = host.attachShadow({ mode: 'open' });
  if (list) {
    list.classList.add('ir-news-hidden');
    list.before(host);
  } else banner!.append(host);

  let published: Announcement[] = [];
  const paint = () => {
    const seen = readSeen();
    const ours = running(published);
    // The bar's titles: intra's, then ours.
    const all = [...items, ...ours.map((a) => ({ id: seenId(a), title: a.title, ago: ago(a.startsAt) }))];
    const fresh = all.filter((i) => !seen.has(i.id));
    const unread = unreadCount();
    const latest = all[0];
    setHTML(
      root,
      `<style>${css}</style>
       <button class="bar${fresh.length || unread ? ' has-new' : ''}" aria-label="Open announcements and notifications">
         <span class="ico">${ICON.megaphone}</span>
         ${fresh.length ? `<b class="count">${fresh.length} new</b><span class="dot-sep">·</span>` : '<span class="label">Announcements</span><span class="dot-sep">·</span>'}
         <span class="titles">${all
           .map((i) => `<span class="t${seen.has(i.id) ? '' : ' fresh'}">${esc(i.title)}</span>`)
           .join('<span class="dot-sep">·</span>') || '<span class="t">none rn</span>'}</span>
         ${latest ? `<span class="when">${esc(latest.ago)}</span>` : ''}
         ${unread || !all.length ? `<span class="notes" title="${unread || 'No'} unread notification${unread === 1 ? '' : 's'}">${ICON.bell}${unread || ''}</span>` : ''}
         <span class="chev">${ICON.chevron}</span>
       </button>`,
    );
    root.querySelector('.bar')!.addEventListener('click', () => {
      openDrawer(items, running(published), new Set(seen), unreadCount(), paint);
      for (const i of all) seen.add(i.id);
      saveSeen(seen);
      paint();
    });
  };
  paint();
  repaintBar = paint;
  void fetchAnnouncements().then(({ list: ours }) => {
    published = ours;
    if (!ours.length) return;
    paint();
    // Each goes away when it ends (timers hold about 24 days at most; a page won't stay open that long).
    for (const a of ours) if (a.endsAt - Date.now() < 2 ** 31) setTimeout(paint, a.endsAt - Date.now() + 500);
  });
  // intra updates the bell's count on its own (new notifications, read elsewhere).
  const c = counter();
  if (c) new MutationObserver(paint).observe(c, { attributes: true, attributeFilter: ['data-counter-count'] });
}

let onKey: ((e: KeyboardEvent) => void) | undefined;

function closeDrawer() {
  document.getElementById(DRAWER_ID)?.remove();
  if (onKey) document.removeEventListener('keydown', onKey, true);
  document.documentElement.classList.remove('ir-scroll-lock');
}

/**
 * `seenBefore`: what was already seen before this opening (those don't get the "new" dot).
 * `unread`: how many of the newest notifications are unread (they get it).
 */
function openDrawer(items: Item[], ours: Announcement[], seenBefore: Set<string>, unread: number, repaint: () => void) {
  closeDrawer();
  const host = document.createElement('div');
  host.id = DRAWER_ID;
  const root = host.attachShadow({ mode: 'open' });
  setHTML(
    root,
    `<style>${css}${CARD_CSS}</style>
     <div class="bg">
       <aside class="drawer" role="dialog" aria-label="Announcements">
         <header><h2>${ICON.megaphone} Announcements</h2><button class="x" aria-label="Close">✕</button></header>
         <div class="items">
           <div class="ann"></div>
           <div class="ours"></div>
           <h2 class="section">${ICON.bell} Notifications</h2>
           <div class="notes-list"></div>
           <p class="more">Loading notifications…</p>
         </div>
       </aside>
     </div>`,
  );
  const list = root.querySelector('.ann')!;
  if (!items.length && !ours.length) setHTML(list, '<p class="none">No announcements right now.</p>');
  for (const it of items) {
    const art = document.createElement('article');
    if (!seenBefore.has(it.id)) art.classList.add('new');
    setHTML(
      art,
      `<h3>${esc(it.title)}</h3><p class="meta">${esc(it.ago)}${it.author ? ` · ${esc(it.author)}` : ''}</p><div class="body"></div>`,
    );
    // Intra's own rendered text, copied as nodes (links, lists, emojis intact).
    if (it.body) art.querySelector('.body')!.append(...[...it.body.childNodes].map((n) => n.cloneNode(true)));
    for (const a of art.querySelectorAll('a')) a.target = '_blank';
    list.append(art);
  }
  for (const a of ours) {
    const art = document.createElement('article');
    if (!seenBefore.has(seenId(a))) art.classList.add('new');
    art.append(
      announcementCard(a, ago(a.startsAt), (id) => {
        closeDrawer();
        void openEventPanel(id);
      }),
    );
    root.querySelector('.ours')!.append(art);
  }
  document.body.appendChild(host);
  document.documentElement.classList.add('ir-scroll-lock');
  loadNotes(root, host, unread, repaint);

  const bg = root.querySelector<HTMLElement>('.bg')!;
  root.querySelector('.x')!.addEventListener('click', closeDrawer);
  bg.addEventListener('mousedown', (e) => e.target === bg && closeDrawer());
  onKey = (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    closeDrawer();
  };
  document.addEventListener('keydown', onKey, true);
}

/** The drawer's notifications: page 1 now, the next page whenever you scroll near the end. */
function loadNotes(root: ShadowRoot, host: HTMLElement, unread: number, repaint: () => void) {
  const out = root.querySelector('.notes-list')!;
  const more = root.querySelector<HTMLElement>('.more')!;
  let page: number | undefined = 1;
  let shown = 0;
  let busy = false;
  const next = async () => {
    if (busy || !page || !host.isConnected) return;
    busy = true;
    const r = await fetchNotes(page);
    busy = false;
    if (!host.isConnected) return;
    if (!r) {
      more.textContent = "Couldn't load notifications.";
      return;
    }
    if (page === 1 && unread) void markAllRead().then(repaint);
    for (const n of r.notes) {
      const art = document.createElement(n.href ? 'a' : 'article');
      art.className = `note${shown++ < unread ? ' new' : ''}`;
      if (n.href) {
        // An event: our event panel here (logtime-events.ts) instead of intra's page. The link stays
        // intra's own (/events/<id>), so copying it or opening it in a new tab still works.
        const event = Number(n.href.match(/^https:\/\/profile\.intra\.42\.fr\/events\/(\d+)\/?$/)?.[1]);
        const a = art as HTMLAnchorElement;
        a.href = n.href;
        if (event) {
          a.addEventListener('click', (e) => {
            if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // a new tab or window: intra's page
            closeDrawer();
            if (!document.getElementById('smartModal')) return; // no panel here: intra's page (sent home, opened there)
            e.preventDefault();
            void openEventPanel(event);
          });
        }
      }
      setHTML(art, `<h3>${esc(n.title)}</h3><p class="meta">${esc(n.ago)}</p><div class="body"></div>`);
      art.querySelector('.body')!.textContent = n.text;
      out.append(art);
    }
    page = r.next;
    if (!page) {
      more.textContent = shown ? '' : 'No notifications.';
      more.hidden = !!shown;
      seeMore.disconnect();
    } else void check();
  };
  // Load on while the end of the list is in view (a short first page may not fill the drawer).
  let visible = false;
  const check = async () => {
    await new Promise(requestAnimationFrame);
    if (visible) void next();
  };
  const seeMore = new IntersectionObserver(
    ([e]) => {
      visible = e.isIntersecting;
      if (visible) void next();
    },
    { root: root.querySelector('.items'), rootMargin: '400px' },
  );
  seeMore.observe(more);
}
