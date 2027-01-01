// Hovering a login (intra marks them [data-tooltip-login]), or any link to someone's profile (the
// Evaluations card, project pages, clusters map seats), shows a card: the student's photo filling
// it, and over a dark fade at the bottom their name, login and level. Replaces intra's
// own tooltip (hidden in pages/slots.css), which lost its photo ("url(undefined)") and sat on a flat
// teal box. Same data source as intra's: /users/<login>?ams=true, cached for the session. Intra refuses
// pisciners (403): those come from our server.
import { fetchUserCard } from '../profile/data';

const HOST_ID = 'ir-user-tip';
const DELAY = 350;
const QUICK_DELAY = 120;
const W = 230;
const H = 270;

type Info = { login: string; name: string; image?: string; groups: string[]; level?: number };
type Raw = {
  login: string;
  usual_full_name?: string;
  full_name?: string;
  image?: { link?: string; versions?: { large?: string; medium?: string } };
  groups?: { name: string }[];
  cursus?: Record<string, { level?: number } | null>[]; // [{ "42cursus": { level } }, { "C Piscine": { level } }]
};

const memo = new Map<string, Promise<Info | undefined>>();

/** Hands over a student we already fetched elsewhere (friends panel), so their card shows at once. */
export function primeUserTip(info: Info) {
  if (!memo.has(info.login)) memo.set(info.login, Promise.resolve(info));
}

/** A student's photo (the hover card's lookup, cached the same way), or undefined. */
export const userPhoto = (login: string) => load(login, location.origin === PROFILE ? location.origin : PROFILE).then((i) => i?.image);

const plain = (html: string) => new DOMParser().parseFromString(html, 'text/html').body.textContent?.trim() ?? '';

/** Their Common Core level, or their piscine one before that. */
function levelOf(cursus: Raw['cursus']): number | undefined {
  const all = (Array.isArray(cursus) ? cursus : []).flatMap((c) => Object.entries(c ?? {}));
  const level = (all.find(([name]) => name === '42cursus') ?? all.find(([name]) => /piscine/i.test(name)))?.[1]?.level;
  return typeof level === 'number' ? level : undefined;
}

/** Intra's own answer, or undefined when it refuses (or can't be reached). */
async function fromIntra(login: string, base: string): Promise<Info | undefined> {
  const res = await fetch(`${base}/users/${encodeURIComponent(login)}?ams=true`, {
    credentials: 'include',
    headers: { Accept: 'application/json; charset=utf-8' },
  });
  if (!res.ok) return undefined;
  const r = (await res.json()) as Raw;
  return {
    login: r.login,
    name: r.usual_full_name || r.full_name || r.login,
    image: r.image?.versions?.large ?? r.image?.versions?.medium ?? r.image?.link ?? undefined,
    groups: (r.groups ?? []).map((g) => plain(g.name)).filter(Boolean),
    level: levelOf(r.cursus),
  };
}

function load(login: string, base: string) {
  let p = memo.get(login);
  if (p) return p;
  p = (async () => {
    const key = `ir-tip3:${login}`;
    try {
      const hit = sessionStorage.getItem(key);
      if (hit) return JSON.parse(hit) as Info;
    } catch {}
    const info = (await fromIntra(login, base).catch(() => undefined)) ?? (await fetchUserCard(login));
    if (!info) return undefined;
    try {
      sessionStorage.setItem(key, JSON.stringify(info));
    } catch {}
    return info;
  })().catch(() => undefined);
  memo.set(login, p);
  return p;
}

const CSS = `
:host { all: initial; }
.card {
  position: fixed;
  z-index: 3000;
  width: ${W}px;
  height: ${H}px;
  border-radius: 16px;
  overflow: hidden;
  background: #1b1d24;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(var(--ir-ink), 0.1);
  font-family: futura-pt, Helvetica, Arial, sans-serif;
  color: #fff;
  pointer-events: none;
  opacity: 0;
  transform: translateY(4px) scale(0.98);
  transition: opacity 120ms ease, transform 120ms ease;
}
.card.below { transform: translateY(-4px) scale(0.98); }
.card.on, .card.below.on { opacity: 1; transform: none; }
.photo {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  box-sizing: border-box;
  padding-bottom: 35%;
  background: linear-gradient(135deg, var(--ir-surface-3), var(--ir-surface)) center / cover no-repeat;
  font-size: 64px;
  font-weight: 600;
  color: rgba(var(--ir-ink), 0.18);
}
.groups { position: absolute; top: 10px; left: 10px; right: 10px; display: flex; flex-wrap: wrap; gap: 4px; }
.groups span {
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(6px);
  color: #fff;
  font-size: 10.5px;
  font-weight: 400;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.info {
  position: absolute;
  inset: auto 0 0;
  padding: 60px 14px 12px;
  background: linear-gradient(to bottom, rgba(0, 0, 0, 0), rgba(0, 0, 0, 0.72) 45%, rgba(0, 0, 0, 0.92));
}
p { margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.name { font-size: 17px; font-weight: 600; line-height: 1.25; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.6); }
.row { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-top: 2px; font-size: 12.5px; line-height: 1.35; color: rgba(255, 255, 255, 0.7); }
.level { flex: none; }
.level b { font-weight: 600; color: #fff; font-variant-numeric: tabular-nums; }
`;

let card: HTMLElement | undefined;
let current: Element | undefined;
let timer: number | undefined;

function ensureCard() {
  if (card?.isConnected) return card;
  const host = document.createElement('div');
  host.id = HOST_ID;
  const root = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = CSS;
  card = document.createElement('div');
  card.className = 'card';
  root.append(style, card);
  document.body.append(host);
  return card;
}

function place(c: HTMLElement, link: Element) {
  const r = link.getBoundingClientRect();
  const below = r.top < H + 16;
  const top = below ? r.bottom + 10 : r.top - H - 10;
  const left = Math.min(Math.max(8, r.left + r.width / 2 - W / 2), innerWidth - W - 8);
  c.style.top = `${top}px`;
  c.style.left = `${left}px`;
  c.classList.toggle('below', below);
}

/** `detail`: one more thing next to the login, from the hovered element (data-tooltip-detail). */
function fill(c: HTMLElement, info: Info, detail?: string | null) {
  const add = (to: HTMLElement, tag: string, cls: string, text = '') => {
    const el = document.createElement(tag);
    el.className = cls;
    el.textContent = text;
    to.append(el);
    return el;
  };
  c.replaceChildren();
  const photo = add(c, 'div', 'photo', info.image ? '' : info.name.charAt(0).toUpperCase());
  if (info.image) photo.style.backgroundImage = `url("${info.image.replace(/"/g, '%22')}")`;
  if (info.groups.length) {
    const groups = add(photo, 'div', 'groups');
    for (const name of info.groups.slice(0, 3)) add(groups, 'span', '', name);
  }
  const box = add(c, 'div', 'info');
  add(box, 'p', 'name', info.name);
  // Without a name, the login is already the title.
  const sub = [info.name === info.login ? '' : info.login, detail].filter(Boolean).join(' · ');
  const row = add(box, 'div', 'row');
  add(row, 'p', '', sub);
  if (info.level === undefined) return;
  add(row, 'span', 'level', 'Level ').append(Object.assign(document.createElement('b'), { textContent: info.level.toFixed(2) }));
}

function hide() {
  clearTimeout(timer);
  current = undefined;
  card?.classList.remove('on');
}

const PROFILE = 'https://profile.intra.42.fr';
const PROFILE_LINK = /^https:\/\/profile\.intra\.42\.fr\/users\/([a-z0-9-]{1,32})\/?$/i;
// Menus and our own buttons: a card popping up there would be in the way.
const SKIP = '.main-left-navbar, .dropdown-menu, #ir-side-tools, .main-navbar, #ir-logo';

/** The student a hovered element stands for: intra's tooltip mark, or a link to their profile. */
function target(el: Element | null): { el: Element; login: string } | undefined {
  const marked = el?.closest?.('[data-tooltip-login]');
  if (marked) {
    const login = marked.getAttribute('data-tooltip-login');
    return login ? { el: marked, login } : undefined;
  }
  const a = el?.closest?.<HTMLAnchorElement>('a[href]');
  const login = a?.href.match(PROFILE_LINK)?.[1];
  if (!a || !login || a.closest(SKIP)) return undefined;
  return { el: a, login };
}

async function show(link: Element, login: string) {
  const base = link.getAttribute('data-tooltip-url') || (location.origin === PROFILE ? location.origin : PROFILE);
  const c = ensureCard();
  // The Milestones dots know the level themselves (data-tooltip-level): enough for a card if nothing else answers.
  const known = link.getAttribute('data-tooltip-level');
  const level = known ? Number(known) : undefined;
  const found = await load(login, base);
  if (current !== link || (!found && level === undefined)) return;
  const info: Info = found ? { ...found, level: found.level ?? level } : { login, name: login, groups: [], level };
  fill(c, info, link.getAttribute('data-tooltip-detail'));
  place(c, link);
  // Wait for the photo, so it doesn't pop in after the card.
  if (info.image) {
    const img = new Image();
    img.src = info.image;
    await Promise.race([img.decode().catch(() => {}), new Promise((r) => setTimeout(r, 400))]);
    if (current !== link) return;
  }
  c.classList.add('on');
}

export function initUserTooltips() {
  const onPointer = (e: MouseEvent) => {
    if (e.buttons) return hide(); // dragging (the Milestones rings, a window)
    // Our own shadow-root UIs (friends panel) opt in by marking an element with data-tooltip-login:
    // look for one along the composed path, since e.target here is just their host.
    const marked = e.composedPath().find((n): n is Element => n instanceof Element && n.hasAttribute('data-tooltip-login'));
    const t = marked ? target(marked) : target(e.target as Element);
    if (t?.el === current) return;
    hide();
    if (!t) return;
    current = t.el;
    // Photos in our own panels are hovered on purpose: no need to wait as long as for page links. Except the
    // Milestones dots: crossing the rings shouldn't ask intra for everyone on the way.
    timer = window.setTimeout(() => void show(t.el, t.login), marked && marked.getRootNode() !== document && !marked.hasAttribute('data-tooltip-detail') ? QUICK_DELAY : DELAY);
  };
  document.addEventListener('mouseover', onPointer);
  // Firefox doesn't always send mouseover inside our shadow roots (moving from a row link onto the
  // photo in it): mousemove still arrives, and does nothing while the target stays the same.
  document.addEventListener('mousemove', onPointer, { passive: true });
  addEventListener('scroll', hide, { capture: true, passive: true });
  addEventListener('wheel', hide, { capture: true, passive: true }); // zooming moves what's under the card
  addEventListener('pointerdown', hide, { capture: true });
  addEventListener('blur', hide);
}
