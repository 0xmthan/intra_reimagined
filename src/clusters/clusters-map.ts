// What our Clusters window shows: every floor's map, with who sits where. The list of floors comes
// from meta's clusters page, the maps (SVG) from 42's CDN, and who's logged in from clusters.json,
// all as meta's page itself does it. The seats are asked for again every two minutes while it's open.
import { parsePage, readIntra } from '../core/intra-page';
import { myLogin } from '../core/me';
import { attachZoom, showSeat } from './clusters-zoom';

const META = 'https://meta.intra.42.fr';
const PROFILE = 'https://profile.intra.42.fr';
const CDN = 'https://cdn.intra.42.fr/';
const NO_PHOTO = `${PROFILE}/images/default.png`;
const REFRESH = 2 * 60_000;
const XLINK = 'http://www.w3.org/1999/xlink';

type Location = { host: string; login: string; end_at: string | null; cdn_uri: string | null; campus_id: number };

/** A floor's map, without anything in it that could run. */
async function loadMap(url: string): Promise<Element | undefined> {
  const svg = new DOMParser().parseFromString(await readIntra(url), 'image/svg+xml').documentElement;
  if (svg.localName !== 'svg') return undefined;
  svg.querySelectorAll('script, foreignObject, iframe, a, animate, set').forEach((e) => e.remove());
  for (const e of [svg, ...svg.querySelectorAll('*')]) {
    for (const a of [...e.attributes]) {
      const link = a.localName === 'href' && a.value !== '' && !a.value.startsWith('#') && !a.value.startsWith(CDN);
      if (/^on/i.test(a.name) || link) e.removeAttributeNode(a);
    }
  }
  return document.importNode(svg, true);
}

/** Puts everyone on their seat, and empties the seats people left. */
function seatPeople(root: HTMLElement, people: Location[], campus: string) {
  const me = myLogin();
  const taken = new Map(people.filter((p) => !p.end_at && String(p.campus_id) === campus).map((p) => [p.host.replace(/[. =]/g, ''), p]));
  root.querySelectorAll('.map-container svg image[id]').forEach((image) => {
    const p = taken.get(image.id);
    const rect = image.closest('svg')!.querySelector(`rect[id="${CSS.escape(image.id)}"]`);
    if (!rect) return;
    rect.classList.toggle('used', !!p);
    for (const e of [rect, image]) e.classList.toggle('my-location', !!p && p.login === me);
    if (p) {
      image.setAttributeNS(XLINK, 'xlink:href', p.cdn_uri?.startsWith(CDN) ? p.cdn_uri : NO_PHOTO);
      image.setAttribute('data-tooltip-login', p.login); // our student card on hover (user-tooltip.ts)
      image.setAttribute('data-tooltip-url', PROFILE);
    } else {
      image.setAttributeNS(XLINK, 'xlink:href', '');
      image.removeAttribute('data-tooltip-login');
      image.removeAttribute('data-tooltip-url');
    }
  });
}

const loadPeople = async () => JSON.parse(await readIntra(`${META}/clusters.json`)) as Location[];

export async function renderClusters(body: HTMLElement, seat?: string) {
  const [html, people] = await Promise.all([readIntra(`${META}/clusters`), loadPeople()]);
  const page = parsePage(html);
  const campus = page.querySelector<HTMLElement>('#cluster-map')?.dataset.campusId ?? '';
  const floors = [...page.querySelectorAll<HTMLElement>('.map-container[data-image]')]
    .map((m) => ({ name: m.dataset.floor?.trim() || 'Floor', image: m.dataset.image! }))
    .filter((f) => f.image.startsWith(CDN));
  if (!floors.length) throw new Error('no maps');

  const root = document.createElement('div');
  root.className = 'ir-panel-map';
  const tabs = document.createElement('div');
  tabs.className = 'ir-panel-floors';
  tabs.setAttribute('role', 'tablist');
  const panes = await Promise.all(
    floors.map(async (f) => {
      const pane = document.createElement('div');
      pane.className = 'tab-pane';
      pane.dataset.floor = f.name;
      const box = document.createElement('div');
      box.className = 'map-container';
      const map = await loadMap(f.image).catch(() => undefined);
      box.append(map ?? "This floor's map couldn't be loaded.");
      pane.append(box);
      return pane;
    }),
  );
  const buttons = floors.map((f, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.textContent = f.name;
    b.addEventListener('click', () => show(panes[i]));
    return b;
  });
  const show = (pane: HTMLElement) =>
    panes.forEach((p, i) => {
      p.classList.toggle('active', p === pane);
      buttons[i].setAttribute('aria-selected', String(p === pane));
    });
  tabs.append(...buttons);
  root.append(tabs, ...panes);
  show(panes[0]);
  seatPeople(root, people, campus);

  // A click on someone opens their profile (after a drag, attachZoom swallows it).
  const open = (e: MouseEvent) => {
    const login = (e.target as Element).closest?.('image[data-tooltip-login]')?.getAttribute('data-tooltip-login');
    if (!login) return;
    const url = `${PROFILE}/users/${encodeURIComponent(login)}`;
    if (e.button === 1 || e.metaKey || e.ctrlKey || e.shiftKey) window.open(url, '_blank', 'noopener');
    else if (e.button === 0) location.href = url;
  };
  root.addEventListener('click', open);
  root.addEventListener('auxclick', open);

  if (!body.isConnected) return; // closed meanwhile
  body.append(root);
  root.querySelectorAll<HTMLElement>('.map-container').forEach(attachZoom);
  if (seat) showSeat(root, seat, show);

  const timer = setInterval(() => {
    if (!root.isConnected) return clearInterval(timer);
    if (!document.hidden) loadPeople().then((p) => seatPeople(root, p, campus), () => {});
  }, REFRESH);
}
