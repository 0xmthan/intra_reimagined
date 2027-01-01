// Everything the new profile header shows, read from intra's own (hidden) banner plus the same
// JSON endpoints intra's page calls. Works on your own home page and on other users' profiles.
// Interactive bits (title picker, cursus select, "give points") keep a handle on intra's original
// element so we can trigger intra's own behaviour instead of re-implementing it.
import { myLogin } from '../core/me';
import { dropToken, getToken } from '../core/auth';

export interface TitleOption {
  label: string;
  active: boolean;
  el: HTMLAnchorElement;
}

export interface HeroData {
  own: boolean;
  login: string;
  name: string;
  title: string;
  titles: TitleOption[];
  /** Custom badges next to the name (LEADER, TUTOR, ...), each with intra's own look. */
  badges: Badge[];
  avatar?: string;
  cover?: string;
  coalition?: { name: string; color: string; href?: string; score?: number; rank?: number; icon?: string };
  wallet?: string;
  evalPoints?: string;
  giveEl?: HTMLElement;
  grade?: string;
  cursus: { value: string; options: { value: string; label: string }[]; el?: HTMLSelectElement };
  level?: { level: number; pct: number; href?: string };
  location: { available: boolean; text: string };
  campus?: string;
  email?: string;
  phone?: string;
  /** When the user did the C Piscine, from their earliest piscine project (e.g. "Sep 2025"). */
  piscine?: { label: string; date: Date };
  links: { graph?: string; resume?: string; edit?: string };
}

export interface Goals {
  edtrax_weeks?: Week[];
  probationary_period?: boolean;
  next_milestone?: string; // dd.mm.yyyy
  next_milestone_days?: number;
  cc_eta?: string; // dd.mm.yyyy
  cc_validated?: boolean; // common core done (e.g. Transcender): no ETA, no milestones
  cc_eta_days?: string;
  // Old blackhole system (e.g. accounts blackholed before pace): days left, negative once absorbed.
  singularity?: number;
  bh_date?: string; // dd.mm.yyyy
  // Freeze in progress: days until it ends, and its end date (dd.mm.yyyy).
  agu?: number;
  agu_date?: string;
}

export interface Week {
  name: string;
  hours: number;
  text: string;
}

export interface CoalitionInfo {
  name?: string;
  score?: number;
  rank?: number;
  color?: string;
  icon?: string;
  cover?: string;
}

const txt = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
const bgUrl = (el: Element | null | undefined) =>
  el ? getComputedStyle(el).backgroundImage.match(/url\(["']?(.*?)["']?\)/)?.[1] : undefined;

export interface Badge {
  text: string;
  background?: string; // image url
  fill?: string; // background color
  color?: string;
  stroke?: string; // -webkit-text-stroke
}

/**
 * A badge's look comes from inline styles (on the badge, and on a span inside it for text color
 * and outline). Read those, not computed styles: dark mode recolors grey text and backgrounds.
 */
function readBadge(el: HTMLElement): Badge {
  const parse = (s: string | null | undefined) => {
    const t = document.createElement('span');
    t.setAttribute('style', s ?? '');
    return t.style;
  };
  const outer = parse(el.getAttribute('style'));
  const inner = parse(el.querySelector('[style]')?.getAttribute('style'));
  return {
    text: txt(el),
    background: bgUrl(el),
    fill: outer.backgroundColor || undefined,
    color: inner.color || outer.color || undefined,
    stroke: inner.webkitTextStroke || outer.webkitTextStroke || undefined,
  };
}

export function readHero(): HeroData | undefined {
  const q = <T extends Element = Element>(s: string, root: ParentNode = document) => root.querySelector<T>(s);
  const qa = <T extends Element = Element>(s: string, root: ParentNode = document) => [...root.querySelectorAll<T>(s)];

  const nameBox = q('.profile-item .profile-name');
  const loginEl = q<HTMLElement>('.profile-name .login[data-login]');
  const login = loginEl?.dataset.login;
  if (!nameBox || !login) return undefined;

  const me = myLogin();
  const own = location.pathname === '/' || me === login;

  const nameEl = q('.name', nameBox)?.cloneNode(true) as Element | undefined;
  nameEl?.querySelectorAll('.user-badge').forEach((b) => b.remove());
  const name = txt(nameEl) || login;

  const titles: TitleOption[] = qa<HTMLAnchorElement>('#title-selector .dropdown-menu a').map((a) => ({
    label: txt(a),
    active: !!a.closest('li')?.classList.contains('active'),
    el: a,
  }));

  const badges = qa<HTMLElement>('.profile-name .user-badge').map(readBadge).filter((b) => b.text);

  // Others' pages show their photo; your own home page only has your navbar avatar.
  const avatar = bgUrl(q('.profile-item .user-image')) ?? (own ? bgUrl(q('.user-profile-picture')) : undefined);

  const coalSpan = q<HTMLElement>('.profile-name .coalition-span');
  const coalition = coalSpan
    ? {
        name: txt(coalSpan),
        color: coalSpan.style.color || '#00babc',
        href: q<HTMLAnchorElement>('.profile-name .coalition-name a, .profile-name .user-banner a')?.href,
        score: Number(txt(q('#coalition-score .value'))) || undefined,
        rank: Number(txt(q('#coalition-rank .value'))) || undefined,
      }
    : undefined;

  const select = q<HTMLSelectElement>('.cursus-user-select');
  const cursus = {
    value: select?.value || '42cursus',
    options: qa<HTMLOptionElement>('option', select ?? document.createElement('select')).map((o) => ({ value: o.value, label: txt(o) })),
    el: select ?? undefined,
  };

  const levelEl = qa<HTMLAnchorElement>('.user-progress .progress-container').find((a) => a.dataset.cursus === cursus.value);
  const lm = txt(levelEl?.querySelector('.on-progress')).match(/level\s+(\d+)\s*-\s*(\d+)%/i);

  const status = txt(q('.user-poste-status'));
  const seat = txt(q('.user-poste-infos')).replace(/^-$/, '');
  const available = !!seat && !/unavailable/i.test(status);

  const actions = qa<HTMLAnchorElement>('.profile-name .button-actions a');

  return {
    own,
    login,
    name,
    title: titles.find((t) => t.active)?.label || txt(loginEl) || login,
    titles,
    badges,
    avatar,
    cover: bgUrl(q('.profile-item .profile-banner')),
    coalition,
    wallet: txt(q('.user-wallet-value')).replace(/\s*₳$/, '') || undefined,
    evalPoints: txt(q('.user-correction-point-value > div')) || txt(q('.user-correction-point-value')) || undefined,
    giveEl: q<HTMLElement>('.correction-point-btn') ?? undefined,
    grade: txt(q(`.user-grade[data-cursus="${cursus.value}"] .user-grade-value`)) || undefined,
    cursus,
    level: lm ? { level: Number(lm[1]), pct: Number(lm[2]), href: levelEl?.href } : undefined,
    location: { available, text: available ? seat : 'Unavailable' },
    campus: txt(q('.profile-item .icon-location')?.parentElement) || undefined,
    piscine: readPiscine(),
    email: q<HTMLAnchorElement>('.profile-item a[href^="mailto:"]')?.href.replace(/^mailto:/, '') || undefined,
    phone: txt(q('.profile-item a[href^="tel:"]')) || undefined,
    links: {
      graph: actions.find((a) => a.href.includes('graph'))?.href,
      resume: actions.find((a) => a.href.includes('resume'))?.href,
      edit: actions.find((a) => a.href.includes('/edit'))?.href,
    },
  };
}

/**
 * The profile's project list tags each project with its cursus and a date (`data-long-date`,
 * e.g. "2023-01-16 05:14:04 +0300"). The earliest C Piscine project falls in the piscine's
 * first week, which gives its month. Falls back to any piscine-like cursus.
 */
function readPiscine(root: ParentNode = document): HeroData['piscine'] {
  const items = [...root.querySelectorAll<HTMLElement>('.project-item[data-cursus]')];
  for (const re of [/(^|\s)c-piscine/, /piscine/]) {
    const dates = items
      .filter((el) => re.test(el.dataset.cursus ?? ''))
      .map((el) => el.querySelector<HTMLElement>('[data-long-date]')?.dataset.longDate)
      .map((s) => (s ? new Date(s.replace(' ', 'T').replace(/ ([+-]\d{2})(\d{2})$/, '$1:$2')) : undefined))
      .filter((d): d is Date => !!d && !isNaN(d.getTime()));
    if (dates.length) {
      const date = new Date(Math.min(...dates.map((d) => d.getTime())));
      return { date, label: date.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }) };
    }
  }
  return undefined;
}

async function getJSON<T>(url: string, withCookies = true): Promise<T | undefined> {
  try {
    const res = await fetch(url, { credentials: withCookies ? 'include' : 'omit', headers: { Accept: 'application/json' } });
    return res.ok ? ((await res.json()) as T) : undefined;
  } catch {
    return undefined;
  }
}

export const fetchGoals = (login: string, cursus: string) =>
  getJSON<Goals>(`/users/${encodeURIComponent(login)}/goals?cursus=${encodeURIComponent(cursus)}`);

export async function fetchCoalition(login: string, cursus: string): Promise<CoalitionInfo | undefined> {
  const j = await getJSON<{
    coalitions_user?: { score: number; rank: number; coalition: { name: string; color: string; image_url: string; cover_url: string } };
  }>(`/users/${encodeURIComponent(login)}/coalitions?cursus=${encodeURIComponent(cursus)}`);
  const c = j?.coalitions_user;
  return c
    ? { name: c.coalition.name, score: c.score, rank: c.rank, color: c.coalition.color, icon: c.coalition.image_url, cover: c.coalition.cover_url }
    : undefined;
}

/** "12h 34m" from seconds, the way intra's attendance writes it. */
const weekText = (total: number) => `${Math.floor(total / 3600)}h ${Math.floor((total % 3600) / 60)}m`;

/**
 * The last 4 full weeks (Mon–Sun) before `today`, newest first like `edtrax_weeks`; `secondsOn`: a day's
 * logtime, by date ("2026-12-21").
 */
export function lastWeeks(today: Date, secondsOn: (isoDay: string) => number): Week[] {
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const monday = today.getDate() - ((today.getDay() + 6) % 7);
  return [1, 2, 3, 4].map((ago) => {
    let total = 0;
    for (let i = 0; i < 7; i++) total += secondsOn(iso(new Date(today.getFullYear(), today.getMonth(), monday - ago * 7 + i)));
    return { name: ago === 1 ? 'Last week' : `W-${ago}`, hours: Math.floor(total / 3600), text: weekText(total) };
  });
}

/** The last 4 full weeks from intra's locations_stats. Last resort, when our server has nothing and goals have no attendance. */
export async function fetchLogtimeWeeks(login: string): Promise<Week[] | undefined> {
  const stats = await getJSON<Record<string, string>>(
    `https://translate.intra.42.fr/users/${encodeURIComponent(login)}/locations_stats.json`,
  );
  const secs = (t: string) => t.split(':').reduce((acc, n) => acc * 60 + Number(n), 0);
  return stats && lastWeeks(new Date(), (day) => secs(stats[day] ?? '0:0:0'));
}

/** Our API server (see server/), set at build time with VITE_IR_API; unset = not used. */
const IR_API = (import.meta.env.VITE_IR_API as string | undefined)?.replace(/\/+$/, '');
export const HAS_API = !!IR_API;

/** GET from our server with the login-with-42 token; 'auth' = not signed in (or signed out). */
async function irGet<T>(path: string, cache: RequestCache = 'default'): Promise<T | 'auth' | undefined> {
  const token = await getToken();
  if (!token) return 'auth';
  try {
    const res = await fetch(`${IR_API}${path}`, {
      credentials: 'omit',
      cache,
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    });
    if (res.status === 401) {
      dropToken();
      return 'auth';
    }
    return res.ok ? ((await res.json()) as T) : undefined;
  } catch {
    return undefined;
  }
}

// ---------- custom banners (server/banners.ts) ----------

/** Only our server's own image paths ever reach CSS (defence in depth on top of the server). */
const BANNER_PATH = /^\/banners\/[a-f0-9]{64}\.(png|jpg|gif|webp)$/;
const bannerUrl = (path: unknown) => (typeof path === 'string' && BANNER_PATH.test(path) ? `${IR_API}${path}` : null);

/** A full banner URL we built earlier (e.g. read back from a cache), or null if it isn't one. */
export const checkBannerUrl = (url: unknown) =>
  typeof url === 'string' && IR_API && url.startsWith(IR_API) ? bannerUrl(url.slice(IR_API.length)) : null;

/** Where a banner sits in the header (server/lib/banners.ts): the image point at (x%, y%) stays at
 *  the header's (x%, y%), and zoom scales it over "cover" (1 = just covers). */
export interface BannerPosition {
  x: number;
  y: number;
  zoom: number;
}
export const DEFAULT_BANNER_POSITION: BannerPosition = { x: 50, y: 50, zoom: 1 };
export const BANNER_MAX_ZOOM = 4;

/** A position from the server or a cache, or undefined if it isn't a valid one. */
export function checkBannerPosition(p: unknown): BannerPosition | undefined {
  if (!p || typeof p !== 'object') return undefined;
  const { x, y, zoom } = p as Record<string, unknown>;
  const ok = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
  return ok(x, 0, 100) && ok(y, 0, 100) && ok(zoom, 1, BANNER_MAX_ZOOM) ? { x, y, zoom } : undefined;
}

export interface CustomBanner {
  url: string;
  position: BannerPosition;
}

/** Someone's custom banner; null = none (use the coalition cover); undefined = unknown. */
export async function fetchBanner(login: string): Promise<CustomBanner | null | undefined> {
  if (!IR_API) return undefined;
  // no-cache: a banner someone just changed must show right away (the image is cached by hash).
  const j = await irGet<unknown>(`/v1/users/${encodeURIComponent(login)}/banner`, 'no-cache');
  return j && j !== 'auth' ? parseBanner(j) : undefined;
}

/** A /banner answer → the banner, or null for none. */
function parseBanner(v: unknown): CustomBanner | null {
  const j = (v ?? {}) as { url?: unknown; position?: unknown };
  const url = bannerUrl(j.url);
  return url ? { url, position: checkBannerPosition(j.position) ?? DEFAULT_BANNER_POSITION } : null;
}

export const BANNER_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
export const BANNER_MAX_BYTES = 10 * 1024 * 1024; // same as server/banners.ts MAX_BYTES

const authFetch = async (path: string, init: RequestInit & { headers?: Record<string, string> }) => {
  const token = await getToken();
  if (!IR_API || !token) return 'login' as const;
  const res = await fetch(`${IR_API}${path}`, { ...init, credentials: 'omit', headers: { Authorization: `Bearer ${token}`, ...init.headers } });
  const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.status === 401) dropToken();
  return { res, j };
};
const failed = (res: Response, j: Record<string, unknown>) => ({ error: typeof j.error === 'string' ? j.error : `Couldn't save (${res.status}).` });

/** Upload a new banner placed at `position` (or `null` to go back to the coalition cover). */
export async function saveBanner(file: File | null, position = DEFAULT_BANNER_POSITION): Promise<{ banner: CustomBanner | null } | { error: string }> {
  try {
    const q = new URLSearchParams({ x: String(position.x), y: String(position.y), zoom: String(position.zoom) });
    const r = await authFetch(file ? `/v1/me/banner?${q}` : '/v1/me/banner', {
      method: file ? 'PUT' : 'DELETE',
      headers: file ? { 'Content-Type': file.type || 'application/octet-stream' } : {},
      body: file ?? undefined,
    });
    if (r === 'login') return { error: 'Log in with 42 first.' };
    if (!r.res.ok) return failed(r.res, r.j);
    const url = bannerUrl(r.j.url);
    return { banner: url ? { url, position: checkBannerPosition(r.j.position) ?? position } : null };
  } catch {
    return { error: "Couldn't reach the server. Try again." };
  }
}

/** Move/zoom the current banner without uploading it again. */
export async function saveBannerPosition(position: BannerPosition): Promise<{ position: BannerPosition } | { error: string }> {
  try {
    const r = await authFetch('/v1/me/banner/position', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(position),
    });
    if (r === 'login') return { error: 'Log in with 42 first.' };
    if (!r.res.ok) return failed(r.res, r.j);
    return { position: checkBannerPosition(r.j.position) ?? position };
  } catch {
    return { error: "Couldn't reach the server. Try again." };
  }
}

// ---------- custom profile photos (server: /v1/users/:login/avatar, /v1/me/avatar) ----------

const AVATAR_PATH = /^\/avatars\/[a-f0-9]{64}\.(png|jpg|gif|webp)$/;
const avatarUrl = (path: unknown) => (typeof path === 'string' && AVATAR_PATH.test(path) ? `${IR_API}${path}` : null);

/** A full photo URL we built earlier (e.g. read back from a cache), or null if it isn't one. */
export const checkAvatarUrl = (url: unknown) =>
  typeof url === 'string' && IR_API && url.startsWith(IR_API) ? avatarUrl(url.slice(IR_API.length)) : null;

/** Someone's custom profile photo URL; null = none (intra's photo); undefined = unknown. */
export async function fetchAvatar(login: string): Promise<string | null | undefined> {
  if (!IR_API) return undefined;
  const j = await irGet<unknown>(`/v1/users/${encodeURIComponent(login)}/avatar`, 'no-cache');
  return j && j !== 'auth' ? parseAvatar(j) : undefined;
}

const parseAvatar = (v: unknown) => avatarUrl((v as { url?: unknown } | null)?.url);

export const AVATAR_MAX_BYTES = 5 * 1024 * 1024; // same as server/routes/profile.ts AVATAR_MAX_BYTES

/** Upload a new profile photo (or `null` to go back to intra's). Returns the new URL or an error. */
export async function saveAvatar(file: File | null): Promise<{ url: string | null } | { error: string }> {
  const token = await getToken();
  if (!IR_API || !token) return { error: 'Log in with 42 first.' };
  try {
    const res = await fetch(`${IR_API}/v1/me/avatar`, {
      method: file ? 'PUT' : 'DELETE',
      credentials: 'omit',
      headers: { Authorization: `Bearer ${token}`, ...(file ? { 'Content-Type': file.type || 'application/octet-stream' } : {}) },
      body: file ?? undefined,
    });
    const j = (await res.json().catch(() => ({}))) as { url?: unknown; error?: unknown };
    if (res.status === 401) dropToken();
    if (!res.ok) return { error: typeof j.error === 'string' ? j.error : `Couldn't save (${res.status}).` };
    return { url: avatarUrl(j.url) };
  } catch {
    return { error: "Couldn't reach the server. Try again." };
  }
}

// ---------- outstanding flags per project (server: /v1/users/:login/outstanding) ----------

/**
 * Outstanding flags `login` got, by project slug: how many, and who gave them (newest first; empty
 * when the server doesn't say). Undefined = unknown (no server, signed out).
 */
export async function fetchOutstanding(login: string): Promise<Record<string, { n: number; by: string[] }> | undefined> {
  if (!IR_API) return undefined;
  const j = await irGet<{ projects: unknown; givers?: unknown }>(`/v1/users/${encodeURIComponent(login)}/outstanding`);
  if (!j || j === 'auth' || typeof j.projects !== 'object' || !j.projects) return undefined;
  const givers = (typeof j.givers === 'object' && j.givers ? j.givers : {}) as Record<string, unknown>;
  const out: Record<string, { n: number; by: string[] }> = {};
  for (const [k, v] of Object.entries(j.projects)) {
    if (typeof v !== 'number' || v <= 0 || !/^[\w.-]{1,80}$/.test(k)) continue;
    const g = givers[k];
    const by = Array.isArray(g) ? g.filter((l): l is string => typeof l === 'string' && /^[a-z0-9-]{1,32}$/i.test(l)) : [];
    out[k] = { n: v, by };
  }
  return out;
}

// ---------- all-time logtime (server: /v1/users/:login/logtime/days) ----------

export interface LogtimeDays {
  /** The date where they study, as local midnight. */
  today: Date;
  /** Seconds at a campus computer by date ("2026-12-21"), oldest first; days without any are left out. */
  days: Map<string, number>;
}

const logtimeDays = new Map<string, Promise<LogtimeDays | undefined>>();

/** Every day `login` spent at a campus computer, in their campus's time zone; undefined = unknown (no server,
 * signed out, or the server couldn't reach 42). The header and the Logtime card share one request. */
export function fetchLogtimeDays(login: string): Promise<LogtimeDays | undefined> {
  let p = logtimeDays.get(login);
  if (!p) logtimeDays.set(login, (p = loadLogtimeDays(login)));
  return p;
}

async function loadLogtimeDays(login: string): Promise<LogtimeDays | undefined> {
  if (!IR_API) return undefined;
  const j = await irGet<{ today?: unknown; days?: unknown }>(`/v1/users/${encodeURIComponent(login)}/logtime/days`);
  const ISO_DAY = /^\d{4}-\d\d-\d\d$/;
  if (!j || j === 'auth' || typeof j.today !== 'string' || !ISO_DAY.test(j.today) || !j.days || typeof j.days !== 'object') return undefined;
  const [y, m, d] = j.today.split('-').map(Number);
  const days = Object.entries(j.days).filter((e): e is [string, number] => ISO_DAY.test(e[0]) && Number.isFinite(e[1]) && e[1] >= 0);
  return { today: new Date(y, m - 1, d), days: new Map(days.sort((a, b) => (a[0] < b[0] ? -1 : 1))) };
}

// ---------- campus events (server: /v1/users/:login/events) ----------

export interface CampusEvent {
  id: number;
  name: string;
  kind: string;
  location: string;
  begin: number; // ms
  end: number | null;
  subscribers: number;
  max: number | null; // null = no limit
}

/** The events in an answer of ours, with the raw object each came from. */
function campusEvents(list: unknown[]): [CampusEvent, Record<string, unknown>][] {
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  return list
    .filter((e): e is Record<string, unknown> => !!e && typeof e === 'object' && Number.isInteger((e as CampusEvent).id) && Number.isFinite((e as CampusEvent).begin))
    .map((e) => [
      {
        id: e.id as number,
        name: str(e.name),
        kind: str(e.kind),
        location: str(e.location),
        begin: e.begin as number,
        end: Number.isFinite(e.end) ? (e.end as number) : null,
        subscribers: Number.isInteger(e.subscribers) ? (e.subscribers as number) : 0,
        max: Number.isInteger(e.max) && (e.max as number) > 0 ? (e.max as number) : null,
      },
      e,
    ]);
}

/** Every event at your campus, or for someone else the ones they subscribed to, oldest first; undefined = unknown (no server, signed out). */
export async function fetchCampusEvents(login: string): Promise<CampusEvent[] | undefined> {
  if (!IR_API) return undefined;
  const j = await irGet<{ events: unknown }>(`/v1/users/${encodeURIComponent(login)}/events`);
  if (!j || j === 'auth' || !Array.isArray(j.events)) return undefined;
  return campusEvents(j.events).map(([e]) => e);
}

/** [start, end) in a text: what matched, to highlight. */
export type Span = [number, number];
export interface EventMatch extends CampusEvent {
  nameHits: Span[];
  /** The part of the description that matched, when the name alone didn't. */
  snippet?: { text: string; hits: Span[] };
}

const spanList = (v: unknown): Span[] =>
  Array.isArray(v) ? v.filter((s): s is Span => Array.isArray(s) && Number.isInteger(s[0]) && Number.isInteger(s[1]) && s[0] < s[1]) : [];

/**
 * Your campus's events (past ones too) matching `q`, best first, and how many there are in all;
 * 'pending' while the server loads that campus's for the first time; undefined = couldn't ask.
 */
export async function searchCampusEvents(q: string): Promise<{ total: number; events: EventMatch[] } | 'pending' | 'auth' | undefined> {
  if (!IR_API) return undefined;
  const j = await irGet<{ pending?: unknown; total?: unknown; events?: unknown }>(`/v1/events/search?q=${encodeURIComponent(q)}`);
  if (!j || j === 'auth') return j;
  if (j.pending) return 'pending';
  if (!Array.isArray(j.events)) return undefined;
  const events = campusEvents(j.events).map(([e, raw]): EventMatch => {
    const s = raw.snippet as { text?: unknown; hits?: unknown } | null | undefined;
    return { ...e, nameHits: spanList(raw.nameHits), snippet: s && typeof s.text === 'string' ? { text: s.text, hits: spanList(s.hits) } : undefined };
  });
  return { total: Number.isInteger(j.total) ? (j.total as number) : events.length, events };
}

export interface EventUser {
  login: string;
  name: string;
  image?: string;
  /** Their coalition at the viewer's campus, when the server knows it. */
  coalition?: { name: string; color: string; piscine: boolean };
}
const eventUsers = new Map<number, Promise<EventUser[] | undefined>>();

const eventCoalition = (c: unknown): EventUser['coalition'] => {
  const o = c as { name?: unknown; color?: unknown; piscine?: unknown } | null;
  return o && typeof o.name === 'string' && typeof o.color === 'string' && /^#[0-9a-f]{6}$/i.test(o.color)
    ? { name: o.name.slice(0, 40), color: o.color, piscine: o.piscine === true }
    : undefined;
};

/**
 * Who's subscribed to an event (once per page load; a failed fetch is tried again next time).
 * `count` is how many intra itself says there are: a list of another length is outdated, so it's
 * fetched again (the count is in the address, so the browser's cached answer isn't used either).
 */
export function fetchEventUsers(id: number, count?: number): Promise<EventUser[] | undefined> {
  const had = eventUsers.get(id);
  if (had && count === undefined) return had;
  const p = had
    ? had.then(async (old) => (old?.length === count ? old : ((await loadEventUsers(id, count)) ?? old)))
    : loadEventUsers(id, count);
  eventUsers.set(id, p);
  void p.then((v) => {
    if (!v && eventUsers.get(id) === p) eventUsers.delete(id);
  });
  return p;
}

async function loadEventUsers(id: number, count?: number): Promise<EventUser[] | undefined> {
  if (!IR_API) return undefined;
  const j = await irGet<{ users: unknown }>(`/v1/events/${id}/users${count === undefined ? '' : `?count=${count}`}`);
  if (!j || j === 'auth' || !Array.isArray(j.users)) return undefined;
  return j.users
    .filter((u): u is Record<string, unknown> => !!u && typeof u.login === 'string' && LOGIN_RE.test(u.login))
    .map((u) => ({
      login: u.login as string,
      name: typeof u.name === 'string' ? u.name : (u.login as string),
      image: typeof u.image === 'string' && CDN_IMAGE.test(u.image) ? u.image : undefined,
      coalition: eventCoalition(u.coalition),
    }));
}

export interface EventFeedback {
  login: string;
  rating: number; // 0–5
  comment: string;
  at: number;
  details: Record<string, number>; // interesting, pertinent, quality, accuracy → 0–4
}
const eventFeedbacks = new Map<number, Promise<EventFeedback[] | undefined>>();

/** Everyone's feedback on an event, oldest first (once per page load; failures are tried again). */
export function fetchEventFeedbacks(id: number): Promise<EventFeedback[] | undefined> {
  let p = eventFeedbacks.get(id);
  if (!p) {
    p = (async () => {
      if (!IR_API) return undefined;
      const j = await irGet<{ feedbacks: unknown }>(`/v1/events/${id}/feedbacks`);
      if (!j || j === 'auth' || !Array.isArray(j.feedbacks)) return undefined;
      const num = (v: unknown, max: number) => (Number.isFinite(v) ? Math.min(max, Math.max(0, v as number)) : 0);
      return j.feedbacks
        .filter((f): f is Record<string, unknown> => !!f && typeof f.login === 'string' && LOGIN_RE.test(f.login))
        .map((f) => ({
          login: f.login as string,
          rating: num(f.rating, 5),
          comment: typeof f.comment === 'string' ? f.comment : '',
          at: num(f.at, Number.MAX_SAFE_INTEGER),
          details: Object.fromEntries(
            Object.entries(f.details && typeof f.details === 'object' ? f.details : {})
              .filter(([k]) => /^[a-z_]{1,32}$/.test(k))
              .map(([k, v]) => [k, num(v, 4)]),
          ),
        }));
    })();
    p.then((v) => v || eventFeedbacks.delete(id));
    eventFeedbacks.set(id, p);
  }
  return p;
}

// ---------- friends (server: GET /v1/me/friends, PUT|DELETE /v1/me/friends/:login) ----------

const LOGIN_RE = /^[a-z0-9-]{1,32}$/;
const friendList = (v: unknown): string[] =>
  Array.isArray(v) ? v.map((f) => (f as { login?: unknown })?.login).filter((l): l is string => typeof l === 'string' && LOGIN_RE.test(l)) : [];

/** Your friends' logins, oldest first; 'auth' = not signed in; undefined = unknown (no server, offline). */
// ---------- other campuses' shops (server/products.ts) ----------

export interface ShopProduct {
  id: number;
  name: string;
  description: string;
  price: number;
  image: string | null;
}
export interface CampusShop {
  id: number;
  name: string;
  country: string;
  products: ShopProduct[];
}

/** Every other campus's products, by campus id; 'pending' while the server's first pass runs. */
export async function fetchOtherShops(): Promise<CampusShop[] | 'pending' | 'auth' | undefined> {
  const r = await irGet<{ campuses?: CampusShop[]; pending?: boolean }>('/v1/shops');
  if (r === 'auth' || r === undefined) return r;
  if (r.pending) return 'pending';
  return Array.isArray(r.campuses) ? r.campuses : undefined;
}

export async function fetchFriends(): Promise<string[] | 'auth' | undefined> {
  if (!IR_API) return undefined;
  const j = await irGet<{ friends: unknown }>('/v1/me/friends', 'no-cache');
  return j === 'auth' ? 'auth' : j ? friendList(j.friends) : undefined;
}

export interface FriendStat {
  name: string;
  image?: string;
  photo?: string;
  seat?: string;
  level?: number;
  wallet?: number;
  evalPoints?: number;
  at: number;
  /** `last`: when they were last logged in on campus (ms); absent = never. */
  hours?: { week: number; total: number; at: number; last?: number };
}

/**
 * Stats for your whole friends list in one request (server: friend-stats.ts): name, photo, seat,
 * level, wallet, eval points and logtime (this week counts from `weekStart`, your Monday in ms).
 */
export async function fetchFriendStats(weekStart: number): Promise<Record<string, FriendStat> | undefined> {
  if (!IR_API) return undefined;
  const j = await irGet<{ friends?: Record<string, unknown> }>(`/v1/me/friends/stats?week=${Math.round(weekStart)}`, 'no-cache');
  if (!j || j === 'auth' || !j.friends || typeof j.friends !== 'object') return undefined;
  const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
  const out: Record<string, FriendStat> = {};
  for (const [login, raw] of Object.entries(j.friends)) {
    if (!LOGIN_RE.test(login) || !raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const h = r.hours as Record<string, unknown> | undefined;
    const hours = h && num(h.week) !== undefined && num(h.total) !== undefined ? { week: h.week as number, total: h.total as number, at: num(h.at) ?? Date.now(), last: num(h.last) } : undefined;
    if (typeof r.name !== 'string') {
      if (hours) out[login] = { name: login, at: 0, hours }; // logtime only (42 didn't answer for them)
      continue;
    }
    out[login] = {
      name: r.name,
      // Only 42's own image host reaches the page.
      image: str(r.image)?.startsWith('https://') ? (r.image as string) : undefined,
      photo: str(r.photo)?.startsWith('https://') ? (r.photo as string) : undefined,
      seat: str(r.seat),
      level: num(r.level),
      wallet: num(r.wallet),
      evalPoints: num(r.evalPoints),
      at: num(r.at) ?? Date.now(),
      hours,
    };
  }
  return out;
}

/** Adds or removes a friend; the new list, or a message to show. Nothing is sent to them. */
export async function saveFriend(login: string, add: boolean): Promise<{ friends: string[] } | { error: string }> {
  const token = await getToken();
  if (!IR_API || !token) return { error: 'Log in with 42 to keep a friends list.' };
  if (!LOGIN_RE.test(login)) return { error: 'That isn’t a 42 login.' };
  try {
    const res = await fetch(`${IR_API}/v1/me/friends/${encodeURIComponent(login)}`, {
      method: add ? 'PUT' : 'DELETE',
      credentials: 'omit',
      headers: { Authorization: `Bearer ${token}` },
    });
    const j = (await res.json().catch(() => ({}))) as { friends?: unknown; error?: unknown };
    if (res.status === 401) dropToken();
    if (res.status === 404) return { error: `No student called ${login}.` };
    if (!res.ok) return { error: typeof j.error === 'string' ? j.error[0].toUpperCase() + j.error.slice(1) + '.' : `Couldn't save (${res.status}).` };
    return { friends: friendList(j.friends) };
  } catch {
    return { error: "Couldn't reach the server. Try again." };
  }
}

// ---------- Intra Reimagined users (server: /v1/users/:login/ir, /v1/me/ir) ----------

export interface IrTheme {
  mode: string;
  accent: string;
  /** Yours only: do visitors see it, and did you ever save one. */
  share?: boolean;
  saved?: boolean;
}

/**
 * Whether `login` uses the extension, and their theme (someone else's only if they share it, and you
 * don't always use yours).
 * For yourself, also whether you hid the badge and want announcement popups. undefined = unknown.
 */
/** `commits` only orders the list (most first); it isn't shown. */
export type Contributor = { github: string; avatar: string; commits: number; intra?: string };

const GITHUB_LOGIN = /^[A-Za-z0-9-]{1,39}$/;
const INTRA_LOGIN = /^[a-z0-9-]{1,32}$/;

/** Everyone who committed to the extension (bots left out), with their intra login when contributors.json links it. */
export async function fetchContributors(): Promise<Contributor[] | undefined> {
  if (!IR_API) return undefined;
  const j = await irGet<{ contributors?: unknown }>('/v1/contributors');
  if (!j || j === 'auth' || !Array.isArray(j.contributors)) return undefined;
  // Only fields we expect, in shapes we expect: they end up in the page's HTML.
  return j.contributors.flatMap((c: Record<string, unknown>) =>
    typeof c?.github === 'string' && GITHUB_LOGIN.test(c.github) &&
    typeof c.avatar === 'string' && c.avatar.startsWith('https://avatars.githubusercontent.com/')
      ? [{ github: c.github, avatar: c.avatar, commits: Number(c.commits) || 0, ...(typeof c.intra === 'string' && INTRA_LOGIN.test(c.intra) && { intra: c.intra }) }]
      : [],
  );
}

export type IrUser = { user: boolean; hidden?: boolean; announcementPopups?: boolean; ownThemeOnly?: boolean; intraCoalitions?: boolean; contributor?: boolean; theme?: IrTheme };

export async function fetchIrUser(login: string): Promise<IrUser | undefined> {
  if (!IR_API) return undefined;
  const j = await irGet<unknown>(`/v1/users/${encodeURIComponent(login)}/ir`, 'no-cache');
  return j && j !== 'auth' ? parseIrUser(j) : undefined;
}

function parseIrUser(v: unknown): IrUser {
  const j = (v ?? {}) as { user?: unknown; hidden?: unknown; announcementPopups?: unknown; ownThemeOnly?: unknown; intraCoalitions?: unknown; contributor?: unknown; theme?: Record<string, unknown> };
  const t = j.theme && typeof j.theme === 'object' ? j.theme : undefined;
  const theme =
    t && typeof t.mode === 'string' && typeof t.accent === 'string'
      ? { mode: t.mode, accent: t.accent, share: typeof t.share === 'boolean' ? t.share : undefined, saved: t.saved === true }
      : undefined;
  return {
    user: j.user === true,
    hidden: typeof j.hidden === 'boolean' ? j.hidden : undefined,
    announcementPopups: typeof j.announcementPopups === 'boolean' ? j.announcementPopups : undefined,
    ownThemeOnly: typeof j.ownThemeOnly === 'boolean' ? j.ownThemeOnly : undefined,
    intraCoalitions: typeof j.intraCoalitions === 'boolean' ? j.intraCoalitions : undefined,
    contributor: j.contributor === true,
    theme,
  };
}

/** Saves some of your own settings on the server; returns an error message on failure. */
async function saveIr(changes: Record<string, string | boolean | undefined>): Promise<{ error?: string }> {
  const token = await getToken();
  if (!IR_API || !token) return { error: 'Log in with 42 first.' };
  try {
    const res = await fetch(`${IR_API}/v1/me/ir`, {
      method: 'PUT',
      credentials: 'omit',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(changes),
    });
    if (res.status === 401) dropToken();
    return res.ok ? {} : { error: `Couldn't save (${res.status}).` };
  } catch {
    return { error: "Couldn't reach the server. Try again." };
  }
}

export const saveIrTheme = (t: { mode?: string; accent?: string; shareTheme?: boolean }) => saveIr(t);

/** Hides (or shows again) your badge. */
export const saveIrHidden = (hidden: boolean) => saveIr({ hidden });

/** Whether every profile shows in your theme: the server then leaves other people's out. */
export const saveOwnThemeOnly = (on: boolean) => saveIr({ ownThemeOnly: on });

/** Whether you see intra's own coalition pages (coalitions.ts also remembers it here). */
export const saveIntraCoalitions = (on: boolean) => saveIr({ intraCoalitions: on });

/** Whether important announcements pop up for you. */
export const saveAnnouncementPopups = (on: boolean) => saveIr({ announcementPopups: on });

// ---------- profile status (server: /v1/users/:login/status, /v1/me/status) ----------

export interface ProfileStatus {
  emoji: string | null;
  text: string | null;
  /** ms since epoch; null = stays until changed. */
  expiresAt: number | null;
}
export const STATUS_MAX_TEXT = 80; // same as server/lib/status.ts MAX_TEXT

const statusOf = (v: unknown): ProfileStatus | null => {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const emoji = typeof o.emoji === 'string' && o.emoji ? o.emoji.slice(0, 32) : null;
  const text = typeof o.text === 'string' && o.text ? o.text.slice(0, STATUS_MAX_TEXT * 4) : null;
  const expiresAt = typeof o.expiresAt === 'number' ? o.expiresAt : null;
  if (!emoji && !text) return null;
  if (expiresAt !== null && expiresAt <= Date.now()) return null;
  return { emoji, text, expiresAt };
};

/** `login`'s status; null = none; undefined = unknown (no server, signed out, offline). */
export interface ServerTitle {
  id: number;
  /** With their login filled in. */
  label: string;
  /** The one they show. */
  active: boolean;
}

/** Someone's titles; undefined = unknown. */
export async function fetchTitles(login: string): Promise<ServerTitle[] | undefined> {
  if (!IR_API) return undefined;
  const j = await irGet<unknown>(`/v1/users/${encodeURIComponent(login)}/titles`);
  return j && j !== 'auth' ? parseTitles(j, login) : undefined;
}

function parseTitles(v: unknown, login: string): ServerTitle[] | undefined {
  const j = v as { titles?: unknown } | null;
  if (!Array.isArray(j?.titles)) return undefined;
  return (j.titles as { id?: unknown; name?: unknown; selected?: unknown }[]).flatMap((t) =>
    Number.isInteger(t.id) && typeof t.name === 'string' && t.name
      ? [{ id: t.id as number, label: t.name.replace('%login', () => login), active: t.selected === true }]
      : [],
  );
}

export interface CampusTitles {
  titles: { id: number; name: string; count?: number }[];
  /** 0–99 while the server is still gathering them. */
  progress?: number;
}

/** Every title at your campus, most common first, without the login in it; undefined = couldn't load. */
export async function fetchCampusTitles(): Promise<CampusTitles | undefined> {
  if (!IR_API) return undefined;
  const j = await irGet<{ progress?: unknown; titles?: unknown }>('/v1/titles');
  if (!j || j === 'auth' || !Array.isArray(j.titles)) return undefined;
  const titles = (j.titles as Record<string, unknown>[]).flatMap((t) => {
    const name = typeof t.name === 'string' ? shortTitle(t.name, '%login') : '';
    return Number.isInteger(t.id) && name ? [{ id: t.id as number, name, count: typeof t.count === 'number' ? t.count : undefined }] : [];
  });
  return { titles, progress: typeof j.progress === 'number' ? Math.floor(j.progress) : undefined };
}

/** A title without the login in it ("mtaheri, Pika Pika" → "Pika Pika"); '' for the plain login. */
export const shortTitle = (label: string, login: string) =>
  label.replace(login, '').replace(/\s+/g, ' ').replace(/^[\s,]+|[\s,]+$/g, '');

export interface TitleHolder {
  login: string;
  name: string;
  image: string | null;
}

/** Everyone at your campus with a title, A–Z; undefined = couldn't load. */
export async function fetchTitleHolders(id: number): Promise<TitleHolder[] | undefined> {
  if (!IR_API) return undefined;
  const j = await irGet<{ holders?: unknown }>(`/v1/titles/${id}/holders`);
  if (!j || j === 'auth' || !Array.isArray(j.holders)) return undefined;
  return (j.holders as Record<string, unknown>[]).flatMap((h) =>
    typeof h.login === 'string' && LOGIN_RE.test(h.login)
      ? [{ login: h.login, name: typeof h.name === 'string' ? h.name : h.login, image: typeof h.image === 'string' && IMG.test(h.image) ? h.image : null }]
      : [],
  );
}

export async function fetchStatus(login: string): Promise<ProfileStatus | null | undefined> {
  if (!IR_API) return undefined;
  const j = await irGet<{ status: unknown }>(`/v1/users/${encodeURIComponent(login)}/status`, 'no-cache');
  return j && j !== 'auth' ? statusOf(j?.status) : undefined;
}

/** Sets your status (or clears it with null); returns what the server kept, or an error message. */
export async function saveStatus(s: ProfileStatus | null): Promise<{ status: ProfileStatus | null } | { error: string }> {
  const token = await getToken();
  if (!IR_API || !token) return { error: 'Log in with 42 to set a status.' };
  try {
    const res = await fetch(`${IR_API}/v1/me/status`, {
      method: s ? 'PUT' : 'DELETE',
      credentials: 'omit',
      headers: { Authorization: `Bearer ${token}`, ...(s ? { 'Content-Type': 'application/json' } : {}) },
      body: s ? JSON.stringify(s) : undefined,
    });
    const j = (await res.json().catch(() => ({}))) as { status?: unknown; error?: unknown };
    if (res.status === 401) dropToken();
    if (!res.ok) return { error: typeof j.error === 'string' ? j.error : `Couldn't save (${res.status}).` };
    return { status: statusOf(j.status) };
  } catch {
    return { error: "Couldn't reach the server. Try again." };
  }
}

// ---------- pinned achievements (server: /v1/users/:login/pins, /v1/me/pins) ----------

const pinList = (v: unknown) => (Array.isArray(v) ? v.filter((p): p is string => typeof p === 'string').slice(0, 2) : []);

/** The (up to 2) achievement names `login` pinned; undefined = unknown (no server, signed out). */
export async function fetchPins(login: string): Promise<string[] | undefined> {
  if (!IR_API) return undefined;
  const j = await irGet<{ pins: unknown }>(`/v1/users/${encodeURIComponent(login)}/pins`, 'no-cache');
  return j && j !== 'auth' ? pinList(j.pins) : undefined;
}

/** Saves your pins; returns what the server kept, or an error message. */
export async function savePins(pins: string[]): Promise<{ pins: string[] } | { error: string }> {
  const token = await getToken();
  if (!IR_API || !token) return { error: 'Log in with 42 to pin achievements.' };
  try {
    const res = await fetch(`${IR_API}/v1/me/pins`, {
      method: 'PUT',
      credentials: 'omit',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ pins }),
    });
    const j = (await res.json().catch(() => ({}))) as { pins?: unknown; error?: unknown };
    if (res.status === 401) dropToken();
    if (!res.ok) return { error: typeof j.error === 'string' ? j.error : `Couldn't save (${res.status}).` };
    return { pins: pinList(j.pins) };
  } catch {
    return { error: "Couldn't reach the server. Try again." };
  }
}

/** Official piscine month from 42's API via our server, e.g. "Nov 2025". */
export interface ApiPiscine {
  label: string; // "Nov 2025"
  month: string; // "november"
  year: string;
  campusId: number | null;
}

export async function fetchPiscine(login: string): Promise<ApiPiscine | undefined> {
  if (!IR_API) return undefined;
  // ?v= busts browser caches of older response shapes (bump it when the response changes).
  const j = await irGet<unknown>(`/v1/users/${encodeURIComponent(login)}/piscine?v=2`);
  return j && j !== 'auth' ? (parsePiscine(j) ?? undefined) : undefined;
}

/** A /piscine answer → the piscine; null = they have none. */
function parsePiscine(v: unknown): ApiPiscine | null {
  const j = (v ?? {}) as { month?: unknown; year?: unknown; campusId?: unknown };
  if (typeof j.month !== 'string' || typeof j.year !== 'string' || !MONTHS_RE.test(j.month) || !/^\d{4}$/.test(j.year)) return null;
  const date = new Date(`${j.month} 1, ${j.year}`);
  if (isNaN(date.getTime())) return null;
  const campusId = Number.isInteger(j.campusId) ? (j.campusId as number) : null;
  return { label: date.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }), month: j.month, year: j.year, campusId };
}
const MONTHS_RE = /^(january|february|march|april|may|june|july|august|september|october|november|december)$/;

// ---------- several profile parts in one request (server: /v1/users/:login/profile) ----------

/** What /profile can answer, each parsed like its own route's answer. */
export interface ProfileParts {
  banner: CustomBanner | null;
  avatar: string | null;
  status: ProfileStatus | null;
  ir: IrUser;
  titles: ServerTitle[];
  /** null = they have no piscine. */
  piscine: ApiPiscine | null;
}
export type ProfilePart = keyof ProfileParts;

/** The parts in a /profile answer or a cached copy of one; a part that's missing or malformed is left out. */
export function parseProfile(raw: Record<string, unknown>, login: string): Partial<ProfileParts> {
  const out: Partial<ProfileParts> = {};
  const has = (f: ProfilePart) => Object.hasOwn(raw, f) && raw[f] !== undefined;
  if (has('banner')) out.banner = parseBanner(raw.banner);
  if (has('avatar')) out.avatar = parseAvatar(raw.avatar);
  if (has('status')) out.status = statusOf((raw.status as { status?: unknown } | null)?.status);
  if (has('ir')) out.ir = parseIrUser(raw.ir);
  if (has('titles')) {
    const t = parseTitles(raw.titles, login);
    if (t) out.titles = t;
  }
  if (has('piscine')) out.piscine = parsePiscine(raw.piscine);
  return out;
}

/**
 * Several parts of someone's profile in one request. The server only answers what it knows without asking
 * 42, so a part can be missing: ask its own route for it. undefined = no answer at all (an older server,
 * offline, signed out): ask each route.
 */
export async function fetchProfile(login: string, fields: readonly ProfilePart[]): Promise<{ raw: Record<string, unknown>; parts: Partial<ProfileParts> } | undefined> {
  if (!IR_API) return undefined;
  const j = await irGet<unknown>(`/v1/users/${encodeURIComponent(login)}/profile?fields=${fields.join(',')}`, 'no-cache');
  if (!j || j === 'auth' || typeof j !== 'object' || Array.isArray(j)) return undefined;
  const raw = j as Record<string, unknown>;
  return { raw, parts: parseProfile(raw, login) };
}

export interface FamilyLink {
  patron: string;
  child: string;
  ongoing: boolean;
  since: string;
}
export interface Family {
  login: string;
  /** login → avatar (only https images from intra's CDN get through). */
  people: Map<string, string | undefined>;
  links: FamilyLink[];
  truncated: boolean;
}

const FAMILY_LOGIN = /^[a-z0-9-]{1,32}$/i;
const CDN_IMAGE = /^https:\/\/cdn\.intra\.42\.fr\/[^"'\\\s()]+$/;

/** Someone's patronage family (ancestors and descendants) from our server; checked field by field. */
export async function fetchFamily(login: string): Promise<Family | 'auth' | undefined> {
  if (!IR_API) return undefined;
  const j = await irGet<{ login?: unknown; people?: unknown; links?: unknown; truncated?: unknown }>(
    `/v1/users/${encodeURIComponent(login)}/family`,
  );
  if (!j || j === 'auth') return j;
  return checkFamily(j);
}

function checkFamily(j: { login?: unknown; people?: unknown; links?: unknown; truncated?: unknown }): Family | undefined {
  if (typeof j.login !== 'string' || !(FAMILY_LOGIN.test(j.login) || j.login === '-') || !j.people || typeof j.people !== 'object' || !Array.isArray(j.links))
    return undefined;
  const people = new Map<string, string | undefined>();
  for (const [l, v] of Object.entries(j.people as Record<string, { image?: unknown }>)) {
    if (!FAMILY_LOGIN.test(l)) continue;
    const img = v && typeof v.image === 'string' && CDN_IMAGE.test(v.image) ? v.image : undefined;
    people.set(l, img);
  }
  const links = (j.links as Record<string, unknown>[]).flatMap((x) =>
    x && typeof x.patron === 'string' && typeof x.child === 'string' && people.has(x.patron) && people.has(x.child)
      ? [{ patron: x.patron, child: x.child, ongoing: x.ongoing !== false, since: typeof x.since === 'string' ? x.since.slice(0, 10) : '' }]
      : [],
  );
  if (j.login !== '-' && !people.has(j.login)) people.set(j.login, undefined);
  return { login: j.login, people, links, truncated: j.truncated === true };
}

/** Every patronage family at your campus (people on both sides), from our server. */
export async function fetchCampusFamilies(): Promise<Pick<Family, 'people' | 'links'> | 'auth' | undefined> {
  if (!IR_API) return undefined;
  const j = await irGet<{ people?: unknown; links?: unknown }>('/v1/patronages');
  if (!j || j === 'auth') return j;
  // Same checks as fetchFamily, with a stand-in for its required login.
  const f = checkFamily({ ...j, login: '-' });
  return f && { people: f.people, links: f.links };
}

export interface PiscineStudent {
  login: string;
  name: string;
  image: string | null;
  active: boolean;
  piscineLevel?: number | null;
  /** 42cursus level; null = didn't get into the common core. */
  cursusLevel?: number | null;
  /** When 42 ended their 42cursus (ISO); in the past = blackholed. */
  cursusEndAt?: string | null;
}

/** Everyone from one piscine (same campus, month and year), via our server. */
export async function fetchPiscineStudents(p: ApiPiscine): Promise<PiscineStudent[] | undefined> {
  if (!IR_API || p.campusId === null) return undefined;
  // ?v= busts browser caches of older response shapes (bump it when the response changes).
  const j = await irGet<{ students: PiscineStudent[] }>(`/v1/piscines/${p.campusId}/${p.year}/${p.month}?v=3`);
  return j && j !== 'auth' ? j.students : undefined;
}

/**
 * Someone's full profile page (/users/<login>), parsed. Your home page (/) lacks parts of it (all
 * finished projects, patronages, piscine projects), so home features read them from here. One
 * fetch per page load, shared by everyone who asks.
 */
const profilePages = new Map<string, Promise<Document | undefined>>();
export function fetchProfilePage(login: string): Promise<Document | undefined> {
  let p = profilePages.get(login);
  if (!p) {
    p = fetch(`/users/${encodeURIComponent(login)}`, { credentials: 'include', headers: { Accept: 'text/html' } })
      .then(async (res) => (res.ok ? new DOMParser().parseFromString(await res.text(), 'text/html') : undefined))
      .catch(() => undefined);
    profilePages.set(login, p);
  }
  return p;
}

/** Your home page (/) only lists a couple of recent projects, so the piscine ones may be missing. */
export async function fetchPiscineFromProfile(login: string): Promise<HeroData['piscine']> {
  const doc = await fetchProfilePage(login);
  return doc ? readPiscine(doc) : undefined;
}

export interface EvalStats {
  total: number;
  failed: number;
  outstanding: number;
  /** On someone else's profile: evaluations between you and them, each way. */
  together?: {
    youEvaluatedThem: number;
    theyEvaluatedYou: number;
    /** Each one, newest first: the project, when (ms), and whether you were the evaluator. */
    evals: { project: string; slug: string; at: number; you: boolean; team: number; scaleTeam: number }[];
  };
}

/** What this student did as an evaluator (and, on someone else's profile, how often you two met: the server
 * knows who you are from your sign-in), via our server. */
export async function fetchEvalStats(login: string): Promise<EvalStats | 'auth' | undefined> {
  if (!IR_API) return undefined;
  const j = await irGet<EvalStats>(`/v1/users/${encodeURIComponent(login)}/evaluations`);
  if (j === 'auth') return j;
  if (!j || typeof j.total !== 'number') return undefined;
  const t = j.together;
  const together = t && {
    youEvaluatedThem: t.youEvaluatedThem,
    theyEvaluatedYou: t.theyEvaluatedYou,
    evals: (Array.isArray(t.evals) ? t.evals : []).filter(
      (e) => !!e && typeof e.project === 'string' && typeof e.slug === 'string' && Number.isFinite(e.at) && typeof e.you === 'boolean',
    ),
  };
  return { total: j.total, failed: j.failed, outstanding: j.outstanding, together };
}

// ---------- project comments (server: /v1/projects/:slug/comments, comments.ts) ----------

export type Standing = { kind: 'validated' | 'failed'; mark: number } | { kind: 'doing' } | { kind: 'none' };
export interface ProjectComment {
  id: number;
  parent: number | null;
  login: string | null; // null once deleted
  body: string; // Markdown
  standing: Standing | null;
  evaluated: number;
  at: number;
  editedAt: number | null;
  deleted: boolean;
  helpful: number;
  voted: boolean;
  mine: boolean;
}
export interface CommentsPage {
  project: { id: number; name: string };
  me: { login: string; standing: Standing | null; evaluated: number; admin: boolean };
  comments: ProjectComment[];
}

const standingOf = (v: unknown): Standing | null => {
  const s = v as Record<string, unknown> | null;
  if (!s || typeof s !== 'object') return null;
  if ((s.kind === 'validated' || s.kind === 'failed') && Number.isFinite(s.mark)) return { kind: s.kind, mark: s.mark as number };
  return s.kind === 'doing' || s.kind === 'none' ? { kind: s.kind } : null;
};

const commentOf = (v: unknown): ProjectComment | undefined => {
  const c = v as Record<string, unknown> | null;
  if (!c || typeof c !== 'object' || !Number.isInteger(c.id)) return undefined;
  const login = typeof c.login === 'string' && LOGIN_RE.test(c.login) ? c.login : null;
  return {
    id: c.id as number,
    parent: Number.isInteger(c.parent) ? (c.parent as number) : null,
    login,
    body: typeof c.body === 'string' ? c.body : '',
    standing: standingOf(c.standing),
    evaluated: Number.isInteger(c.evaluated) ? (c.evaluated as number) : 0,
    at: Number.isFinite(c.at) ? (c.at as number) : 0,
    editedAt: Number.isFinite(c.editedAt) ? (c.editedAt as number) : null,
    deleted: c.deleted === true || !login,
    helpful: Number.isInteger(c.helpful) ? (c.helpful as number) : 0,
    voted: c.voted === true,
    mine: c.mine === true,
  };
};

/** A project page's comments, and where you stand on it; 'auth' = not signed in. */
export async function fetchComments(slug: string): Promise<CommentsPage | 'auth' | undefined> {
  if (!IR_API) return undefined;
  const j = await irGet<Record<string, unknown>>(`/v1/projects/${encodeURIComponent(slug)}/comments`, 'no-store');
  if (!j || j === 'auth') return j;
  const p = j.project as Record<string, unknown> | undefined;
  const me = j.me as Record<string, unknown> | undefined;
  if (!p || !Number.isInteger(p.id) || !me || typeof me.login !== 'string' || !Array.isArray(j.comments)) return undefined;
  return {
    project: { id: p.id as number, name: typeof p.name === 'string' ? p.name : '' },
    me: { login: me.login, standing: standingOf(me.standing), evaluated: Number(me.evaluated) || 0, admin: me.admin === true },
    comments: j.comments.map(commentOf).filter((c): c is ProjectComment => !!c),
  };
}

/** A write to the comment routes: the JSON answer, or a message to show. */
async function commentWrite(method: string, path: string, body?: BodyInit, type = 'application/json'): Promise<{ data: Record<string, unknown> } | { error: string }> {
  const token = await getToken();
  if (!IR_API || !token) return { error: 'Log in with 42 first.' };
  try {
    const res = await fetch(`${IR_API}${path}`, {
      method,
      credentials: 'omit',
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': type } : {}) },
      body,
    });
    const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.status === 401) dropToken();
    if (!res.ok) return { error: typeof j.error === 'string' ? j.error : `Couldn't save (${res.status}).` };
    return { data: j };
  } catch {
    return { error: "Couldn't reach the server. Try again." };
  }
}

const savedComment = (r: { data: Record<string, unknown> } | { error: string }): ProjectComment | { error: string } =>
  'error' in r ? r : (commentOf(r.data.comment) ?? { error: 'Unexpected answer from the server.' });

export const postComment = async (slug: string, body: string, parent?: number) =>
  savedComment(await commentWrite('POST', `/v1/projects/${encodeURIComponent(slug)}/comments`, JSON.stringify({ body, parent })));

export const editComment = async (id: number, body: string) => savedComment(await commentWrite('PUT', `/v1/comments/${id}`, JSON.stringify({ body })));

export async function deleteComment(id: number): Promise<{ ok: true } | { error: string }> {
  const r = await commentWrite('DELETE', `/v1/comments/${id}`);
  return 'error' in r ? r : { ok: true };
}

export async function voteComment(id: number, on: boolean): Promise<{ helpful: number; voted: boolean } | { error: string }> {
  const r = await commentWrite(on ? 'PUT' : 'DELETE', `/v1/comments/${id}/helpful`);
  return 'error' in r ? r : { helpful: Number(r.data.helpful) || 0, voted: r.data.voted === true };
}

export const COMMENT_IMAGE_MAX_BYTES = 5 * 1024 * 1024; // same as server/comments.ts MAX_IMAGE
const COMMENT_IMAGE_PATH = /^\/comment-images\/[a-f0-9]{64}\.(png|jpg|gif|webp)$/;

/** Uploads an image for a comment; returns its public URL. */
export async function uploadCommentImage(file: Blob): Promise<{ url: string } | { error: string }> {
  if (file.size > COMMENT_IMAGE_MAX_BYTES) return { error: 'Images up to 5 MB.' };
  const r = await commentWrite('POST', '/v1/comment-images', file, file.type || 'application/octet-stream');
  if ('error' in r) return r;
  const url = r.data.url;
  return typeof url === 'string' && COMMENT_IMAGE_PATH.test(url) ? { url: `${IR_API}${url}` } : { error: 'Unexpected answer from the server.' };
}

/** Images in comments are shown only from our own server. */
export const isCommentImage = (url: string) => !!IR_API && url.startsWith(`${IR_API}/comment-images/`) && COMMENT_IMAGE_PATH.test(url.slice(IR_API.length));

// ---------- the campus's students by milestone (server: /v1/milestones) ----------

export interface MilestoneStudent {
  login: string;
  /** Their small photo (intra's CDN), or null. */
  image: string | null;
  /** 0–6: the one they're on (one past their highest validated rank); 6 also for transcenders. */
  milestone: number;
  transcended: boolean;
  /** In the C Piscine now (milestone -1): drawn in a funnel under milestone 0. */
  piscine: boolean;
  /** An alumnus (past transcended): drawn outside the transcenders. */
  alumni: boolean;
  /** When they became an alumnus (ms), if known. */
  alumnizedAt: number | null;
  /** 'new' (Python) or 'old' (C/C++) Common Core; null/undefined when the server can't tell. */
  curriculum?: 'new' | 'old' | null;
  /** The day they started the Common Core ("2026-08-03") and the month of their piscine ("2026-07"), if known. */
  kickoff?: string;
  pool?: string;
  level: number;
  /** Uses Intra Reimagined (and shows it). */
  ir?: boolean;
  /** Stands for someone who uses it but hides it: nothing but their ring is known. */
  anon?: boolean;
}

/** The rings as the server names them in `anon`. */
const ANON_RINGS = ['piscine', '0', '1', '2', '3', '4', '5', '6', 'transcended', 'alumni'];

export type Milestones =
  | { state: 'ok'; refreshedAt: number; students: MilestoneStudent[]; /** Users who hide it; undefined: the server doesn't say who uses it. */ anon?: MilestoneStudent[]; /** Everyone who uses it, also those on too small a ring to be in `anon`. */ irTotal?: number; /** Some campuses aren't loaded yet. */ partial?: boolean }
  | { state: 'pending' } // the server's first load for this campus is still running
  | { state: 'auth' }
  | { state: 'error' };

const IMG = /^https:\/\/cdn\.intra\.42\.fr\//;

/** A student's hover card from 42's API, for those intra refuses to show (pisciners). */
export async function fetchUserCard(login: string) {
  if (!IR_API) return undefined;
  const j = await irGet<Record<string, unknown>>(`/v1/users/${encodeURIComponent(login)}/card`);
  if (!j || j === 'auth' || typeof j.login !== 'string') return undefined;
  return {
    login: j.login,
    name: typeof j.name === 'string' ? j.name : j.login,
    image: typeof j.image === 'string' && IMG.test(j.image) ? j.image : undefined,
    groups: Array.isArray(j.groups) ? j.groups.filter((g) => typeof g === 'string') : [],
    level: typeof j.level === 'number' ? j.level : undefined,
  };
}

/** Your campus's active students by milestone, as the server last saw them (refreshed every few hours). */
export const fetchMilestones = () => milestoneList('/v1/milestones');

/** Who uses Intra Reimagined at every campus, by milestone. */
export const fetchMilestoneUsers = () => milestoneList('/v1/milestones/users');

async function milestoneList(path: string): Promise<Milestones> {
  if (!IR_API) return { state: 'error' };
  const j = await irGet<{ pending?: unknown; refreshedAt?: unknown; students?: unknown; anon?: unknown; irTotal?: unknown; partial?: unknown }>(path, 'no-cache');
  if (j === 'auth') return { state: 'auth' };
  if (!j) return { state: 'error' };
  if (j.pending === true) return { state: 'pending' };
  if (!Array.isArray(j.students)) return { state: 'error' };
  const students = (j.students as Record<string, unknown>[]).flatMap((s): MilestoneStudent[] => {
    const login = typeof s.login === 'string' ? s.login : '';
    const milestone = Number(s.milestone);
    const piscine = s.piscine === true;
    if (!LOGIN_RE.test(login) || !Number.isInteger(milestone) || milestone < (piscine ? -1 : 0) || milestone > 6) return [];
    const curriculum = s.curriculum === 'new' || s.curriculum === 'old' ? s.curriculum : null;
    return [
      {
        login,
        image: typeof s.image === 'string' && IMG.test(s.image) ? s.image : null,
        milestone,
        transcended: s.transcended === true || s.alumni === true,
        piscine,
        alumni: s.alumni === true,
        alumnizedAt: s.alumni === true && Number.isFinite(s.alumnizedAt) ? (s.alumnizedAt as number) : null,
        curriculum,
        kickoff: typeof s.kickoff === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.kickoff) ? s.kickoff : undefined,
        pool: typeof s.pool === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s.pool) ? s.pool : undefined,
        level: Number(s.level) || 0,
        ir: s.ir === true,
      },
    ];
  });
  const counts = j.anon && typeof j.anon === 'object' ? (j.anon as Record<string, unknown>) : undefined;
  const anon = counts && ANON_RINGS.flatMap((ring) => {
    const n = Math.min(Math.max(0, Math.floor(Number(counts[ring]) || 0)), 1000);
    const done = ring === 'transcended' || ring === 'alumni';
    return Array.from({ length: n }, (): MilestoneStudent => ({
      login: '', image: null, level: 0, alumnizedAt: null, anon: true,
      milestone: ring === 'piscine' ? -1 : done ? 6 : Number(ring),
      piscine: ring === 'piscine', transcended: done, alumni: ring === 'alumni',
    }));
  });
  const at = typeof j.refreshedAt === 'string' || typeof j.refreshedAt === 'number' ? new Date(j.refreshedAt).getTime() : NaN;
  const irTotal = typeof j.irTotal === 'number' && Number.isInteger(j.irTotal) && j.irTotal >= 0 ? j.irTotal : undefined;
  return { state: 'ok', refreshedAt: Number.isNaN(at) ? Date.now() : at, students, anon, irTotal, partial: j.partial === true };
}

// ---------- the coalition tournament (server: /v1/coalitions) ----------

const POINT_KINDS = ['project', 'exam', 'evaluation', 'dollars', 'logtime', 'patronage', 'service', 'other'] as const;
/** `coalition`: its index in the tournament's list. */
export interface TournamentPerson { login: string; name: string; image: string | null; /** Larger, only for the first few. */ photo?: string; coalition: number }
/** `person`: their index in the list, -1 if they left. `reason`: 42's words. */
export interface Point { person: number; coalition: number; value: number; kind: (typeof POINT_KINDS)[number]; reason: string; at: number }
export interface Tournament {
  blocId: number;
  start: number;
  refreshedAt: number;
  coalitions: { id: number; name: string; slug: string; color: string; image: string | null; cover: string | null; score: number; members: number; master: TournamentPerson | null }[];
  people: TournamentPerson[];
  /** Newest first. */
  points: Point[];
}

/** The running tournament at your campus; 'none': it has no coalitions. */
export async function fetchTournament(): Promise<{ state: 'ok'; tournament: Tournament } | { state: 'pending' | 'auth' | 'none' | 'error' }> {
  const j = await irGet<Record<string, unknown>>('/v1/coalitions', 'no-cache');
  if (j === 'auth') return { state: 'auth' };
  if (!j) return { state: 'error' };
  if (j.pending === true) return { state: 'pending' };
  if (j.none === true) return { state: 'none' };
  if (!Array.isArray(j.coalitions) || !Array.isArray(j.people) || !Array.isArray(j.points) || !Array.isArray(j.reasons)) return { state: 'error' };
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const num = (v: unknown) => (Number.isFinite(v) ? (v as number) : 0);
  const img = (v: unknown) => (typeof v === 'string' && IMG.test(v) ? v : null);
  const person = (p: Record<string, unknown>): TournamentPerson => ({ login: LOGIN_RE.test(str(p.login)) ? str(p.login) : '', name: str(p.name) || str(p.login), image: img(p.image), photo: img(p.photo) ?? undefined, coalition: num(p.coalition) });
  const coalitions = (j.coalitions as Record<string, unknown>[]).map((c) => ({
    id: num(c.id),
    name: str(c.name),
    slug: /^[\w-]{1,80}$/.test(str(c.slug)) ? str(c.slug) : String(num(c.id)),
    color: /^#[0-9a-f]{6}$/i.test(str(c.color)) ? str(c.color) : '#888888',
    image: img(c.image),
    cover: img(c.cover),
    score: num(c.score),
    members: num(c.members),
    master: c.master && typeof c.master === 'object' ? person(c.master as Record<string, unknown>) : null,
  }));
  if (!coalitions.length) return { state: 'none' };
  const reasons = j.reasons.map(str);
  const points = (j.points as unknown[][]).filter(Array.isArray).map(([who, coalition, value, kind, reason, at]): Point => ({
    person: num(who),
    coalition: num(coalition),
    value: num(value),
    kind: POINT_KINDS.find((k) => k === kind) ?? 'other',
    reason: reasons[num(reason)] ?? '',
    at: num(at) * 1000,
  }));
  return {
    state: 'ok',
    tournament: { blocId: num(j.blocId), start: Date.parse(str(j.start)) || Date.now(), refreshedAt: Date.parse(str(j.refreshedAt)) || Date.now(), coalitions, people: (j.people as Record<string, unknown>[]).map(person), points },
  };
}

// ---------- our own announcements, and the admin panel (server: /v1/announcements, /v1/admin) ----------

export interface Announcement {
  id: number;
  source: 'ir' | 'council' | 'coalition' | 'other';
  /** The custom sender's name, for `other`. */
  sourceName: string | null;
  title: string;
  /** Markdown. */
  body: string;
  /** The poster's URL. */
  image: string | null;
  /** Its button goes to this event, or to `link`; neither = no button. */
  eventId: number | null;
  link: string | null;
  /** What the button says; null = the usual words. */
  buttonText: string | null;
  /** Shown once as a popup too. */
  important: boolean;
  startsAt: number;
  endsAt: number;
}

const POSTER_PATH = /^\/announcement-images\/[a-f0-9]{64}\.(png|jpg|gif|webp)$/;
const checkAnnouncement = <T extends Announcement>(a: T): T => ({
  ...a,
  image: typeof a.image === 'string' && POSTER_PATH.test(a.image) ? `${IR_API}${a.image}` : null,
  eventId: Number.isInteger(a.eventId) ? a.eventId : null,
  link: typeof a.link === 'string' && /^https?:\/\//i.test(a.link) ? a.link : null,
  buttonText: typeof a.buttonText === 'string' ? a.buttonText : null,
});

let announcements: Promise<{ admin: boolean; popups: boolean; list: Announcement[] }> | undefined;

/** The announcements running now that are for you, newest first, whether the important ones pop up for you, and whether you're an admin. Asked once per page. */
export function fetchAnnouncements() {
  return (announcements ??= (async () => {
    const j = IR_API ? await irGet<{ admin: unknown; popups?: unknown; announcements: Announcement[] }>('/v1/announcements', 'no-cache') : undefined;
    if (!j || j === 'auth' || !Array.isArray(j.announcements)) return { admin: false, popups: false, list: [] };
    return { admin: j.admin === true, popups: j.popups !== false, list: j.announcements.map(checkAnnouncement) };
  })());
}

export interface AdminAnnouncement extends Announcement {
  author: string;
  audience: 'everyone' | 'only' | 'except' | 'coalition';
  allCampuses: boolean;
  logins: string[];
  coalition: string | null;
}

export interface AdminPanel {
  campusId: number | null;
  /** null = the server is still loading them. */
  coalitions: { name: string; color: string; piscine?: true; members: number }[] | null;
  /** The last ones, upcoming and finished ones too. */
  announcements: AdminAnnouncement[];
}

export async function fetchAdminPanel(): Promise<AdminPanel | undefined> {
  const j = await irGet<AdminPanel>('/v1/admin', 'no-store');
  return j && j !== 'auth' ? { ...j, announcements: j.announcements.map(checkAnnouncement) } : undefined;
}

async function adminWrite(path: string, init: Parameters<typeof authFetch>[1]): Promise<{ data: Record<string, unknown> } | { error: string }> {
  try {
    const r = await authFetch(path, init);
    if (r === 'login') return { error: 'Log in with 42 first.' };
    return r.res.ok ? { data: r.j } : failed(r.res, r.j);
  } catch {
    return { error: "Couldn't reach the server. Try again." };
  }
}

/** Uploads a poster; `image` is what publishAnnouncement takes. */
export async function uploadPoster(file: File): Promise<{ image: string } | { error: string }> {
  const r = await adminWrite('/v1/admin/images', { method: 'POST', headers: { 'Content-Type': file.type || 'application/octet-stream' }, body: file });
  if ('error' in r) return r;
  return typeof r.data.image === 'string' ? { image: r.data.image } : { error: 'Unexpected answer from the server.' };
}

export type NewAnnouncement = Omit<AdminAnnouncement, 'id' | 'author'>;

export const publishAnnouncement = (a: NewAnnouncement) =>
  adminWrite('/v1/admin/announcements', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(a) });

export const deleteAnnouncement = (id: number) => adminWrite(`/v1/admin/announcements/${id}`, { method: 'DELETE' });
