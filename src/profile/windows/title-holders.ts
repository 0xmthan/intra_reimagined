// "Who has these titles?": a window with a profile's titles, or all of your campus's, and everyone there who has
// the one picked. Opened from the title list in the profile header; data from our server (/v1/titles, /v1/titles/:id/holders).
// The window is the one Milestones, Clusters and the families use (clusters.css, window-frame.ts): moved by its
// header, resized from its edges, maximized; the lists inside keep piscine-list.css's look.
import listCss from './piscine-list.css?inline';
import winCss from '../../clusters/clusters.css?inline';
import css from './title-holders.css?inline';
import { setHTML } from '../../core/html';
import { MAXIMIZE_BUTTON, setupWindow } from '../../ui/window-frame';
import { fetchCampusTitles, fetchTitleHolders, type CampusTitles, type TitleHolder } from '../data';

const HOST_ID = 'ir-title-holders';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

interface Title {
  id: number;
  name: string;
  /** How many have it, once known. */
  count?: number;
}

let host: HTMLElement | undefined;
let onKey: ((e: KeyboardEvent) => void) | undefined;
let disposeWindow: (() => void) | undefined;

function close() {
  disposeWindow?.();
  disposeWindow = undefined;
  host?.remove();
  host = undefined;
  if (onKey) document.removeEventListener('keydown', onKey, true);
  document.documentElement.classList.remove('ir-scroll-lock');
}

/** `titles`: the ones on `login`'s profile, without the login in them; opens on the one they show. */
export function openTitleHolders(titles: { id: number; name: string; active: boolean }[], opts: { login: string }) {
  if (!titles.length) return;
  close();
  host = document.createElement('div');
  host.id = HOST_ID;
  const root = host.attachShadow({ mode: 'open' });
  const sorted = [...titles].sort((a, b) => Number(b.active) - Number(a.active));
  setHTML(
    root,
    `<style>${winCss}${listCss}${css}</style>
     <div class="bg">
       <div class="window-frame">
       <section class="win" role="dialog" aria-modal="true" aria-label="Who has these titles">
         <header>
           <div class="heading"><h2></h2><p class="meta"></p></div>
           <div class="btns">
             ${MAXIMIZE_BUTTON}
             <button class="btn x" type="button" title="Close (Esc)" aria-label="Close">✕</button>
           </div>
         </header>
         <div class="cols">
           <div class="titles-col">
             <div class="scope" role="group" aria-label="Which titles">
               <button type="button" data-scope="theirs">${esc(opts.login)}’s</button>
               <button type="button" data-scope="all">All titles</button>
             </div>
             <input class="title-filter" type="search" placeholder="Find a title…" aria-label="Find a title" spellcheck="false" autocomplete="off" hidden>
             <div class="progress" role="status" hidden><span></span><div><i></i></div></div>
             <nav class="titles" aria-label="Titles"></nav>
           </div>
           <div class="who-col">
             <div class="tools"><input class="people-filter" type="search" placeholder="Filter by login or name…" spellcheck="false" autocomplete="off"></div>
             <div class="grid"></div>
           </div>
         </div>
       </section>
       </div>
     </div>`,
  );
  disposeWindow = setupWindow(root);
  document.body.appendChild(host);
  document.documentElement.classList.add('ir-scroll-lock');

  const bg = root.querySelector<HTMLElement>('.bg')!;
  const grid = root.querySelector<HTMLElement>('.grid')!;
  const meta = root.querySelector<HTMLElement>('.meta')!;
  const filter = root.querySelector<HTMLInputElement>('.people-filter')!;
  const nav = root.querySelector<HTMLElement>('.titles')!;
  const progress = root.querySelector<HTMLElement>('.progress')!;
  const titleFilter = root.querySelector<HTMLInputElement>('.title-filter')!;
  root.querySelector('.x')!.addEventListener('click', close);
  bg.addEventListener('mousedown', (e) => e.target === bg && close());
  onKey = (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    close();
  };
  document.addEventListener('keydown', onKey, true);

  const loaded = new Map<number, TitleHolder[]>(); // what this window already asked for
  const theirs: Title[] = sorted.map((t) => ({ id: t.id, name: t.name }));
  let current = theirs[0];
  let scope: 'theirs' | 'all' = 'theirs';
  let all: CampusTitles | 'error' | undefined; // undefined: not asked for yet, or loading
  let poll: ReturnType<typeof setTimeout> | undefined;

  const renderTitles = () => {
    for (const b of root.querySelectorAll<HTMLElement>('[data-scope]')) b.setAttribute('aria-pressed', String(b.dataset.scope === scope));
    const campus = typeof all === 'object' ? all : undefined;
    const gathering = scope === 'all' && campus?.progress !== undefined;
    titleFilter.hidden = scope !== 'all' || !campus?.titles.length;
    progress.hidden = !gathering;
    if (gathering) {
      progress.querySelector('span')!.textContent = `Gathering titles… ${campus!.progress}%`;
      progress.querySelector('i')!.style.width = `${campus!.progress}%`;
    }
    const list = scope === 'theirs' ? theirs : campus?.titles;
    if (!list) {
      setHTML(nav, `<div class="state">${all === 'error' ? 'Couldn’t load the titles. Try again later.' : 'Loading titles…'}</div>`);
      return;
    }
    const q = scope === 'all' ? titleFilter.value.trim().toLocaleLowerCase() : '';
    const shown = q ? list.filter((t) => t.name.toLocaleLowerCase().includes(q)) : list;
    const top = nav.scrollTop;
    setHTML(
      nav,
      shown.map((t) => `<button type="button" data-id="${t.id}" aria-pressed="${t.id === current.id}"><span>${esc(t.name)}</span><span class="n">${loaded.get(t.id)?.length ?? t.count ?? ''}</span></button>`).join('') ||
        (gathering && !q ? '' : '<div class="state">No title matches.</div>'),
    );
    nav.scrollTop = top;
  };

  /** Asks for the campus's titles, and again every so often while the server is still gathering them. */
  const loadAll = async () => {
    if (root.host !== host) return;
    const r = await fetchCampusTitles();
    if (root.host !== host) return; // closed meanwhile
    if (r || typeof all !== 'object') all = r ?? 'error';
    if (scope === 'all') renderTitles();
    clearTimeout(poll);
    if (typeof all === 'object' && all.progress !== undefined) poll = setTimeout(() => void loadAll(), 20_000);
  };

  const setScope = (to: typeof scope) => {
    scope = to;
    if (scope === 'all' && typeof all !== 'object') {
      all = undefined;
      void loadAll();
    }
    renderTitles();
    nav.scrollTo(0, 0);
  };

  const render = () => {
    const list = loaded.get(current.id);
    if (!list) return;
    meta.textContent = list.length === 1 ? 'Only one person at your campus has it' : `${list.length} people at your campus have it`;
    const q = filter.value.trim().toLowerCase();
    const shown = list.filter((h) => !q || h.login.includes(q) || h.name.toLowerCase().includes(q));
    setHTML(
      grid,
      shown
        .map(
          (h) => `<a class="student${h.login === opts.login ? ' current' : ''}" href="https://profile.intra.42.fr/users/${encodeURIComponent(h.login)}" target="_blank" rel="noopener">
            <span class="pic" data-tooltip-login="${esc(h.login)}"${h.image ? ` style="background-image:url('${esc(h.image)}')"` : ''}></span>
            <span class="who"><b>${esc(h.login)}</b><small>${esc(h.name)}</small></span>
          </a>`,
        )
        .join('') || `<div class="state">${list.length ? 'No one matches.' : 'Nobody at your campus has it.'}</div>`,
    );
  };

  const pick = async (title: Title) => {
    current = title;
    for (const b of nav.querySelectorAll<HTMLElement>('button')) b.setAttribute('aria-pressed', String(b.dataset.id === String(title.id)));
    root.querySelector('h2')!.textContent = title.name;
    grid.scrollTop = 0;
    if (!loaded.has(title.id)) {
      meta.textContent = 'Loading…';
      setHTML(grid, '<div class="state">Looking for who has it…</div>');
      const list = await fetchTitleHolders(title.id);
      if (list) {
        loaded.set(title.id, list);
        const n = nav.querySelector(`button[data-id="${title.id}"] .n`);
        if (n) n.textContent = String(list.length);
      }
      if (root.host !== host || current !== title) return; // closed, or another title picked meanwhile
      if (!list) {
        meta.textContent = 'Unavailable';
        setHTML(grid, '<div class="state">Couldn’t load who has it. Try again later.</div>');
        return;
      }
    }
    render();
  };

  filter.addEventListener('input', render);
  titleFilter.addEventListener('input', renderTitles);
  root.querySelector('.scope')!.addEventListener('click', (e) => {
    const to = (e.target as Element).closest<HTMLElement>('[data-scope]')?.dataset.scope;
    if ((to === 'theirs' || to === 'all') && to !== scope) setScope(to);
  });
  nav.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('button[data-id]');
    const title = b && [...theirs, ...(typeof all === 'object' ? all.titles : [])].find((t) => String(t.id) === b.dataset.id);
    if (title) void pick(title);
  });
  renderTitles();
  void pick(current);
  filter.focus();
}
