// "All families": every patronage family at your campus, each drawn as its own tree from its
// root (someone with no patron) down, biggest first, yours on top. A search box narrows the
// families to the ones with a matching login and marks them. Everyone links to their profile.
// Data from our server (GET /v1/patronages, server/family.ts); the tree layout is family.ts's.
// The window is the one Milestones and Clusters use (clusters.css, window-frame.ts): moved by its
// header, resized from its edges, maximized.
import winCss from '../../clusters/clusters.css?inline';
import { setHTML } from '../../core/html';
import { MAXIMIZE_BUTTON, setupWindow } from '../../ui/window-frame';
import { fetchCampusFamilies, type Family } from '../data';
import { TREE_CSS, dragToPan, layout } from '../cards/family';

const HOST = 'ir-families';
const ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="5" r="2.5"/><circle cx="5.5" cy="18" r="2.5"/><circle cx="18.5" cy="18" r="2.5"/><path d="M12 7.5v4M5.5 15.5v-2a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v2"/></svg>';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** One tree per root: the root and everyone below them, with the links among them. */
function familiesOf(all: Pick<Family, 'people' | 'links'>): Family[] {
  const hasPatron = new Set(all.links.map((l) => l.child));
  const childrenOf = new Map<string, string[]>();
  for (const l of all.links) (childrenOf.get(l.patron) ?? childrenOf.set(l.patron, []).get(l.patron)!).push(l.child);
  const roots = [...childrenOf.keys()].filter((l) => !hasPatron.has(l));
  return roots.map((root) => {
    const members = new Set([root]);
    const queue = [root];
    for (let i = 0; i < queue.length; i++)
      for (const c of childrenOf.get(queue[i]) ?? []) if (!members.has(c)) members.add(c), queue.push(c);
    return {
      login: root,
      people: new Map([...members].map((l) => [l, all.people.get(l)])),
      links: all.links.filter((l) => members.has(l.patron) && members.has(l.child)),
      truncated: false,
    };
  });
}

// ---------- #families/<login> in the address ----------

const HASH = /^#families\/([a-z0-9-]{1,32})$/i;
let openHash: string | undefined; // this window's place in the address while it's open
let shutOpen: (() => void) | undefined;
let hashBefore = ''; // put back on closing
// Not location.hash = …: that would fire hashchange, which the settings page listens to as well.
const address = (hash: string) => location.pathname + location.search + hash;

/**
 * #families/<login> (the one marked in the trees) opens the window: on load, a refresh, a shared
 * link, Forward. Back closes it. Called once per page (content.ts).
 */
export function initFamiliesHash() {
  const sync = () => {
    const m = HASH.exec(location.hash);
    if (m) {
      if (openHash === location.hash) return;
      shutOpen?.(); // another person's: that one opens instead
      openFamilies(m[1]);
    } else if (openHash) shutOpen?.();
  };
  window.addEventListener('hashchange', sync);
  sync();
}

/** Every family at your campus, with `me` marked (you, or the profile you're on). */
export function openFamilies(me: string) {
  if (document.querySelector(HOST)) return;
  me = me.toLowerCase();
  const hash = `#families/${me}`;
  if (location.hash !== hash) {
    if (!HASH.test(location.hash)) hashBefore = location.hash;
    history.pushState(history.state, '', address(hash));
  }
  openHash = hash;
  const host = document.createElement(HOST);
  const root = host.attachShadow({ mode: 'open' });
  setHTML(
    root,
    `<style>${winCss}${CSS}${TREE_CSS}</style>
     <div class="bg">
       <div class="window-frame">
         <section class="win" role="dialog" aria-label="Patronage families">
           <header>
             <h2>${ICON} <span>Patronage families</span></h2>
             <div class="tools">
               <span class="count">Loading…</span>
               <input type="search" placeholder="Find a login" spellcheck="false" autocomplete="off">
             </div>
             <div class="btns">
               ${MAXIMIZE_BUTTON}
               <button class="btn x" type="button" title="Close (Esc)" aria-label="Close">✕</button>
             </div>
           </header>
           <div class="body"><div class="status">Loading every family at your campus…</div></div>
         </section>
       </div>
     </div>`,
  );
  const bg = root.querySelector<HTMLElement>('.bg')!;
  const sub = root.querySelector<HTMLElement>('.count')!;
  const search = root.querySelector<HTMLInputElement>('input')!;
  const body = root.querySelector<HTMLElement>('.body')!;
  const status = root.querySelector<HTMLElement>('.status')!;

  const disposeWindow = setupWindow(root);
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    if (e.composedPath()[0] === search && search.value) return; // the search box clears itself first
    e.stopPropagation();
    shut();
  };
  function shut() {
    if (location.hash === openHash) history.replaceState(history.state, '', address(hashBefore));
    openHash = undefined;
    shutOpen = undefined;
    document.removeEventListener('keydown', onKey, true);
    disposeWindow();
    host.remove();
    document.documentElement.classList.remove('ir-scroll-lock');
  }
  shutOpen = shut;
  root.querySelector('.x')!.addEventListener('click', shut);
  bg.addEventListener('mousedown', (e) => e.target === bg && shut());
  document.addEventListener('keydown', onKey, true);
  document.documentElement.append(host);
  document.documentElement.classList.add('ir-scroll-lock');
  search.focus();

  void fetchCampusFamilies().then((all) => {
    if (!host.isConnected) return;
    if (all === 'auth') return void (status.textContent = 'Log in with 42 to see everyone’s families.');
    if (!all) return void (status.textContent = 'Couldn’t load the families right now. Try again in a bit.');

    const families = familiesOf(all)
      .map((f) => ({ f, size: f.people.size, mine: f.people.has(me) }))
      .sort((a, b) => Number(b.mine) - Number(a.mine) || b.size - a.size || a.f.login.localeCompare(b.f.login));
    const people = new Set(families.flatMap(({ f }) => [...f.people.keys()]));
    sub.textContent = `${families.length} families · ${people.size} people`;
    sub.title = `${people.size} people at your campus and their patrons`;
    if (!families.length) return void (status.textContent = 'No patronages here yet.');

    const avatars = new Map<string, string>();
    const grid = el('div', 'grid');
    const cards = families.map(({ f, size, mine }) => {
      const card = el('section', mine ? 'card mine' : 'card');
      const label = el('div', 'label');
      label.append(el('span', 'root', `${f.login}’s family`), el('span', 'count', `${size}`));
      const scroll = el('div', 'scroll');
      const tree = layout(f, { avatars });
      tree.nodes.get(me)?.classList.add('me');
      scroll.append(tree.canvas);
      dragToPan(scroll); // moves only this family, sideways; the list itself isn't dragged
      card.append(label, scroll);
      grid.append(card);
      return { card, logins: [...f.people.keys()], nodes: tree.nodes };
    });
    status.remove();
    body.append(grid);
    // Wide families scroll sideways: start on you if you're in it, else on its root.
    requestAnimationFrame(() => {
      for (const c of cards) {
        const scroll = c.card.querySelector<HTMLElement>('.scroll')!;
        if (scroll.scrollWidth <= scroll.clientWidth) continue;
        scroll.classList.add('pannable');
        const n = c.nodes.get(me) ?? c.nodes.get(c.logins[0])!;
        scroll.scrollLeft = n.offsetLeft + n.offsetWidth / 2 - scroll.clientWidth / 2;
      }
    });
    const empty = el('div', 'status', 'Nobody with that login here.');
    empty.hidden = true;
    body.append(empty);

    const filter = () => {
      const q = search.value.trim().toLowerCase();
      let shown = 0;
      for (const c of cards) {
        const hits = q ? c.logins.filter((l) => l.includes(q)) : [];
        c.card.hidden = !!q && !hits.length;
        if (!c.card.hidden) shown++;
        c.nodes.forEach((n, l) => n.classList.toggle('hit', hits.includes(l)));
      }
      empty.hidden = shown > 0;
    };
    search.addEventListener('input', filter);
    // Enter: bring the first match into view.
    search.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const hit = root.querySelector<HTMLElement>('.card:not([hidden]) .node.hit');
      hit?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
      hit?.focus({ preventScroll: true });
    });
    if (search.value) filter();
  });
}

const CSS = `
/* The trees inside the shared window (clusters.css): the page's neutral dark. */
.win { --tree-bg: var(--ir-surface-2); container-type: inline-size; }
header { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 8px; flex-shrink: 0; }
.tools { display: flex; align-items: center; justify-content: flex-end; gap: 10px; min-width: 0; }
.count { color: var(--ir-faint); font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tools input {
  width: 180px; height: 30px; padding: 0 10px; box-sizing: border-box;
  border: 1px solid rgba(var(--ir-ink), 0.14); border-radius: 8px; background: rgba(var(--ir-ink), 0.04);
  color: var(--ir-text); font: inherit; font-size: 14px; outline: none;
}
.tools input:focus { border-color: var(--ir-accent); }
.tools input::placeholder { color: var(--ir-faint); }
@container (max-width: 560px) { .count { display: none; } }
.body {
  overflow: auto; padding: 18px 20px 24px; font-size: 14px; line-height: 1.4;
  scrollbar-width: thin; scrollbar-color: rgba(var(--ir-ink), 0.15) transparent;
}
.grid { display: flex; flex-wrap: wrap; gap: 14px; align-items: flex-start; }
.card {
  flex: 0 1 auto; max-width: 100%; box-sizing: border-box; background: var(--tree-bg);
  border: 1px solid rgba(var(--ir-ink), 0.08); border-radius: 14px; padding: 10px 6px 6px;
  box-shadow: inset 0 1px 0 rgba(var(--ir-ink), 0.05);
}
.card[hidden] { display: none; }
.card.mine { border-color: rgba(var(--ir-accent-rgb), 0.45); }
.label { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; padding: 0 10px 4px; }
.root { font-size: 12px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: rgba(var(--ir-ink-text), 0.45); }
.count { font-size: 12px; color: rgba(var(--ir-ink-text), 0.45); }
.scroll { overflow-x: auto; scrollbar-width: thin; scrollbar-color: rgba(var(--ir-ink), 0.15) transparent; }
.scroll.pannable { cursor: grab; }
.scroll.dragging { cursor: grabbing; user-select: none; }
.node.me .avatar { box-shadow: 0 0 0 2px var(--tree-bg), 0 0 0 4px var(--ir-accent); }
.node.me .login { color: var(--ir-accent); font-weight: 600; }
.node.hit .avatar { box-shadow: 0 0 0 2px var(--tree-bg), 0 0 0 4px #f5c451, 0 0 18px rgba(245, 196, 81, 0.35); }
.node.hit .login { color: #f5c451; font-weight: 600; }
.status { color: rgba(var(--ir-ink-text), 0.62); padding: 40px 0; text-align: center; }
.status[hidden] { display: none; }
:focus-visible { outline: 2px solid var(--ir-accent); outline-offset: 2px; }
`;
