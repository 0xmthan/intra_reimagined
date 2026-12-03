// Milestones: a sidebar icon that opens a window with the campus's active students on nested rings,
// milestone 0 innermost, transcenders outside the last ring, alumni around their label above it (newest nearest). Data from our server (/v1/milestones).
import winCss from './clusters.css?inline';
import css from './milestones.css?inline';
import { setHTML } from './html';
import { connect } from './auth';
import { fetchFriends, fetchMilestones, type MilestoneStudent } from './profile/data';
import { myLogin, rememberedLogin } from './me';
import { funnel, layout, scatter, DOT } from './milestones-layout';
import { zoomPan } from './milestones-zoom';
import { setupMilestonesWindow } from './milestones-window';

const BUTTON_ID = 'ir-milestones-button';
const HOST_ID = 'ir-milestones';
const HASH = '#milestones'; // in the address while the window is open: a refresh or a shared link reopens it
const ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="12" cy="17" r="3"/><circle cx="12" cy="14" r="6"/><circle cx="12" cy="11.5" r="8.5"/></svg>';
const NAMES = ['Milestone 0', 'Milestone 1', 'Milestone 2', 'Milestone 3', 'Milestone 4', 'Milestone 5', 'Milestone 6', 'Transcended', 'Alumni'];
const TRANS = 7; // the transcenders' band, outside milestone 6
const COL_PAD = 30; // the funnel's edge, past its widest row
type Curr = 'all' | 'new' | 'old' | 'friends';
const MAXIMIZE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="1"/></svg>';
const RESTORE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M8 8V4h12v12h-4"/><rect x="4" y="8" width="12" height="12" rx="1"/></svg>';

// The last list we got, kept in memory only (never written to disk: it's other students' data), so
// reopening the window in the same tab shows it at once while the server is asked again.
let last: { refreshedAt: number; students: MilestoneStudent[] } | undefined;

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
  // Back closes it, Forward reopens it.
  const sync = () => (location.hash === HASH ? openMilestones() : host && close());
  window.addEventListener('hashchange', sync);
  sync();
}

let host: HTMLElement | undefined;
let onKey: ((e: KeyboardEvent) => void) | undefined;
let retry: ReturnType<typeof setTimeout> | undefined;
let began: number | undefined; // when this window first showed the rings (the opening zoom)
let disposeWindow: (() => void) | undefined;
let hashBefore = ''; // put back on closing

// Not location.hash = …: that would fire hashchange, which the settings page listens to as well.
const address = (hash: string) => location.pathname + location.search + hash;

function close() {
  if (location.hash === HASH) history.replaceState(history.state, '', address(hashBefore));
  disposeWindow?.();
  disposeWindow = undefined;
  host?.remove();
  host = undefined;
  began = undefined;
  clearTimeout(retry);
  if (onKey) document.removeEventListener('keydown', onKey, true);
  document.documentElement.classList.remove('ir-scroll-lock');
}

export function openMilestones() {
  if (host) return;
  hashBefore = location.hash === HASH ? '' : location.hash;
  if (location.hash !== HASH) history.pushState(history.state, '', address(HASH));
  host = document.createElement('div');
  host.id = HOST_ID;
  const root = host.attachShadow({ mode: 'open' });
  setHTML(
    root,
    `<style>${winCss}${css}</style>
     <div class="bg">
       <div class="window-frame">
         <section class="win" role="dialog" aria-label="Milestones">
           <header>
             <h2>${ICON} <span>Milestones</span></h2>
             <div class="tools">
               <span class="count"></span>
               <div class="seg">
                 <button data-c="all" aria-pressed="true">All</button>
                 <button data-c="new" aria-pressed="false">Python</button>
                 <button data-c="old" aria-pressed="false">C/C++</button>
                   <button data-c="friends" aria-pressed="false">Friends</button>
               </div>
               <input type="search" placeholder="Find a login" spellcheck="false" autocomplete="off">
             </div>
             <div class="btns">
               <button class="btn maximize" type="button" title="Maximize" aria-label="Maximize" aria-pressed="false">${MAXIMIZE_ICON}</button>
               <button class="btn x" type="button" title="Close (Esc)" aria-label="Close">✕</button>
             </div>
           </header>
           <div class="body"><div class="msg">Loading milestones…</div></div>
         </section>
       </div>
     </div>`,
  );
  document.body.appendChild(host);
  document.documentElement.classList.add('ir-scroll-lock');
  const bg = root.querySelector<HTMLElement>('.bg')!;
  const maximize = root.querySelector<HTMLButtonElement>('.maximize')!;
  disposeWindow = setupMilestonesWindow(root, (maximized) => {
    const label = maximized ? 'Restore window' : 'Maximize';
    maximize.title = label;
    maximize.setAttribute('aria-label', label);
    maximize.setAttribute('aria-pressed', String(maximized));
    setHTML(maximize, maximized ? RESTORE_ICON : MAXIMIZE_ICON);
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
  void open(root);
}

function open(root: ShadowRoot) {
  if (last) mount(root, last.students);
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
  const r = await fetchMilestones();
  if (root.host !== host) return; // closed, or closed and reopened: this window is gone
  if (r.state === 'ok') {
    if (r.refreshedAt === shown) return; // what's on screen is current
    last = { refreshedAt: r.refreshedAt, students: r.students };
    return mount(root, r.students);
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

function mount(root: ShadowRoot, students: MilestoneStudent[]) {
  const body = root.querySelector('.body')!;
  const seg = root.querySelector<HTMLElement>('.seg')!;
  const input = root.querySelector('input')!;
  const count = root.querySelector('.count')!;
  // Python / C/C++ only once the server sends each student's curriculum; a remount keeps the choice.
  const byCurriculum = students.some((s) => s.curriculum);
  for (const b of seg.querySelectorAll<HTMLElement>('[data-c="new"], [data-c="old"]')) b.hidden = !byCurriculum;
  const pressed = seg.querySelector<HTMLElement>('[aria-pressed="true"]')?.dataset.c as Curr | undefined;
  let curr: Curr = pressed ?? 'all';
  if (!byCurriculum && (curr === 'new' || curr === 'old')) curr = 'all';
  // Your friends (and you), for the Friends filter: asked for once per window.
  let friends: Set<string> | undefined;
  void fetchFriends().then((list) => {
    friends = new Set(Array.isArray(list) ? list : []);
    const me = myLogin() ?? rememberedLogin();
    if (me) friends.add(me);
    if (curr === 'friends') draw();
  });
  const press = () => {
    for (const x of seg.querySelectorAll('button')) x.setAttribute('aria-pressed', String(x.dataset.c === curr));
  };
  press();
  let view: ReturnType<typeof zoomPan> | undefined;

  const dot = (s: MilestoneStudent, p: { x: number; y: number }, cls: string, opacity = 1) => {
    const img = s.image ? `<image href="${esc(s.image)}" x="${-DOT}" y="${-DOT}" width="${DOT * 2}" height="${DOT * 2}" clip-path="url(#ir-dot)" preserveAspectRatio="xMidYMid slice"/>` : '';
    const since = s.alumnizedAt ? ` · alumni since ${new Date(s.alumnizedAt).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}` : '';
    return `<a href="https://profile.intra.42.fr/users/${esc(s.login)}" target="_top"><g class="st${cls}" data-login="${esc(s.login)}" transform="translate(${p.x} ${p.y})"${opacity < 1 ? ` opacity="${opacity.toFixed(2)}"` : ''}><title>${esc(s.login)} · level ${s.level.toFixed(2)}${since}</title><circle r="${DOT}"/>${img}<text y="${DOT + 8}">${esc(s.login)}</text></g></a>`;
  };

  const draw = () => {
    if (curr === 'friends' && !friends) return message(root, 'Loading your friends…');
    const shown = students.filter((s) => (curr === 'friends' ? friends!.has(s.login) : curr === 'all' || s.curriculum === curr));
    count.textContent = `${shown.length} students`;
    if (!shown.length) return message(root, curr === 'friends' ? 'None of your friends are here yet. Add some from the friends panel.' : 'No students here.');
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
    // Outermost first, so the inner bands paint over the outer ones.
    for (let k = bands.length - 1; k >= 0; k--) {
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
    let bottom = Math.max(F - R, 20);
    let half = F;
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
    const box = { x: -half, y: -R - F, w: 2 * half, h: R + F + bottom };
    setHTML(
      body,
      `<svg class="rings" viewBox="${box.x} ${box.y} ${box.w} ${box.h}"><defs><clipPath id="ir-dot" clipPathUnits="objectBoundingBox"><circle cx=".5" cy=".5" r=".5"/></clipPath></defs>${rings}${dots}</svg>`,
    );
    view = zoomPan(body.querySelector('svg')!, box);
    find();
  };

  const find = () => {
    const q = input.value.trim().toLowerCase();
    const all = [...body.querySelectorAll<SVGGElement>('.st')];
    const hits = q ? all.filter((g) => g.dataset.login!.startsWith(q)) : [];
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
  if (!input.value) openOnMe();
  if (document.activeElement !== host) input.focus();
}
