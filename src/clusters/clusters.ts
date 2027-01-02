// Clusters: a sidebar icon that opens the clusters map in a window over the current page, with a
// button to open intra's own page. The window (openPanel) shows other things too: Manage slots,
// achievements (slots.ts) and the shop (shop.ts). What's in it is always drawn by us from intra's
// data, never intra's page in a frame: those pages refuse to be framed.
import css from './clusters.css?inline';
import { setHTML } from '../core/html';
import { renderClusters } from './clusters-map';
import { MAXIMIZE_BUTTON, setupWindow } from '../ui/window-frame';

export const CLUSTERS_URL = 'https://meta.intra.42.fr/clusters';
const BUTTON_ID = 'ir-clusters-button';
const HOST_ID = 'ir-clusters';

const ICON = {
  map: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4 3 6.5v13.5L9 17.5l6 2.5 6-2.5V4l-6 2.5L9 4Z"/><path d="M9 4v13.5M15 6.5V20"/></svg>',
  expand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
};

/** Adds the Clusters icon to intra's main sidebar, right after Projects. */
export function addClustersButton() {
  const list = document.querySelector('.main-left-navbar > div') ?? document.querySelector('.main-left-navbar');
  if (!list || document.getElementById(BUTTON_ID)) return;
  const li = document.createElement('li');
  li.id = BUTTON_ID;
  const here = location.origin + location.pathname.replace(/\/$/, '') === CLUSTERS_URL;
  setHTML(li, `<a class="${here ? 'active' : 'inactive'}" href="${CLUSTERS_URL}" aria-label="Clusters">${ICON.map}<span class="visible-overlay"> Clusters </span></a>`);
  // On the map, intra marks Meta as the current page (it's on meta's site): it's Clusters here.
  if (here) list.querySelector('a.active[href="https://meta.intra.42.fr"]')?.classList.replace('active', 'inactive');
  const projects = [...list.querySelectorAll(':scope > li')].find((l) => l.querySelector('a[href^="https://projects.intra.42.fr"]'));
  list.insertBefore(li, projects?.nextSibling ?? null);
  li.querySelector('a')!.addEventListener('click', (e) => {
    if (here || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // on the map already, or a new tab: let it be
    e.preventDefault();
    openClusters();
  });
  // #clusters (or #clusters/<seat>) in the address reopens the window.
  if (!here) bindPopupHash(/^#clusters(?:\/([a-z0-9]{2,20}))?$/i, (m) => openClusters(m[1]));
}

/**
 * A window that's kept in the address (Panel.hash): when the address matches `pattern` (on
 * load, a refresh, a shared link, Forward) `open` opens it; when it stops matching (Back) it closes.
 * Opened with another match (another seat, someone else's achievements): that one replaces it.
 */
export function bindPopupHash(pattern: RegExp, open: (m: RegExpExecArray) => void) {
  const sync = () => {
    const m = pattern.exec(location.hash);
    if (m) {
      if (openHash === location.hash) return; // already showing it
      if (host) close(); // another window (or another of these) makes way
      open(m);
    } else if (openHash && pattern.test(openHash)) close();
  };
  window.addEventListener('hashchange', sync);
  sync();
}

let host: HTMLElement | undefined;
let onKey: ((e: KeyboardEvent) => void) | undefined;
let onClose: (() => void) | undefined;
let disposeWindow: (() => void) | undefined;
let openHash: string | undefined; // the open window's place in the address, if it has one
let hashBefore = ''; // put back on closing

// Not location.hash = …: that would fire hashchange, which the settings page listens to as well.
const address = (hash: string) => location.pathname + location.search + hash;

function close() {
  if (openHash && location.hash === openHash) history.replaceState(history.state, '', address(hashBefore));
  openHash = undefined;
  disposeWindow?.();
  disposeWindow = undefined;
  host?.remove();
  host = undefined;
  if (onKey) document.removeEventListener('keydown', onKey, true);
  document.documentElement.classList.remove('ir-scroll-lock');
  const done = onClose;
  onClose = undefined;
  done?.();
}

export type PanelControls = {
  setUrl: (url: string) => void;
  setHash: (hash: string) => void;
  close: () => void;
};

export type Panel = {
  /** Intra's own page for this, behind the window's "Open as a page" button. */
  url: string;
  title: string;
  icon: string;
  /** Optional class(es) added to the host and `.window-frame` for custom sizing. */
  className?: string;
  /** Fills the window; it says it's loading until this is done. */
  render: (body: HTMLElement, controls: PanelControls) => Promise<void> | void;
  /** Put in the address while the window is open (e.g. "#clusters"), so a refresh reopens it. */
  hash?: string;
  onClose?: () => void;
};

/** A window over the current page. */
export function openPanel(o: Panel) {
  if (host) return;
  if (o.hash) {
    openHash = o.hash;
    hashBefore = location.hash === o.hash ? '' : location.hash;
    if (location.hash !== o.hash) history.pushState(history.state, '', address(o.hash));
  }
  const myHost = document.createElement('div');
  host = myHost;
  myHost.id = HOST_ID;
  onClose = o.onClose;
  const root = myHost.attachShadow({ mode: 'open' });
  setHTML(
    root,
    `<style>${css}</style>
     <div class="bg">
       <div class="window-frame">
         <section class="win" role="dialog">
           <header>
             <h2>${o.icon} <span class="t"></span></h2>
             <div class="btns">
               <a class="btn open" title="Open as a page">${ICON.expand}</a>
               ${MAXIMIZE_BUTTON}
               <button class="btn x" title="Close (Esc)">✕</button>
             </div>
           </header>
           <div class="body">
             <div class="loading"></div>
             <slot></slot>
           </div>
         </section>
       </div>
     </div>`,
  );
  const frame = root.querySelector<HTMLElement>('.window-frame')!;
  if (o.className) {
    for (const cls of o.className.split(/\s+/).filter(Boolean)) {
      myHost.classList.add(cls);
      frame.classList.add(cls);
    }
  }
  root.querySelector('.win')!.setAttribute('aria-label', o.title);
  root.querySelector('.t')!.textContent = o.title;
  root.querySelector('.loading')!.textContent = `Loading ${o.title.toLowerCase()}…`;
  const openLink = root.querySelector<HTMLAnchorElement>('.open')!;
  openLink.href = o.url;
  const controls: PanelControls = {
    setUrl: (url) => {
      if (host === myHost) openLink.href = url;
    },
    setHash: (hash) => {
      if (host !== myHost) return;
      openHash = hash;
      if (location.hash !== hash) history.replaceState(history.state, '', address(hash));
    },
    close: () => {
      if (host === myHost) close();
    },
  };
  // The content is a child of the host, outside the shadow root: the page's styles (ours) reach it.
  const body = document.createElement('div');
  body.className = 'ir-panel-body';
  myHost.append(body);
  document.body.appendChild(myHost);
  document.documentElement.classList.add('ir-scroll-lock');

  const bg = root.querySelector<HTMLElement>('.bg')!;
  disposeWindow = setupWindow(root);
  const loading = root.querySelector('.loading')!;
  Promise.resolve()
    .then(() => o.render(body, controls))
    .then(
      () => loading.remove(),
      () => {
        body.replaceChildren();
        loading.textContent = `Couldn't load this. The button at the top opens intra's own page.`;
      },
    );

  root.querySelector('.x')!.addEventListener('click', close);
  bg.addEventListener('mousedown', (e) => e.target === bg && close());
  onKey = (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    close();
  };
  document.addEventListener('keydown', onKey, true);
}

const SEAT = /^[a-z0-9]{2,20}$/i;

/** The clusters map in our window; with `seat` (e.g. "k0m07s03"), on that floor, zoomed to it. */
export const openClusters = (seat?: string) => {
  const s = seat && SEAT.test(seat) ? seat.toLowerCase() : undefined;
  openPanel({
    url: CLUSTERS_URL,
    title: s ? `Clusters · ${s}` : 'Clusters',
    icon: ICON.map,
    render: (body) => renderClusters(body, s),
    hash: s ? `#clusters/${s}` : '#clusters',
  });
};
