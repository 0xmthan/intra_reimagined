// Milestones and the Holy Graph: one window, with buttons at the top to go from one to the other.
// The Holy Graph is drawn in projects/holy-graph.ts. Milestones, which has a sidebar icon, is the campus's
// active students on nested rings, milestone 0 innermost, transcenders outside the last ring, alumni around their label above it (newest nearest). Data from our server (/v1/milestones).
import winCss from '../clusters/clusters.css?inline';
import css from './milestones.css?inline';
import graphCss from '../projects/holy-graph.css?inline';
import anonImage from '../core/anon.webp?inline';
import { setHTML } from '../core/html';
import { connect } from '../core/auth';
import { fetchFriends, fetchMilestones, fetchMilestoneUsers, type MilestoneStudent } from '../profile/data';
import { myLogin, rememberedLogin } from '../core/me';
import { GRAPH_ICON, IR_MARK } from '../profile/header/hero';
import { kickoffs } from './kickoffs';
import { funnel, layout, scatter, DOT } from './milestones-layout';
import { zoomPan } from './milestones-zoom';
import { graphUrl, onGraphPage, otherLogin, showGraph } from '../projects/holy-graph';
import { GRAPH_PAGE } from '../projects/holy-graph-data';
import { MAXIMIZE_BUTTON, setupWindow } from '../ui/window-frame';

const BUTTON_ID = 'ir-milestones-button';
const HOST_ID = 'ir-milestones';
const ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="12" cy="17" r="3"/><circle cx="12" cy="14" r="6"/><circle cx="12" cy="11.5" r="8.5"/></svg>';
const PAGE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';

/** What the window shows; `login`: whose Holy Graph, if it isn't yours. */
type View = { name: 'milestones' } | { name: 'graph'; login?: string };
const MILESTONES: View = { name: 'milestones' };
// In the address while the window is open: a refresh or a shared link reopens it.
const hashOf = (v: View) => (v.name === 'milestones' ? '#milestones' : `#holy-graph${v.login ? `/${v.login}` : ''}`);
function viewOf(hash: string): View | undefined {
  if (hash === '#milestones') return MILESTONES;
  const m = /^#holy-graph(?:\/([a-z0-9-]{1,32}))?$/i.exec(hash);
  return m ? { name: 'graph', login: otherLogin(m[1]) } : undefined;
}

const NAMES = ['Milestone 0', 'Milestone 1', 'Milestone 2', 'Milestone 3', 'Milestone 4', 'Milestone 5', 'Milestone 6', 'Transcended', 'Alumni'];
const TRANS = 7; // the transcenders' band, outside milestone 6
const COL_PAD = 30; // the funnel's edge, past its widest row
type Curr = 'all' | 'new' | 'old' | 'friends' | 'ir';

// The last list we got, kept in memory only (never written to disk: it's other students' data), so
// reopening the window in the same tab shows it at once while the server is asked again.
let last: List | undefined;
let lastUsers: List | undefined; // the same for the extension's users at every campus
interface List { refreshedAt: number; students: MilestoneStudent[]; anon?: MilestoneStudent[]; irTotal?: number; partial?: boolean }

// Who hides that they use the extension: the same picture for everyone.
const ANON = `<image id="ir-anon" href="${anonImage}" x="${-DOT}" y="${-DOT}" width="${DOT * 2}" height="${DOT * 2}" clip-path="url(#ir-dot)"/>`;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Adds the Milestones icon to intra's main sidebar, after Clusters (or Projects). */
export function addMilestonesButton() {
  const list = document.querySelector('.main-left-navbar > div') ?? document.querySelector('.main-left-navbar');
  if (!list || document.getElementById(BUTTON_ID)) return;
  const li = document.createElement('li');
  li.id = BUTTON_ID;
  setHTML(li, `<a class="inactive" href="#" aria-label="Milestones">${ICON}<span class="visible-overlay"> Milestones </span></a>`);
  const after =
    document.getElementById('ir-clusters-button') ??
    [...list.querySelectorAll(':scope > li')].find((l) => l.querySelector('a[href^="https://projects.intra.42.fr"]'));
  list.insertBefore(li, after?.nextSibling ?? null);
  li.querySelector('a')!.addEventListener('click', (e) => {
    e.preventDefault();
    openMilestones();
  });
  // Links to the Holy Graph open the window, except on its own page.
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // a new tab: let it be
    const a = e.composedPath().find((n): n is HTMLAnchorElement => n instanceof HTMLAnchorElement);
    if (a && !a.classList.contains('open') && openGraphLink(a.href)) e.preventDefault();
  });
  // Back closes it, Forward reopens it.
  const sync = () => {
    const view = viewOf(location.hash);
    if (view) openWindow(view);
    else if (host) close();
  };
  window.addEventListener('hashchange', sync);
  sync();
}

/** Opens the window if `href` is the Holy Graph's page, and we aren't on it. */
export function openGraphLink(href: string): boolean {
  const url = URL.parse(href);
  if (!url || url.origin + url.pathname.replace(/\/$/, '') !== GRAPH_PAGE || onGraphPage()) return false;
  openWindow({ name: 'graph', login: otherLogin(url.searchParams.get('login')) });
  return true;
}

let host: HTMLElement | undefined;
let shown: View | undefined;
let mounts = 0; // of the lists put on screen: what an earlier one was waiting for is dropped
let turn = 0; // of the views shown: an answer for an earlier one is dropped
let onKey: ((e: KeyboardEvent) => void) | undefined;
let retry: ReturnType<typeof setTimeout> | undefined;
let began: number | undefined; // when this window first showed the rings (the opening zoom)
let disposeWindow: (() => void) | undefined;
let hashBefore = ''; // put back on closing

// Not location.hash = …: that would fire hashchange, which the settings page listens to as well.
const address = (hash: string) => location.pathname + location.search + hash;

function close() {
  if (shown && location.hash === hashOf(shown)) history.replaceState(history.state, '', address(hashBefore));
  disposeWindow?.();
  disposeWindow = undefined;
  host?.remove();
  host = undefined;
  shown = undefined;
  turn++;
  began = undefined;
  clearTimeout(retry);
  if (onKey) document.removeEventListener('keydown', onKey, true);
  document.documentElement.classList.remove('ir-scroll-lock');
}

export const openMilestones = () => openWindow(MILESTONES);

function openWindow(view: View) {
  if (host) return show(view);
  hashBefore = viewOf(location.hash) ? '' : location.hash;
  if (location.hash !== hashOf(view)) history.pushState(history.state, '', address(hashOf(view)));
  host = document.createElement('div');
  host.id = HOST_ID;
  const root = host.attachShadow({ mode: 'open' });
  setHTML(
    root,
    `<style>${winCss}${css}${graphCss}</style>
     <div class="bg">
       <div class="window-frame">
         <section class="win" role="dialog">
           <header>
             <div class="seg views">
               <button type="button" data-v="milestones">${ICON}<span>Milestones</span></button>
               <button type="button" data-v="graph">${GRAPH_ICON}<span>Holy graph</span></button>
             </div>
             <div class="tools"></div>
             <div class="btns">
               <a class="btn open" title="Open as a page" aria-label="Open as a page">${PAGE_ICON}</a>
               ${MAXIMIZE_BUTTON}
               <button class="btn x" type="button" title="Close (Esc)" aria-label="Close">✕</button>
             </div>
           </header>
           <div class="body"></div>
         </section>
       </div>
     </div>`,
  );
  document.body.appendChild(host);
  document.documentElement.classList.add('ir-scroll-lock');
  const bg = root.querySelector<HTMLElement>('.bg')!;
  disposeWindow = setupWindow(root);
  root.querySelector('.views')!.addEventListener('click', (e) => {
    const name = (e.target as Element).closest<HTMLElement>('[data-v]')?.dataset.v;
    if (name && name !== shown?.name) show(name === 'graph' ? { name } : MILESTONES);
  });
  root.querySelector('.x')!.addEventListener('click', close);
  bg.addEventListener('mousedown', (e) => e.target === bg && close());
  onKey = (e) => {
    if (e.key !== 'Escape') return;
    const t = e.composedPath()[0];
    if (t instanceof HTMLInputElement && t.value) return; // the search box clears itself first
    e.stopPropagation();
    close();
  };
  document.addEventListener('keydown', onKey, true);
  show(view);
}

/** Puts a view in the open window. */
function show(view: View) {
  if (shown && hashOf(shown) === hashOf(view)) return;
  shown = view;
  const mine = ++turn;
  clearTimeout(retry);
  began = undefined;
  if (location.hash !== hashOf(view)) history.replaceState(history.state, '', address(hashOf(view)));
  const root = host!.shadowRoot!;
  const graph = view.name === 'graph';
  const $ = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  $('.win').setAttribute('aria-label', graph ? 'Holy graph' : 'Milestones');
  for (const b of root.querySelectorAll<HTMLElement>('.views button')) b.setAttribute('aria-pressed', String(b.dataset.v === view.name));
  $('.views [data-v="graph"] span').textContent = graph && view.login ? `Holy graph · ${view.login}` : 'Holy graph';
  $('.open').hidden = !graph; // Milestones has no page of its own
  // New ones: what's still on its way to the other view has nowhere to go.
  const tools = document.createElement('div');
  tools.className = graph ? 'tools ir-graph-tools' : 'tools';
  $('.tools').replaceWith(tools);
  const body = document.createElement('div');
  body.className = 'body';
  $('.body').replaceWith(body);
  if (graph) {
    $<HTMLAnchorElement>('.open').href = graphUrl(view.login);
    message(root, 'Loading the Holy Graph…');
    const into = document.createElement('div');
    into.className = 'ir-graph';
    showGraph(into, tools, view.login).then(
      () => mine === turn && body.replaceChildren(into),
      () => mine === turn && message(root, 'Couldn’t load the Holy Graph. Try again later.'),
    );
    return;
  }
  setHTML(
    tools,
    `<span class="count"></span>
     <select class="from" aria-label="Kickoff and piscine" hidden></select>
     <div class="seg scope" hidden>
       <button type="button" data-s="mine" aria-pressed="true">Your campus</button>
       <button type="button" data-s="all" aria-pressed="false">All campuses</button>
     </div>
     <div class="seg curr">
       <button data-c="all" aria-pressed="true">All</button>
       <button data-c="new" aria-pressed="false">Python</button>
       <button data-c="old" aria-pressed="false">C/C++</button>
       <button data-c="friends" aria-pressed="false">Friends</button>
       <button data-c="ir" class="ir" aria-pressed="false" title="Intra Reimagined users" aria-label="Intra Reimagined users" hidden>${IR_MARK}</button>
     </div>
     <input type="search" placeholder="Find a login" spellcheck="false" autocomplete="off">`,
  );
  message(root, 'Loading milestones…');
  if (last) mount(root, last);
  void load(root, Date.now(), last?.refreshedAt);
}

function message(root: ShadowRoot, text: string, signIn = false) {
  const body = root.querySelector('.body')!;
  setHTML(body, `<div class="msg"><div>${esc(text)}${signIn ? '<br><br><button class="btn in">Sign in</button>' : ''}</div></div>`);
  body.querySelector('.in')?.addEventListener('click', () => void connect());
}

const WAIT_MS = 5 * 60_000; // how long we keep asking while the server's first load runs

/** Asks the server; `shown` is when the list already on screen (from memory) was made. */
async function load(root: ShadowRoot, since: number, shown?: number) {
  const mine = turn;
  const r = await fetchMilestones();
  if (mine !== turn) return; // closed, or showing something else
  if (r.state === 'ok') {
    const list: List = { refreshedAt: r.refreshedAt, students: r.students, anon: r.anon, irTotal: r.irTotal };
    // What's on screen is current (who uses the extension can change without a new list).
    if (shown && JSON.stringify(list) === JSON.stringify(last)) return;
    last = list;
    return mount(root, list);
  }
  if (shown) return; // keep the list on screen rather than a message
  if (r.state === 'auth') return message(root, 'Sign in to see the campus by milestone.', true);
  if (r.state === 'error') return message(root, 'Couldn’t load milestones. Try again later.');
  if (r.state === 'pending') {
    const waited = Date.now() - since;
    if (waited > WAIT_MS) return message(root, 'Still gathering students… try again in a few minutes.');
    const s = Math.round(waited / 1000);
    message(root, `Gathering the campus’s students… the first load takes a minute or two${s ? ` (${s}s)` : ''}.`);
    // Quickly at first, then every 30s (the server's Retry-After).
    retry = setTimeout(() => void load(root, since), Math.min(30_000, 5_000 + waited / 4));
  }
}

/** Places the anonymous among the others on their ring: their level isn't known, so evenly over the levels shown there. */
function spread(anon: MilestoneStudent[], shown: MilestoneStudent[]): MilestoneStudent[] {
  const ring = (s: MilestoneStudent) => `${s.milestone}${s.transcended}${s.alumni}`;
  return anon.map((a) => {
    const same = anon.filter((o) => ring(o) === ring(a));
    const levels = shown.filter((s) => ring(s) === ring(a)).map((s) => s.level).sort((x, y) => x - y);
    return { ...a, level: levels[Math.floor(((same.indexOf(a) + 0.5) / same.length) * levels.length)] ?? 0 };
  });
}

function mount(root: ShadowRoot, { students, anon, irTotal }: List) {
  const body = root.querySelector('.body')!;
  const seg = root.querySelector<HTMLElement>('.curr')!;
  const input = root.querySelector('input')!;
  const count = root.querySelector('.count')!;
  // Python / C/C++ only once the server sends each student's curriculum; a remount keeps the choice.
  const byCurriculum = students.some((s) => s.curriculum);
  for (const b of seg.querySelectorAll<HTMLElement>('[data-c="new"], [data-c="old"]')) b.hidden = !byCurriculum;
  const pressed = seg.querySelector<HTMLElement>('[aria-pressed="true"]')?.dataset.c as Curr | undefined;
  let curr: Curr = pressed ?? 'all';
  if (!byCurriculum && (curr === 'new' || curr === 'old')) curr = 'all';
  // The same for who uses Intra Reimagined.
  seg.querySelector<HTMLElement>('[data-c="ir"]')!.hidden = !anon;
  if (!anon && curr === 'ir') curr = 'all';
  // And whether those are your campus's or every campus's (once the server can tell).
  const scope = root.querySelector<HTMLElement>('.scope')!;
  let everywhere = irTotal !== undefined && scope.querySelector<HTMLElement>('[aria-pressed="true"]')?.dataset.s === 'all';
  let asking = false;
  // In All: everyone, a kickoff, or one of its piscines. A remount keeps the choice, if it's still there.
  const from = root.querySelector<HTMLSelectElement>('.from')!;
  const groups = kickoffs(students);
  const choices = new Map(groups.flatMap((g) => g.choices).map((c) => [c.key, c.students]));
  const before = from.value;
  from.replaceChildren(new Option('All students', ''), ...groups.map((g) => {
    const group = document.createElement('optgroup');
    group.label = g.label;
    group.append(...g.choices.map((c) => new Option(c.label, c.key)));
    return group;
  }));
  from.value = choices.has(before) ? before : '';
  const id = ++mounts;
  // Your friends (and you), for the Friends filter: asked for once per window.
  let friends: Set<string> | undefined;
  const mine = turn;
  void fetchFriends().then((list) => {
    if (mine !== turn) return;
    friends = new Set(Array.isArray(list) ? list : []);
    const me = myLogin() ?? rememberedLogin();
    if (me) friends.add(me);
    if (curr === 'friends') draw();
  });
  const press = () => {
    for (const x of seg.querySelectorAll('button')) x.setAttribute('aria-pressed', String(x.dataset.c === curr));
    for (const x of scope.querySelectorAll('button')) x.setAttribute('aria-pressed', String((x.dataset.s === 'all') === everywhere));
    from.hidden = curr !== 'all' || !groups.length;
    scope.hidden = curr !== 'ir' || irTotal === undefined;
  };
  press();
  let view: ReturnType<typeof zoomPan> | undefined;

  const dot = (s: MilestoneStudent, p: { x: number; y: number }, cls: string, opacity = 1) => {
    if (s.anon) return `<g class="st anon${cls}" transform="translate(${p.x} ${p.y})"><title>Uses Intra Reimagined anonymously</title><circle r="${DOT}"/><use href="#ir-anon"/><text y="${DOT + 8}">anon</text></g>`;
    const img = s.image ? `<image href="${esc(s.image)}" x="${-DOT}" y="${-DOT}" width="${DOT * 2}" height="${DOT * 2}" clip-path="url(#ir-dot)" preserveAspectRatio="xMidYMid slice"/>` : '';
    const since = s.alumnizedAt ? ` since ${new Date(s.alumnizedAt).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}` : '';
    const where = s.piscine ? 'C Piscine' : s.alumni ? `Alumni${since}` : NAMES[s.transcended ? TRANS : s.milestone];
    return `<a href="https://profile.intra.42.fr/users/${esc(s.login)}" target="_top"><g class="st${cls}" data-login="${esc(s.login)}" data-tooltip-login="${esc(s.login)}" data-tooltip-level="${s.level}" data-tooltip-detail="${esc(where)}" transform="translate(${p.x} ${p.y})"${opacity < 1 ? ` opacity="${opacity.toFixed(2)}"` : ''}><circle r="${DOT}"/>${img}<text y="${DOT + 8}">${esc(s.login)}</text></g></a>`;
  };

  /** Asks for every campus's users, and again while some campuses are still loading. */
  const askUsers = async () => {
    if (asking) return;
    asking = true;
    const r = await fetchMilestoneUsers();
    asking = false;
    if (mine !== turn || id !== mounts) return;
    const before = lastUsers;
    if (r.state === 'ok') lastUsers = { refreshedAt: r.refreshedAt, students: r.students, anon: r.anon, irTotal: r.irTotal, partial: r.partial };
    if (curr !== 'ir' || !everywhere) return;
    if (r.state !== 'ok') {
      if (!before) message(root, r.state === 'auth' ? 'Sign in to see every campus.' : 'Couldn’t load the other campuses. Try again later.', r.state === 'auth');
      return;
    }
    if (JSON.stringify(before) !== JSON.stringify(lastUsers)) draw();
    clearTimeout(retry);
    if (r.partial) retry = setTimeout(() => curr === 'ir' && everywhere && id === mounts && void askUsers(), 30_000);
  };

  const draw = () => {
    const all = curr === 'ir' && everywhere;
    if (all && !lastUsers) {
      count.textContent = '';
      return message(root, 'Loading every campus…');
    }
    const list: List = all ? lastUsers! : { refreshedAt: 0, students, anon, irTotal };
    if (curr === 'friends' && !friends) return message(root, 'Loading your friends…');
    const picked = curr === 'all' ? choices.get(from.value) : undefined;
    const shown = list.students.filter((s) => (picked ? picked.has(s) : curr === 'friends' ? friends!.has(s.login) : curr === 'ir' ? s.ir : curr === 'all' || s.curriculum === curr));
    if (curr === 'ir' && list.anon) shown.push(...spread(list.anon, shown));
    // Some who hide it have no dot (too few on their ring), but they still count.
    const total = curr === 'ir' ? Math.max(list.irTotal ?? 0, shown.length) : shown.length;
    count.textContent = `${total} students`;
    if (!shown.length && list.partial) return message(root, 'Gathering the other campuses’ students… this takes a few minutes.');
    if (!shown.length) return message(root, curr === 'friends' ? 'None of your friends are here yet. Add some from the friends panel.' : curr === 'ir' ? (total ? 'Everyone here who uses Intra Reimagined is anonymous.' : 'Nobody here uses Intra Reimagined yet.') : 'No students here.');
    const groups: MilestoneStudent[][] = NAMES.map(() => []);
    const pisciners = shown.filter((s) => s.piscine);
    for (const s of shown) if (!s.piscine) groups[s.alumni ? NAMES.length - 1 : s.transcended ? TRANS : Math.min(s.milestone, TRANS - 1)].push(s);
    for (const g of groups) g.sort((a, b) => a.login.localeCompare(b.login));
    // Alumni get no band: newest first, each farther out the longer ago they became alumni.
    const now = Date.now();
    const alumni = groups.pop()!.sort((a, b) => (b.alumnizedAt ?? now) - (a.alumnizedAt ?? now));
    const bands = layout(groups.map((g) => g.map((s) => s.level)));
    const R = bands[bands.length - 1].r;
    const out = scatter(R, alumni.length);
    const F = out.far + DOT + 20; // the farthest anything is from (0, -R)
    let rings = '';
    let dots = '';
    // Only pisciners (picked in the piscine filter): just their funnel, no empty rings.
    const noRings = pisciners.length === shown.length;
    // Outermost first, so the inner bands paint over the outer ones.
    for (let k = noRings ? -1 : bands.length - 1; k >= 0; k--) {
      const b = bands[k];
      const cls = k === TRANS ? 'band trans' : k % 2 ? 'band alt' : 'band';
      rings += `<circle class="${cls}" cx="0" cy="${-b.r}" r="${b.r}"/>`;
      rings += `<text class="label" x="0" y="${-2 * b.r + 26}">${NAMES[k]} · ${groups[k].length}</text>`;
    }
    bands.forEach((b, k) =>
      groups[k].forEach((s, i) => {
        dots += dot(s, b.points[i], k === TRANS ? ' tr' : '');
      }),
    );
    if (alumni.length) rings += `<text class="label" x="0" y="${-2 * R - 22}">Alumni · ${alumni.length}</text>`;
    // Older alumni fade: fully there when new, down to 35% after four years.
    const YEAR = 365.25 * 86_400_000;
    alumni.forEach((s, i) => (dots += dot(s, out.points[i], ' al', 1 - 0.65 * Math.min(1, (now - (s.alumnizedAt ?? now)) / (4 * YEAR)))));
    // Pisciners: a funnel under the rings, its tip at milestone 0's bottom.
    let bottom = noRings ? 0 : Math.max(F - R, 20);
    let half = noRings ? 0 : F;
    if (pisciners.length) {
      const f = funnel(pisciners.map((s) => s.level));
      const h = f.bottom + 30;
      const w = Math.max(f.half + COL_PAD, (h - 4) * (30 / 34) + 20); // the rows' own slope, with room
      rings += `<path class="band pisc" d="M0 4 L${w} ${h} L${-w} ${h} Z"/>`;
      rings += `<text class="label" x="0" y="${h + 26}">Piscine · ${pisciners.length}</text>`;
      pisciners.forEach((s, i) => (dots += dot(s, f.points[i], ' pi')));
      bottom = Math.max(bottom, h + 46);
      half = Math.max(half, w + 20);
    }
    const top = noRings ? -20 : -R - F;
    const spare = noRings ? Math.max(0, 400 - (bottom - top)) : 0; // a few pisciners don't fill the window
    const box = { x: -half, y: top - spare / 2, w: 2 * half, h: bottom - top + spare };
    setHTML(
      body,
      `<svg class="rings" viewBox="${box.x} ${box.y} ${box.w} ${box.h}"><defs><clipPath id="ir-dot" clipPathUnits="objectBoundingBox"><circle cx=".5" cy=".5" r=".5"/></clipPath>${curr === 'ir' ? ANON : ''}</defs>${rings}${dots}</svg>`,
    );
    view = zoomPan(body.querySelector('svg')!, box);
    find();
  };

  const find = () => {
    const q = input.value.trim().toLowerCase();
    const all = [...body.querySelectorAll<SVGGElement>('.st')];
    const hits = q ? all.filter((g) => g.dataset.login?.startsWith(q)) : [];
    for (const g of all) {
      g.classList.toggle('hit', hits.includes(g));
      g.classList.toggle('dim', !!q && !hits.includes(g));
    }
    const exact = hits.find((g) => g.dataset.login === q) ?? (hits.length === 1 ? hits[0] : undefined);
    if (exact) {
      const m = exact.transform.baseVal.consolidate()?.matrix;
      if (m) view?.focus(m.e, m.f);
    }
  };

  /** Opens on you, then zooms out a bit. */
  const openOnMe = () => {
    const me = myLogin() ?? rememberedLogin();
    const m = [...body.querySelectorAll<SVGGElement>('.st')].find((g) => g.dataset.login === me)?.transform.baseVal.consolidate()?.matrix;
    if (m) view?.open(m.e, m.f, (began ??= performance.now()));
  };

  // Properties, not listeners: a fresher list from the server mounts again over the one in memory.
  seg.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-c]');
    if (!b || b.dataset.c === curr) return;
    curr = b.dataset.c as Curr;
    press();
    draw();
    if (curr === 'ir' && everywhere) void askUsers();
  };
  from.onchange = draw;
  scope.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-s]');
    if (!b || (b.dataset.s === 'all') === everywhere) return;
    everywhere = !everywhere;
    press();
    draw();
    if (everywhere) void askUsers();
  };
  input.oninput = find;
  // Braces: an on… handler that returns false cancels the key.
  input.onkeydown = (e) => {
    if (e.key !== 'Escape' || !input.value) return;
    e.stopPropagation();
    input.value = '';
    find();
  };
  draw();
  if (curr === 'ir' && everywhere) void askUsers();
  if (!input.value) openOnMe();
  if (document.activeElement !== host) input.focus();
}
