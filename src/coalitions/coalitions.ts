// The Coalitions page: the running tournament at your campus, in place of intra's own pages for it (/blocs/…).
// Overview (the race and its chart), one coalition (its members, its master's message), Activity (every point)
// and You. Each has its address, one of intra's where it has one, so links and the back button work.
// Data from our server (/v1/coalitions); only the master's message and the tournament's dates come from
// intra's pages, which 42's API doesn't give. Another campus's coalitions, or the piscine's: intra's page stays.
// Who prefers intra's pages keeps them, with a button back to ours (a setting, saved on the server).
import css from './coalitions.css?inline';
import { LOGO } from '../core/logo';
import { setHTML } from '../core/html';
import { connect } from '../core/auth';
import { myLogin, rememberedLogin } from '../core/me';
import { fetchIrUser, fetchTournament, saveIntraCoalitions, type Point, type Tournament, type TournamentPerson } from '../profile/data';
import { chart, type Mode } from './chart';
import { messageOf } from './message';
import { average, beside, byKind, model, own, type Coalition, type Entry, type Model, type Person, type Series } from './model';

const HOST_ID = 'ir-coalitions';
const PROFILE = 'https://profile.intra.42.fr';
const INTRA = '#intra'; // on one of these pages: show intra's own

/** `coalition`: an id or a slug; your own if not given. In Activity: only its points. */
type View = { name: 'overview' | 'coalition' | 'activity' | 'you'; coalition?: string };
/** The bloc and view of one of these pages' address, if it is one. */
function pageOf(href: string): { bloc: number; view: View } | undefined {
  const url = URL.parse(href);
  const m = url?.origin === PROFILE ? /^\/blocs\/(\d+)\/(?:scores|coalitions(?:\/([\w-]{1,80})(\/scores)?)?)\/?$/.exec(url.pathname) : undefined;
  if (!url || !m) return undefined;
  const name = m[2] ? (m[3] ? 'activity' : 'coalition') : url.hash === '#activity' ? 'activity' : url.hash === '#you' ? 'you' : 'overview';
  return { bloc: Number(m[1]), view: { name, coalition: m[2] } };
}
function hrefOf({ name, coalition }: View): string {
  const c = find(data, coalition) ?? (name === 'coalition' ? (home(data) ?? data?.coalitions[0]) : undefined);
  if (c) return `/blocs/${bloc}/coalitions/${c.slug}${name === 'activity' ? '/scores' : ''}`;
  return `/blocs/${bloc}/scores${name === 'activity' || name === 'you' ? `#${name}` : ''}`;
}

const KINDS: Record<Point['kind'], [name: string, did: string]> = {
  project: ['Projects', 'Validated a project'],
  exam: ['Exams', 'Validated an exam'],
  evaluation: ['Evaluations', 'Evaluated someone'],
  dollars: ['Altarian dollars', 'Earned Altarian dollars'],
  logtime: ['Logtime', 'Long week on campus'],
  patronage: ['Patronage', 'Helped new students'],
  service: ['Community service', 'Closed for community service'],
  other: ['Events and staff', 'Given by staff'],
};
const PLACES = ['1st', '2nd', '3rd'];
const placeOf = (n: number) => PLACES[n - 1] ?? `${n}th`;
const PAGE = 20; // rows of Activity at first, at most (as many as fit beside its cards), and with each "Show more"
const FEW = 10; // at first where the cards aren't beside them
const EVENTS = 4; // shown at first, the biggest
const OWN = 15; // of your entries shown at first
const TOP = 27; // members shown at first: the best three on their own, then full rows of photos
const ACTIVE = 50; // the campus's most active students, by points: their average is in your chart

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (n: number) => n.toLocaleString('en-US');
const signed = (n: number) => `${n < 0 ? '−' : '+'}${fmt(Math.abs(n))}`;
const bg = (url: string | null) => (url ? ` style="background-image:url(&quot;${esc(url)}&quot;)"` : '');
const didOf = (e: Entry) => {
  const hours = e.kind === 'logtime' && e.reason.match(/\d+/)?.[0];
  return hours ? `Logged more than ${hours} hours in a week` : e.kind === 'other' && e.reason ? e.reason : KINDS[e.kind][1];
};

let host: HTMLElement | undefined;
let bloc = 0;
let loaded = ''; // the address intra's page under ours came from
let covered: HTMLElement[] = []; // what we hide of it
let shown: View = { name: 'overview' };
let last: Tournament | undefined;
let data: Model | undefined;
let redraw: (() => void) | undefined; // the chart, when the page's width changes

let original = false; // intra's own page is showing, not ours
let prefer = false; // the setting: always intra's own
const PREFER_KEY = 'intra-reimagined:intra-coalitions'; // here too, so the right page shows at once

function remember(on: boolean) {
  prefer = on;
  try {
    if (on) localStorage.setItem(PREFER_KEY, '1');
    else localStorage.removeItem(PREFER_KEY);
  } catch {
    /* the server has it */
  }
}

/** Saves which pages you want; returns an error message on failure. */
export async function setIntraCoalitions(on: boolean): Promise<{ error?: string }> {
  const r = await saveIntraCoalitions(on);
  if (!r.error) remember(on);
  return r;
}

const me = () => myLogin() ?? rememberedLogin();

/** On one of intra's coalition pages: ours instead. */
export function initCoalitions() {
  const page = pageOf(location.href);
  const menu = document.querySelector('.page-content .main-top-menu');
  const row = menu?.parentElement;
  if (!page || !row) return;
  bloc = page.bloc;
  shown = page.view;
  loaded = location.pathname;
  covered = [...row.children].filter((el): el is HTMLElement => el instanceof HTMLElement && el !== menu && !el.matches('footer'));
  host = document.createElement('div');
  host.id = HOST_ID;
  const root = host.attachShadow({ mode: 'open' });
  setHTML(root, `<style>${css}</style><div class="bar"><span class="left"></span><nav class="seg views" aria-label="Coalitions"></nav></div><div class="body"></div>
    <div class="foot" hidden>Don’t like this page? <button type="button">Show intra’s page</button>, or <a href="https://github.com/0xmthan/intra_reimagined" target="_blank" rel="noopener">open a PR</a> if you think you can do better :)<span class="error"></span></div>
    <div class="back" hidden><span class="error"></span><button type="button">${LOGO}Show the new page</button></div>`);
  menu!.after(host);
  try {
    prefer = localStorage.getItem(PREFER_KEY) === '1';
  } catch {
    /* asked below */
  }
  let chosen = false;
  const choose = async (button: HTMLButtonElement, on: boolean) => {
    const error = button.parentElement!.querySelector('.error')!;
    chosen = button.disabled = true;
    error.textContent = '';
    const r = prefer === on ? {} : await setIntraCoalitions(on);
    button.disabled = false;
    if (r.error) return void (error.textContent = r.error);
    if (location.hash === INTRA) history.replaceState(null, '', location.pathname);
    sync();
    window.scrollTo(0, 0);
  };
  for (const [where, on] of [['.foot', true], ['.back', false]] as const) {
    const button = root.querySelector<HTMLButtonElement>(`${where} button`)!;
    button.onclick = () => void choose(button, on);
  }
  // Changed on another device: the server's word counts.
  const login = me();
  if (login)
    void fetchIrUser(login).then((u) => {
      if (chosen || !host || u?.intraCoalitions === undefined || u.intraCoalitions === prefer) return;
      remember(u.intraCoalitions);
      sync();
    });
  // A photo that won't load: the initial under it shows.
  root.addEventListener('error', (e) => e.target instanceof HTMLImageElement && e.target.closest('.av') && e.target.remove(), true);
  let width = 0;
  new ResizeObserver(([e]) => {
    if (e.contentRect.width === width) return;
    width = e.contentRect.width;
    redraw?.();
  }).observe(root.querySelector('.body')!);
  document.addEventListener('click', (e) => {
    if (!host || original || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return; // a new tab: let it be
    const a = e.composedPath().find((n): n is HTMLAnchorElement => n instanceof HTMLAnchorElement);
    const to = a && !a.href.endsWith(INTRA) ? pageOf(a.href) : undefined;
    if (!to || to.bloc !== bloc) return;
    e.preventDefault();
    go(to.view);
  });
  window.addEventListener('popstate', sync);
  sync();
  void load(Date.now());
}

/** Shows what the address says. */
function sync() {
  const page = pageOf(location.href);
  if (!page) return;
  original = prefer || location.hash === INTRA;
  if (original && location.pathname !== loaded) return location.reload(); // what's under ours is another page
  cover(!original);
  if (original) return;
  shown = page.view;
  show();
}

/** Ours over intra's page, or intra's as it was. */
function cover(on: boolean) {
  const root = host?.shadowRoot;
  for (const el of root?.querySelectorAll<HTMLElement>('.bar, .body') ?? []) el.hidden = !on;
  for (const [sel, when] of [['.foot', on], ['.back', !on]] as const) {
    const el = root?.querySelector<HTMLElement>(sel);
    if (el) el.hidden = !when || !data; // only where we have a page of our own
  }
  for (const el of covered) el.style.setProperty('display', on ? 'none' : '', on ? 'important' : '');
  // Ours fills the screen, so intra's legal links sit at the bottom of it on a short page.
  const row = host?.parentElement;
  if (!host || !row) return;
  const top = row.getBoundingClientRect().top + window.scrollY;
  Object.assign(row.style, on ? { display: 'flex', flexDirection: 'column', minHeight: `calc(100vh - ${top}px)` } : { display: '', flexDirection: '', minHeight: '' });
  host.style.flex = on ? '1 0 auto' : '';
}

function leave() {
  window.removeEventListener('popstate', sync);
  cover(false);
  host?.remove();
  host = redraw = undefined;
}

const WAIT_MS = 6 * 60_000; // how long we keep asking while the server's first load runs

async function load(since: number) {
  const r = await fetchTournament();
  if (!host) return;
  if (r.state === 'none' || (r.state === 'ok' && r.tournament.blocId !== bloc)) return leave();
  if (r.state === 'ok') {
    last = r.tournament;
    data = model(last);
    cover(!original);
    return original ? undefined : show();
  }
  if (r.state === 'auth') return message('Sign in to see the coalitions.', true);
  if (r.state === 'error' || Date.now() - since > WAIT_MS) return message('Couldn’t load the coalitions. Try again later.');
  message('Gathering the tournament’s points… the first time takes a few minutes.');
  setTimeout(() => void load(since), Math.min(30_000, 5_000 + (Date.now() - since) / 4));
}

const body = () => host!.shadowRoot!.querySelector<HTMLElement>('.body')!;
const $ = <T extends HTMLElement>(sel: string) => body().querySelector<T>(sel)!;

function message(text: string, signIn = false) {
  redraw = undefined;
  setHTML(body(), `<div class="msg"><div>${esc(text)}<br><br>${signIn ? '<button class="go in">Sign in</button> ' : ''}<a class="go" href="${INTRA}">Show intra’s page</a></div></div>`);
  body().querySelector<HTMLElement>('.in')?.addEventListener('click', () => void connect());
}

function go(view: View) {
  history.pushState(null, '', hrefOf(view));
  shown = view;
  show();
  window.scrollTo(0, 0);
}

const TABS: [View['name'], string][] = [['overview', 'Overview'], ['coalition', 'Coalition'], ['activity', 'Activity'], ['you', 'You']];

function show() {
  redraw = undefined;
  setHTML(host!.shadowRoot!.querySelector('.views')!, TABS.map(([name, label]) => `<a href="${hrefOf({ name })}"${name === shown.name ? ' aria-current="page"' : ''}>${label}</a>`).join(''));
  if (!data) return setHTML(body(), '<div class="msg">Loading the coalitions…</div>');
  timeLeft(data);
  ({ overview, coalition, activity, you })[shown.name](data);
}

// ---------- pieces ----------

const tint = (c: { color: string } | undefined) => ` style="--c:${c?.color ?? 'transparent'}"`;
const ofIndex = (i: number) => data!.coalitions.find((c) => c.index === i);
const crest = (c: Coalition) => `<span class="crest" style="--brand:${c.brand}">${c.image ? `<img src="${esc(c.image)}" alt="">` : ''}</span>`;
const photo = (p: TournamentPerson | undefined) =>
  `<span class="av"${tint(p && ofIndex(p.coalition))}>${esc((p?.name ?? '?').charAt(0).toUpperCase())}${p?.image ? `<img src="${esc(p.image)}" loading="lazy" alt="">` : ''}</span>`;
function who(p: TournamentPerson | undefined, sub = p?.login ?? '') {
  const text = `<span class="text"><b>${esc(p?.name ?? 'Someone who left')}</b><span>${esc(sub)}</span></span>`;
  return p
    ? `<a class="who" href="${PROFILE}/users/${esc(p.login)}" target="_top" data-tooltip-login="${esc(p.login)}">${photo(p)}${text}</a>`
    : `<span class="who">${photo(p)}${text}</span>`;
}
const mine = (p: TournamentPerson | undefined) => (p && p.login === me() ? ' me' : '');
const value = (n: number) => `<span class="p num${n < 0 ? ' neg' : ''}">${signed(n)}</span>`;
const ranked = (p: Person, rank: number, points: number) => `<div class="item${mine(p)}"><span class="pos num">${rank}</span>${who(p)}<span class="p num">${fmt(points)}</span></div>`;
/** One of a coalition's best three. */
const podium = (p: Person, rank: number, points: number) =>
  `<a class="best r${rank}${mine(p)}"${tint(ofIndex(p.coalition))} href="${PROFILE}/users/${esc(p.login)}" data-tooltip-login="${esc(p.login)}"><span class="av">${esc(p.name.charAt(0).toUpperCase())}${p.photo || p.image ? `<img src="${esc(p.photo ?? p.image ?? '')}" alt="">` : ''}</span><span class="info"><span class="place">${placeOf(rank)}</span><b>${esc(p.name)}</b><span class="muted">${esc(p.login)}</span><span class="pts num">${fmt(points)}</span></span></a>`;
/** Any other member: their photo, with the rest on it. */
const face = (p: Person, rank: number, points: number) =>
  `<a class="face${mine(p)}" href="${PROFILE}/users/${esc(p.login)}" data-tooltip-login="${esc(p.login)}"><span class="av">${esc(p.name.charAt(0).toUpperCase())}${p.photo || p.image ? `<img src="${esc(p.photo ?? p.image ?? '')}" loading="lazy" alt="">` : ''}</span><span class="place num">${rank}</span><span class="info"><b>${esc(p.name)}</b><span class="num">${fmt(points)}</span></span></a>`;
const seg = (name: string, options: [string, string][], on: string) =>
  `<div class="seg" data-seg="${name}">${options.map(([v, label]) => `<button type="button" data-o="${v}" aria-pressed="${v === on}">${label}</button>`).join('')}</div>`;
function onSeg(name: string, pick: (v: string) => void) {
  const el = $(`[data-seg="${name}"]`);
  el.onclick = (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-o]');
    if (!b) return;
    for (const x of el.querySelectorAll('button')) x.setAttribute('aria-pressed', String(x === b));
    pick(b.dataset.o!);
  };
}
const MODES: [string, string][] = [['total', 'Total'], ['week', 'Per week']];
const SPANS: [string, string][] = [['week', '7 days'], ['points', 'Tournament']];
const pickCoalition = (m: Model): [string, string][] => m.coalitions.map((c) => [String(c.id), `<i class="sw"${tint(c)}></i>${esc(c.name)}`]);
const search = '<input type="search" placeholder="Find a login" aria-label="Find a login" spellcheck="false" autocomplete="off">';
function onSearch(run: () => void) {
  const input = $<HTMLInputElement>('input[type=search]');
  input.oninput = run;
  input.onkeydown = (e) => {
    if (e.key !== 'Escape' || !input.value) return;
    e.stopPropagation();
    input.value = '';
    run();
  };
  return () => input.value.trim().toLowerCase();
}
const matches = (p: TournamentPerson | undefined, q: string) => !q || (!!p && (p.login.includes(q) || p.name.toLowerCase().includes(q)));
/** Points by reason; with `picked`, each is a button that picks it. */
function bars(entries: Entry[], picked?: string) {
  const kinds = byKind(entries);
  const max = Math.max(1, ...kinds.map(([, n]) => n));
  const [tag, end] = picked === undefined ? [() => '<div>', '</div>'] : [(k: string) => `<button type="button" data-kind="${k}" aria-pressed="${k === picked}">`, '</button>'];
  return `<div class="bars${picked ? ' picked' : ''}">${kinds
    .map(([k, n]) => `${tag(k)}<div class="l"><span>${KINDS[k][0]}</span><b class="num${n < 0 ? ' neg' : ''}">${n < 0 ? signed(n) : fmt(n)}</b></div><div class="t"><i style="width:${Math.max(0, (n / max) * 100)}%"></i></div>${end}`)
    .join('')}</div>`;
}
const dayName = (m: Model, day: number) => ['Today', 'Yesterday'][m.days - 1 - day] ?? m.date(day);
const time = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

// ---------- what only intra's pages say ----------

const pages = new Map<string, Promise<Document | undefined>>();
/** One of intra's coalition pages, asked for once. */
function intraPage(path: string): Promise<Document | undefined> {
  if (path === loaded) return Promise.resolve(document); // the one under ours
  let p = pages.get(path);
  if (!p) {
    p = fetch(path, { credentials: 'include' })
      .then(async (r) => (r.ok ? new DOMParser().parseFromString(await r.text(), 'text/html') : undefined))
      .catch(() => undefined);
    pages.set(path, p);
  }
  return p;
}

/** "From 01.12.2026 To 28.02.2027", above a coalition's scores. */
async function endDate(bloc: number, c: Coalition): Promise<Date | undefined> {
  const doc = await intraPage(`/blocs/${bloc}/coalitions/${c.slug}/scores`);
  const [, to] = [...(doc?.querySelectorAll('h4.title-surline b') ?? [])].map((b) => b.textContent?.match(/^\s*(\d\d)\.(\d\d)\.(\d{4})\s*$/));
  return to ? new Date(Number(to[3]), Number(to[2]) - 1, Number(to[1]), 23, 59, 59) : undefined;
}

/** How long the tournament still runs, next to the tabs. */
function timeLeft(m: Model) {
  const el = host!.shadowRoot!.querySelector<HTMLElement>('.left')!;
  el.textContent ||= `Since ${m.date(0)}`;
  void endDate(last!.blocId, m.coalitions[0]).then((end) => {
    if (!end) return;
    const left = Math.ceil((end.getTime() - Date.now()) / 86_400_000);
    el.textContent = left > 1 ? `${left} days left` : left === 1 ? 'Last day' : 'Tournament over';
    el.title = `Until ${end.toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' })}`;
  });
}

// ---------- views ----------

function drawChart(all: () => Series[], m: Model) {
  let mode: Mode = 'total';
  redraw = () => chart($('.chart'), all(), mode, m.days, m.date);
  redraw();
  onSeg('mode', (v) => {
    mode = v as Mode;
    redraw?.();
  });
}

/** A coalition's card, its banner made small: all of it opens the coalition, the two students their profiles. */
function card(c: Coalition, gap: string) {
  const top = c.people[0]?.points > 0 ? c.people[0].login : '';
  return `<article class="coal${c === home(data) ? ' mine' : ''}" style="--brand:${c.brand}">${banner(
    c,
    `<h2><a class="open" href="${hrefOf({ name: 'coalition', coalition: String(c.id) })}">${esc(c.name)}</a></h2>
     ${gap ? `<span class="sub num">${gap}</span>` : ''}
     ${top ? `<span class="sub">Top scorer <a class="scorer" href="${PROFILE}/users/${esc(top)}" data-tooltip-login="${esc(top)}">${esc(top)}</a></span>` : ''}
     <span class="score"><b class="pts num">${fmt(c.score)}</b><span class="sub num">${signed(c.week)} in 7 days</span></span>`,
  )}</article>`;
}

function overview(m: Model) {
  const [lead, second] = m.coalitions;
  const gap = (c: Coalition) => (c === lead ? (second ? `${fmt(c.score - second.score)} ahead` : '') : `${fmt(lead.score - c.score)} behind`);
  setHTML(
    body(),
    `<div class="page">
       <div class="race">${m.coalitions.map((c) => card(c, gap(c))).join('')}</div>
       <div class="cols">
         <section class="card" aria-label="Score"><div class="head">${seg('mode', MODES, 'total')}</div><div class="chart"></div>
           <div class="key">${m.coalitions.map((c) => `<button type="button" data-k="${c.id}" aria-pressed="true"${tint(c)}><i class="sw"></i>${esc(c.name)}</button>`).join('')}</div></section>
         <section class="card" aria-label="Top students"><div class="head">${seg('span', SPANS, 'points')}</div><div class="list top"></div></section>
       </div>
     </div>`,
  );
  const hidden = new Set<string>();
  drawChart(() => m.coalitions.filter((c) => !hidden.has(String(c.id))), m);
  const best = (k: 'week' | 'points') => {
    const list = [...m.people].filter((p) => p[k] > 0).sort((a, b) => b[k] - a[k]).slice(0, 6);
    setHTML($('.top'), list.map((p, i) => (i ? ranked(p, i + 1, p[k]) : podium(p, 1, p[k]))).join('') || '<p class="note">No points yet.</p>');
  };
  best('points');
  onSeg('span', (v) => best(v as 'week' | 'points'));
  $('.key').onclick = (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-k]');
    const k = b?.dataset.k;
    if (!b || !k || (!hidden.has(k) && hidden.size === m.coalitions.length - 1)) return; // one always stays
    if (!hidden.delete(k)) hidden.add(k);
    b.setAttribute('aria-pressed', String(!hidden.has(k)));
    redraw?.();
  };
}

const find = (m: Model | undefined, key: string | undefined) => (key ? m?.coalitions.find((c) => String(c.id) === key || c.slug === key) : undefined);
/** Your coalition, if you have points in it. */
function home(m: Model | undefined): Coalition | undefined {
  const mine = m?.people.find((p) => p.login === me())?.coalition;
  return m?.coalitions.find((c) => c.index === mine);
}

/** A coalition's banner around `title`: its picture and crest, and its master (or you) cut in at an angle. */
function banner(c: Coalition, title: string, you?: Person) {
  const p = you ?? c.master;
  const pic = p?.photo ?? p?.image;
  return `<div class="hero${p ? ' led' : ''}${you ? ' yours' : ''}" style="--brand:${c.brand}${c.cover ? `;background-image:url(&quot;${esc(c.cover)}&quot;)` : ''}">
    <div class="flag">${crest(c)}</div>
    <div class="title"><span class="place">${you ? `#${you.rank} in ${esc(c.name)}` : `${placeOf(c.place)} place`}</span>${title}</div>
    ${p ? `<i class="slash"></i><i class="slash thin"></i><a class="leader" href="${PROFILE}/users/${esc(p.login)}" data-tooltip-login="${esc(p.login)}"><span class="av">${esc(p.name.charAt(0).toUpperCase())}${pic ? `<img src="${esc(pic)}" alt="">` : ''}</span>${you ? '' : `<span class="name"><span>Master</span><b>${esc(p.name)}</b></span>`}</a>` : ''}
  </div>`;
}

const stat = (name: string, v: string) => `<div><span>${name}</span><b class="num">${v}</b></div>`;

function coalition(m: Model) {
  const you = m.people.find((p) => p.login === me());
  const c = find(m, shown.coalition) ?? home(m) ?? m.coalitions[0];
  const quiet = c.members - c.people.filter((p) => p.points > 0).length;
  setHTML(
    body(),
    `<div class="page">
       ${seg('coalition', pickCoalition(m), String(c.id))}
       ${banner(c, `<h1>${esc(c.name)}</h1><div class="stats">${stat('Score', fmt(c.score))}${stat('Last 7 days', signed(c.week))}${you?.coalition === c.index ? stat('Your rank', `#${you.rank}`) : ''}${stat('Members', fmt(c.members))}</div>`)}
       <div class="card word" hidden><div class="says"></div><a class="go write" href="${PROFILE}/blocs/${last!.blocId}/coalitions/${c.slug}${INTRA}" hidden>New message</a></div>
       <div class="cols">
         <section class="card" aria-label="Members"><div class="head"><div class="tools">${seg('span', SPANS, 'points')}${search}</div></div><div class="members"></div><button type="button" class="go more" hidden>Show more</button>${quiet > 0 ? `<p class="note">${fmt(quiet)} members without points aren’t listed.</p>` : ''}</section>
         <div class="stack"><section class="card" aria-label="Where the points come from"${tint(c)}>${bars(c.entries)}</section>
         <section class="card recent" aria-label="Recent points"><h3>Recent points</h3><div class="list"></div><button type="button" class="go more all">See all</button></section></div>
       </div>
     </div>`,
  );
  let span: 'week' | 'points' = 'points';
  // As many recent points as fit beside the members; five where they're under them (narrow screens).
  const fill = () => {
    const list = $('.recent .list');
    const show = (n: number) =>
      setHTML(list, c.entries.slice(0, n).map((e) => `<div class="item${mine(e.who)}">${who(e.who, didOf(e))}${value(e.value)}</div>`).join(''));
    show(5);
    const cols = $('.cols');
    const [members, side] = [...cols.children] as HTMLElement[];
    const row = list.querySelector<HTMLElement>('.item')?.offsetHeight;
    if (!row || members.offsetTop !== side.offsetTop) return;
    cols.style.alignItems = 'start'; // their own heights
    const room = members.offsetHeight - side.offsetHeight;
    cols.style.alignItems = '';
    if (room >= row) show(5 + Math.floor(room / row));
  };
  redraw = fill;
  let all = false;
  const draw = () => {
    const q = needle();
    const list = c.people
      .filter((p) => p[span] > 0)
      .sort((a, b) => b[span] - a[span])
      .map((p, i) => ({ p, rank: span === 'points' ? p.rank : i + 1 }))
      .filter(({ p }) => matches(p, q));
    const rows = list.slice(0, all ? undefined : TOP);
    const best = q ? [] : rows.splice(0, 3); // while searching: everyone found, the same
    setHTML(
      $('.members'),
      (best.length ? `<div class="bests">${best.map(({ p, rank }) => podium(p, rank, p[span])).join('')}</div>` : '') +
        (rows.length ? `<div class="rest">${rows.map(({ p, rank }) => face(p, rank, p[span])).join('')}</div>` : '') || '<p class="note">Nobody found.</p>',
    );
    const more = $('.members + .more');
    more.hidden = all || list.length <= TOP;
    more.textContent = `Show all ${fmt(list.length)}`;
    if (!q) fill(); // not while searching: the list gets short
  };
  const needle = onSearch(draw);
  draw();
  onSeg('span', (v) => {
    span = v as typeof span;
    draw();
  });
  $('.members + .more').onclick = () => {
    all = true;
    draw();
  };
  onSeg('coalition', (v) => go({ name: 'coalition', coalition: v }));
  $('.all').onclick = () => go({ name: 'activity', coalition: String(c.id) });
  // The master's message, if there is one (the master can write the first).
  const word = $('.word');
  void intraPage(`/blocs/${last!.blocId}/coalitions/${c.slug}`).then((doc) => {
    const text = doc?.querySelector('#coalition-message .content .gray');
    const says = word.querySelector('.says')!;
    if (text) says.replaceChildren(messageOf(text, PROFILE));
    const said = !!says.textContent?.trim() || !!says.querySelector('img');
    if (!said) setHTML(says, '<span class="muted">No message yet.</span>');
    const yours = !!doc?.querySelector('#create-coalitions-message-modal'); // only its master has it
    word.querySelector<HTMLElement>('.write')!.hidden = !yours;
    word.hidden = !said && !yours;
  });
}

const sum = (list: Entry[]) => list.reduce((a, e) => a + e.value, 0);

/** Entries in a row of the same person on the same day, as one. */
function grouped(list: Entry[]): Entry[][] {
  const out: Entry[][] = [];
  for (const e of list) {
    const g = out.at(-1);
    if (g && e.who && g[0].who === e.who && g[0].day === e.day) g.push(e);
    else out.push([e]);
  }
  return out;
}

/** What they were for: "Validated a project, Evaluated someone ×3". */
function didAll(g: Entry[]) {
  const times = new Map<string, number>();
  for (const e of g) times.set(didOf(e), (times.get(didOf(e)) ?? 0) + 1);
  return [...times].map(([did, n]) => esc(did) + (n > 1 ? ` ×${n}` : '')).join(', ');
}

/** What a coalition got on one day, and who got the most of it. */
function dayCard(c: Coalition, day: number, first: boolean) {
  const list = c.entries.filter((e) => e.day === day);
  const by = new Map<Person, number>();
  for (const e of list) if (e.who) by.set(e.who, (by.get(e.who) ?? 0) + e.value);
  const top = [...by].sort((a, b) => b[1] - a[1])[0];
  return `<div class="today" style="--brand:${c.brand}">${crest(c)}<div><span>${esc(c.name)}${first ? '<em>Best today</em>' : ''}</span><b class="num">${signed(sum(list))}</b>
    <span class="by">${top && top[1] > 0 ? `${esc(top[0].login)} got ${fmt(top[1])}` : 'Nothing yet'}</span></div></div>`;
}

const short = (n: number) => (Math.abs(n) < 1000 ? fmt(n) : `${(n / 1000).toFixed(1)}k`);

/**
 * Every day of the tournament by week, in the color of who got the most that day, stronger with more points;
 * those to come are empty, up to the last (`total` days in all).
 * Under it the busiest ones and why, or the picked day. Each is a button that picks its day.
 */
function calendar(m: Model, list: Entry[], picked: number | undefined, total: number) {
  const days = Array.from({ length: m.days }, (_, day) => ({ day, points: 0, by: m.coalitions.map((c) => ({ c, n: 0 })), why: new Map<string, number>() }));
  for (const e of list) {
    const d = days[e.day];
    d.points += e.value;
    const c = d.by.find((x) => x.c.index === e.coalition);
    if (c) c.n += e.value;
    d.why.set(didOf(e), (d.why.get(didOf(e)) ?? 0) + e.value);
  }
  const winner = (d: (typeof days)[number]) => d.by.reduce((a, x) => (x.n > a.n ? x : a));
  const max = Math.max(1, ...days.map((d) => d.points));
  const order = days.filter((d) => d.points > 0).sort((a, b) => b.points - a.points);
  const blank = (m.on(0).getDay() + 6) % 7; // weeks start on Monday
  const label = (day: number) => (day === m.days - 1 ? 'Today' : day === 0 || m.on(day).getDate() === 1 ? m.date(day) : String(m.on(day).getDate()));
  const ahead = (day: number) => `<span class="ahead" title="${m.date(day)}${day === total - 1 ? ': the last day' : ''}">${day === total - 1 ? 'End' : label(day)}</span>`;
  const cell = (d: (typeof days)[number]) => {
    const w = winner(d);
    const won = w.n > 0 ? `, most for ${esc(w.c.name)}` : '';
    return `<button type="button"${d.day === m.days - 1 ? ' class="now"' : ''} data-day="${d.day}" aria-pressed="${d.day === picked}" title="${m.date(d.day)}: ${signed(d.points)} points${won}" style="--c:${w.n > 0 ? w.c.color : 'transparent'};--a:${Math.round(10 + 55 * Math.sqrt(Math.max(0, d.points) / max))}%"><span>${label(d.day)}</span><b class="num">${d.points ? short(d.points) : ''}</b></button>`;
  };
  const row = (d: (typeof days)[number]) => {
    const why = [...d.why].sort((a, b) => b[1] - a[1])[0];
    const rank = order.indexOf(d) + 1;
    const parts = d.by.filter((x) => x.n > 0);
    return `<button type="button" class="big" data-day="${d.day}" aria-pressed="${d.day === picked}"><span class="l"><span><i class="num">${rank ? `#${rank}` : ''}</i>${m.on(d.day).toLocaleDateString('en', { weekday: 'long' })}, ${m.date(d.day)}</span><b class="num">${signed(d.points)}</b></span>
      ${parts.length ? `<span class="split">${parts.map((x) => `<i style="--c:${x.c.color};flex-grow:${x.n}" title="${esc(x.c.name)}: ${signed(x.n)}"></i>`).join('')}</span>` : ''}
      <span class="why">${why && why[1] > 0 ? `<span>${esc(why[0])}</span><span class="num">${signed(why[1])}</span>` : 'No points that day'}</span></button>`;
  };
  return `<div class="cal">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<span>${d}</span>`).join('')}${'<i></i>'.repeat(blank)}${days.map(cell).join('')}${Array.from({ length: Math.max(0, total - m.days) }, (_, i) => ahead(m.days + i)).join('')}</div>
    <p class="note">A day has the color of who got the most.</p>
    <div class="bigs">${(picked === undefined ? order.slice(0, 3) : [days[picked]]).map(row).join('')}</div>`;
}

/** What staff gave points for, by name: how much, to how many, and each coalition's part. Each a button that picks it. */
function eventRows(m: Model, names: string[], list: Entry[], picked: string) {
  return names
    .map((name, i) => ({ name, i, got: list.filter((e) => isEvent(e, name)) }))
    .filter(({ name, got }) => name === picked || sum(got) > 0)
    .map(({ name, i, got }) => {
      const parts = m.coalitions.map((c) => ({ c, n: sum(got.filter((e) => e.coalition === c.index)) }));
      const people = new Set(got.map((e) => e.who ?? e)).size; // who left has no name: each entry its own
      const days = [...new Set(got.map((e) => e.day))].sort((a, b) => a - b).map(m.date);
      return `<button type="button" class="big event" data-event="${i}" aria-pressed="${name === picked}"><span class="l"><span>${esc(name)}</span><b class="num">${signed(sum(got))}</b></span>
        <span class="split">${parts.filter((x) => x.n > 0).map((x) => `<i style="--c:${x.c.color};flex-grow:${x.n}"></i>`).join('')}</span>
        <span class="parts num">${parts.map((x) => `<span title="${esc(x.c.name)}"><i class="sw"${tint(x.c)}></i>${fmt(x.n)}</span>`).join('')}</span>
        <span class="why"><span>${fmt(people)} ${people === 1 ? 'person' : 'people'}${days.length ? `, ${days.length > 2 ? `${days[0]} to ${days.at(-1)}` : days.join(' and ')}` : ''}</span></span></button>`;
    });
}
const isEvent = (e: Entry, name: string) => e.kind === 'other' && e.reason === name;

function activity(m: Model) {
  let only = find(m, shown.coalition);
  let day: number | undefined;
  let kind = '';
  let event = ''; // one of `events`; or a kind, not both
  let allEvents = false;
  let max: number | undefined; // rows shown; as many as fit until "Show more"
  const got = new Map<string, number>();
  for (const e of m.entries) if (e.kind === 'other' && e.reason) got.set(e.reason, (got.get(e.reason) ?? 0) + e.value);
  const events = [...got].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  const fits = (e: Entry) => (!kind || e.kind === kind) && (!event || isEvent(e, event));
  setHTML(
    body(),
    `<div class="page">
       <div class="days"></div>
       <div class="cols wide">
         <section class="card" aria-label="Points"><div class="head">${seg('coalition', [['', 'All'], ...pickCoalition(m)], only ? String(only.id) : '')}<div class="tools">${search}</div></div>
           <p class="note found num"></p><div class="list feed"></div><button type="button" class="go more" hidden>Show more</button></section>
         <div class="side"><div class="side"><section class="card gains"><h3></h3><div class="top"></div></section>
           <section class="card events"><h3>Events</h3><div class="bigs"></div><button type="button" class="go more" hidden></button></section></div>
           <section class="card"><h3>Busiest days</h3><div class="cal-in"></div></section>
           <section class="card reasons"><h3>Reasons</h3><div class="kinds"></div></section></div>
       </div>
     </div>`,
  );
  let shownRows = 0;
  const rows = () => {
    const q = needle();
    const list = m.entries.filter((e) => (!only || e.coalition === only.index) && (day === undefined || e.day === day) && fits(e) && matches(e.who, q));
    const groups = grouped(list);
    let at = -1;
    const row = (g: Entry[]) => {
      const [e] = g;
      const c = ofIndex(e.coalition);
      return `${e.day === at ? '' : `<div class="day">${dayName(m, (at = e.day))}</div>`}<div class="item${mine(e.who)}"${tint(c)}>${who(e.who, c?.name)}<span class="did">${didAll(g)}</span><span class="note num">${time(e.at)}</span>${value(sum(g))}</div>`;
    };
    const feed = $('.feed');
    const show = (n: number) => {
      at = -1;
      setHTML(feed, groups.slice(0, n).map(row).join('') || '<p class="note">No points match these filters.</p>');
      $('.feed + .more').hidden = groups.length <= n;
      return n;
    };
    shownRows = show(max ?? PAGE);
    if (max === undefined) {
      const beside = $('.wide > .card').offsetTop === $('.wide > .side').offsetTop;
      const end = $('.reasons').getBoundingClientRect().bottom - 70; // the button and the card's edge
      const fit = beside ? [...feed.querySelectorAll('.item')].filter((el) => el.getBoundingClientRect().bottom <= end).length : 0;
      shownRows = show(Math.max(FEW, fit));
    }
    setHTML(
      $('.found'),
      `${fmt(list.length)} ${list.length === 1 ? 'entry' : 'entries'}, ${signed(sum(list))} points${day === undefined ? '' : ` <button type="button" data-off="day">${dayName(m, day)} ×</button>`}${kind ? ` <button type="button" data-off="kind">${KINDS[kind as Point['kind']][0]} ×</button>` : ''}${event ? ` <button type="button" data-off="event">${esc(event)} ×</button>` : ''}`,
    );
  };
  const ofCoalition = () => m.entries.filter((e) => !only || e.coalition === only.index);
  let total = m.days; // until intra says when it ends
  const cal = $('.cal-in');
  const drawCalendar = () => setHTML(cal, calendar(m, ofCoalition().filter(fits), day, total));
  const draw = () => {
    max = undefined;
    const on = day ?? m.days - 1;
    const best = Math.max(...m.coalitions.map((c) => c.days[on]));
    setHTML($('.days'), m.coalitions.map((c) => dayCard(c, on, best > 0 && c.days[on] === best)).join('').replaceAll('Best today', on === m.days - 1 ? 'Best today' : `Best on ${m.date(on)}`));
    const list = ofCoalition();
    const gains = new Map<Person, number>();
    const since = Date.now() - 7 * 86_400_000;
    for (const e of list) if (e.who && (!event || isEvent(e, event)) && (day === undefined ? event || e.at > since : e.day === day)) gains.set(e.who, (gains.get(e.who) ?? 0) + e.value);
    const top = [...gains].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 5);
    $('.gains h3').textContent = event ? 'Most from this event' : day === undefined ? 'Most in 7 days' : `Most ${day === m.days - 1 ? 'today' : `on ${m.date(day)}`}`;
    setHTML($('.top'), top.map(([p, n], i) => (i ? ranked(p, i + 1, n) : podium(p, 1, n))).join('') || '<p class="note">No points yet.</p>');
    const named = eventRows(m, events, m.entries.filter((e) => day === undefined || e.day === day), event);
    const few = allEvents ? named : named.filter((html, i) => i < EVENTS || html.includes('aria-pressed="true"'));
    setHTML($('.events .bigs'), few.join(''));
    $('.events').hidden = !named.length;
    $('.events .more').hidden = few.length === named.length;
    $('.events .more').textContent = `Show all ${named.length}`;
    drawCalendar();
    setHTML($('.kinds'), bars(list.filter((e) => day === undefined || e.day === day), kind));
    rows();
  };
  const needle = onSearch(() => {
    max = undefined;
    rows();
  });
  draw();
  void endDate(last!.blocId, m.coalitions[0]).then((end) => {
    if (!end || !cal.isConnected) return;
    total = Math.max(m.days, Math.round((end.getTime() - m.on(0).getTime()) / 86_400_000)); // it ends with that day's last second
    drawCalendar();
    if (max === undefined) rows(); // the cards got longer
  });
  redraw = () => max === undefined && rows();
  onSeg('coalition', (v) => {
    only = find(m, v);
    shown = { name: 'activity', coalition: v || undefined };
    history.replaceState(null, '', hrefOf(shown));
    draw();
  });
  $('.events .more').onclick = () => {
    allEvents = true;
    draw();
  };
  // A day, a reason or an event: picked with a click, again to drop it.
  $('.cols').onclick = (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-day], [data-kind], [data-event], [data-off]');
    if (!b) return;
    const { day: d, kind: k, event: v, off } = b.dataset;
    if (d) day = Number(d) === day ? undefined : Number(d);
    if (k) [kind, event] = [k === kind ? '' : k, ''];
    if (v) [kind, event] = ['', events[Number(v)] === event ? '' : events[Number(v)]];
    if (off === 'day') day = undefined;
    if (off === 'kind') kind = '';
    if (off === 'event') event = '';
    draw();
    if (!off) $(d ? `[data-day="${d}"]` : k ? `[data-kind="${k}"]` : `[data-event="${v}"]`)?.focus({ preventScroll: true }); // it was drawn again
  };
  $('.feed + .more').onclick = () => {
    max = shownRows + PAGE;
    rows();
  };
}

function you(m: Model) {
  const p = m.people.find((x) => x.login === me());
  const c = p && ofIndex(p.coalition);
  if (!p || !c)
    return setHTML(body(), `<div class="page"><section class="card none"><h2>No points yet</h2><p class="muted">Your first ones will show here. This is what earned your campus the most this tournament:</p>${bars(m.entries)}</section></div>`);
  const entries = m.entries.filter((e) => e.who === p);
  const next = c.people.filter((x) => x.points > p.points).at(-1);
  const line = own(entries, m.days, c.color);
  const coal = average('Coalition avg', 'var(--ir-faint)', c.people, c.entries, m.days);
  const campus = { ...average('Campus avg', 'var(--ir-text)', m.people, m.entries, m.days), dashed: true };
  const actives = average(`Top ${ACTIVE} avg`, beside(c.brand), [...m.people].sort((a, b) => b.points - a.points).slice(0, ACTIVE), m.entries, m.days);
  const best = line.days.indexOf(Math.max(...line.days));
  const big = entries.reduce((a, e) => (e.value > a.value ? e : a), entries[0]);
  const share = (p.points / Math.max(1, c.score)) * 100;
  const active = line.days.filter((n) => n > 0).length;
  // The three before you and the three after, or more on one side at either end.
  const at = c.people.indexOf(p);
  const from = Math.max(0, Math.min(at - 3, c.people.length - 7));
  const near = (x: Person) => {
    const by = x.points - p.points;
    const sub = x === p ? 'You' : by ? `${fmt(Math.abs(by))} ${by > 0 ? 'ahead' : 'behind'}` : 'Level with you';
    return `<div class="item${mine(x)}"><span class="pos num">${x.rank}</span>${who(x, sub)}<span class="p num">${fmt(x.points)}</span></div>`;
  };
  const tile = (name: string, v: string, note: string) => `<div class="card tile"><span class="muted">${name}</span><b class="num">${v}</b><span class="note">${note}</span></div>`;
  setHTML(
    body(),
    `<div class="page">
       ${banner(c, `<h1>${esc(p.name)}</h1><div class="stats">${stat('Points', fmt(p.points))}${stat('Last 7 days', signed(p.week))}${next ? stat(`To pass #${next.rank}`, `${fmt(next.points - p.points + 1)} more`) : ''}</div>`, p)}
       <div class="tiles">${tile('Best day', signed(line.days[best]), m.date(best))}${tile('Biggest gain', signed(big.value), esc(didOf(big)))}${tile(`Your part of ${esc(c.name)}`, `${share.toFixed(1)}%`, `of its ${fmt(c.score)} points`)}${tile('Days with points', fmt(active), `of ${m.days} so far`)}</div>
       <div class="cols"><section class="card" aria-label="Your points this tournament"><div class="head">${seg('mode', MODES, 'total')}<div class="legend"><span><i class="sw"${tint(line)}></i>You</span><span><i class="sw"${tint(coal)}></i>Average scorer in ${esc(c.name)}</span><span><i class="sw dots"${tint(campus)}></i>On campus</span><span><i class="sw"${tint(actives)}></i>Top ${ACTIVE} on campus</span></div></div><div class="chart"></div></section>
         <section class="card"><h3>Around you</h3><div class="list">${c.people.slice(from, from + 7).map(near).join('')}</div></section></div>
       <div class="cols"><section class="card"><h3>Your points</h3><div class="list all-yours"></div><button type="button" class="go more" hidden>Show all ${fmt(entries.length)}</button></section>
         <section class="card"><h3>Reasons</h3>${bars(entries)}</section></div>
     </div>`,
  );
  const more = $('.all-yours + .more');
  const list = (n?: number) => {
    setHTML($('.all-yours'), entries.slice(0, n).map((e) => `<div class="item"><span class="did">${esc(didOf(e))}</span><span class="note num">${dayName(m, e.day)}, ${time(e.at)}</span>${value(e.value)}</div>`).join(''));
    more.hidden = !n || entries.length <= n;
  };
  list(OWN);
  more.onclick = () => list();
  drawChart(() => [coal, campus, actives, line], m);
}
