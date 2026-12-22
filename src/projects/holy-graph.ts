// The Holy Graph (projects.intra.42.fr/projects/graph): what a project gives and asks for, without
// leaving the graph. Under each name: its XP, and solo or how many people. Pointing at a project opens
// a small card with its language, a one-sentence summary and its XP with and without the bonus; the box
// that opens on a click gets the same.
// Intra already loads the XP with the graph (project_data.json's `difficulty`) but never shows it; the
// rest is in holy-graph-info.ts. Only a team's size we don't have is asked for, on the project you stop
// on (team-size.ts).
// The graph is one canvas (paper.js): we wrap intra's own draw_label (window.Graph) and add one more
// text next to the name, which then moves and zooms with the rest. The card finds the project under the
// pointer by the positions noted while drawing.

import { projectInfo } from './holy-graph-info';
import { askTeamSize, knownTeamSize } from './team-size';

/** A project on the page's graph (window.Graph.data.projects): only what we read. */
interface GraphProject {
  slug: string;
  name: string;
  kind: string;
  state: string;
  final_mark: number | null;
  difficulty: number | null;
  $box?: GraphBox;
}

interface GraphBox {
  bounds: { width: number; height: number; center: { x: number; y: number } };
  project: { activeLayer: { lastChild?: GraphText }; view: GraphView };
}

/** What the canvas shows: the graph's point in its middle, and how far it's zoomed. */
interface GraphView {
  center: { x: number; y: number };
  viewSize: { width: number; height: number };
  zoom: number;
}

/** paper.js's PointText. */
interface GraphText {
  content?: string;
  fontSize: number;
  leading: number;
  fillColor: unknown;
  position: { x: number; y: number };
  matrix: { reset(): void };
  clone(): GraphText;
}

interface PageGraph {
  data?: { projects?: GraphProject[] };
  project?: { draw_label?: (project: GraphProject) => void };
}

/** Where a project is on the graph. */
interface Spot {
  project: GraphProject;
  x: number;
  y: number;
  halfWidth: number;
  halfHeight: number;
  label?: GraphText;
}

// Firefox: our script sees the page's objects through a filter (Xrays). wrappedJSObject is the page's
// own window, exportFunction makes a function of ours callable from it.
declare const exportFunction: (<F>(fn: F, target: object) => F) | undefined;
declare const XPCNativeWrapper: { unwrap<T>(o: T): T } | undefined;

/** How long the pointer stays on a project before we ask intra for its team's size. */
const ASK_DELAY = 300;

/** The most a project can be marked, with its whole bonus. */
const BONUS_MARK = 125;

const xpAt = (project: GraphProject, mark: number) => Math.floor(((project.difficulty ?? 0) * mark) / 100);
const short = (n: number) => (n < 1000 ? `${n} XP` : `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k XP`);
const infoOf = (project: GraphProject) => projectInfo(project.slug, knownTeamSize(project.slug));
const isExam = (project: GraphProject) => /exam/.test(project.kind) || /exam-rank/.test(project.slug);

let spots: Spot[] = [];
let spotsOf: GraphProject[] | undefined; // the project list they're from: another cursus brings another
let view: GraphView | undefined;

export function addHolyGraphInfo() {
  const canvas = document.querySelector<HTMLCanvasElement>('canvas.graph-canvas');
  if (location.hostname !== 'projects.intra.42.fr' || !canvas) return;
  const page = (window as unknown as { wrappedJSObject?: { Graph?: PageGraph } }).wrappedJSObject;
  const graph = page?.Graph;
  if (!graph) return;
  labelProjects(page, graph);
  describeProjects(graph);
  showCards(canvas);
}

/** The text under each name, whenever intra draws the graph (first load, another cursus). */
function labelProjects(page: object, graph: PageGraph) {
  const draw = graph.project?.draw_label;
  if (!draw || typeof exportFunction !== 'function' || typeof XPCNativeWrapper === 'undefined') return;
  graph.project!.draw_label = exportFunction((arg: GraphProject) => {
    const project = XPCNativeWrapper!.unwrap(arg);
    draw.call(graph.project, project);
    try {
      const spot = noteSpot(project, graph);
      if (spot) spot.label = addLabel(project);
    } catch (e) {
      console.warn('Intra Reimagined: holy graph', e); // the graph itself is drawn either way
    }
  }, page);
  // Drawn before we got here: have intra draw it again.
  if (graph.data?.projects) document.querySelector('#graph_cursus')?.dispatchEvent(new Event('change'));
}

function noteSpot(project: GraphProject, graph: PageGraph) {
  if (graph.data?.projects !== spotsOf) {
    spotsOf = graph.data?.projects;
    spots = [];
  }
  if (!project.$box) return undefined;
  const { width, height, center } = project.$box.bounds;
  view = project.$box.project.view;
  const spot: Spot = { project, x: center.x, y: center.y, halfWidth: width / 2, halfHeight: height / 2 };
  spots.push(spot);
  return spot;
}

const labelLines = (project: GraphProject) =>
  [project.difficulty ? short(project.difficulty) : '', infoOf(project)?.shortTeam].filter(Boolean);

function addLabel(project: GraphProject): GraphText | undefined {
  const box = project.$box;
  const name = box?.project.activeLayer.lastChild; // what draw_label has just added
  if (!box || !name || name.content !== project.name || isExam(project)) return undefined;
  const lines = labelLines(project);
  if (!lines.length) return undefined;
  const { height, center } = box.bounds;
  const size = Math.min(15, height * 0.18);
  const label = name.clone(); // its font, color and centering
  label.matrix.reset(); // the name is shrunk to fit its circle; this isn't
  label.content = lines.join('\n');
  label.fontSize = size;
  label.leading = size * 1.15;
  if (project.state === 'unavailable') label.fillColor = '#a9acb3'; // intra's gray is hard to read, and these are the ones to plan
  name.position.y = center.y - size * 0.55 * lines.length;
  label.position.x = center.x;
  label.position.y = center.y + size * (lines.length === 1 ? 0.85 : 0.95);
  return label;
}

/** A team whose size we don't have: asks intra, writes it on the graph, then calls `show`. */
async function completeTeam(project: GraphProject, show: () => void) {
  if (!infoOf(project)?.sizeMissing || !(await askTeamSize(project.slug))) return;
  for (const spot of spots) if (spot.project.slug === project.slug && spot.label) spot.label.content = labelLines(project).join('\n');
  show();
}

/** The card over the project you point at (under it, where there's no room), like a student's card. */
function showCards(canvas: HTMLCanvasElement) {
  const card = document.createElement('div');
  card.id = 'ir-graph-card';
  card.className = 'ir-graph-panel';
  document.body.append(card);
  let current: Spot | undefined;
  let timer: number | undefined;
  const hide = () => {
    clearTimeout(timer);
    current = undefined;
    card.classList.remove('on');
  };
  canvas.addEventListener('pointermove', (e) => {
    const spot = e.buttons || e.pointerType === 'touch' ? undefined : spotAt(e.offsetX, e.offsetY);
    if (spot === current) return;
    hide();
    current = spot;
    if (!spot || isOpen(spot.project)) return;
    const show = () => {
      if (current !== spot) return; // moved on while intra was answering
      card.replaceChildren(el('div', 'ir-graph-top', el('strong', '', spot.project.name), stateChip(spot.project)), infoBlock(spot.project));
      placeCard(card, canvas, spot);
      card.classList.add('on');
    };
    show();
    timer = window.setTimeout(() => void completeTeam(spot.project, show), ASK_DELAY);
  });
  for (const type of ['pointerleave', 'pointerdown', 'wheel']) canvas.addEventListener(type, hide, { passive: true });
}

function placeCard(card: HTMLElement, canvas: HTMLCanvasElement, spot: Spot) {
  const { center, viewSize, zoom } = view!;
  const { left, top } = canvas.getBoundingClientRect();
  const x = left + viewSize.width / 2 + (spot.x - center.x) * zoom;
  const y = top + viewSize.height / 2 + (spot.y - center.y) * zoom;
  const reach = spot.halfHeight * zoom + 12;
  const { offsetWidth: w, offsetHeight: h } = card;
  const below = y - reach - h < 8;
  // Zoomed in so far that neither side has room, it stays inside the window.
  const cardTop = Math.max(8, Math.min(below ? y + reach : y - reach - h, innerHeight - h - 8));
  card.style.left = `${Math.max(8, Math.min(x - w / 2, innerWidth - w - 8))}px`;
  card.style.top = `${cardTop}px`;
  card.classList.toggle('below', below);
}

/** Its box is open, and says the same. */
function isOpen(project: GraphProject) {
  const box = document.querySelector<HTMLElement>('#graph_description');
  return !!box?.offsetWidth && slugIn(box) === project.slug;
}

const slugIn = (box: HTMLElement) => box.querySelector<HTMLAnchorElement>('.header a[href*="/projects/"]')?.pathname.split('/')[2];

function spotAt(offsetX: number, offsetY: number): Spot | undefined {
  if (!view) return undefined;
  const { center, viewSize, zoom } = view;
  const x = center.x + (offsetX - viewSize.width / 2) / zoom;
  const y = center.y + (offsetY - viewSize.height / 2) / zoom;
  return spots.find((s) => {
    const dx = Math.abs(x - s.x);
    const dy = Math.abs(y - s.y);
    const round = Math.abs(s.halfWidth - s.halfHeight) < 1;
    return round ? dx * dx + dy * dy <= s.halfWidth * s.halfWidth : dx <= s.halfWidth && dy <= s.halfHeight;
  });
}

/** The box about the clicked project: intra fills it from a template each time it opens. */
function describeProjects(graph: PageGraph) {
  const box = document.querySelector<HTMLElement>('#graph_description');
  if (!box) return;
  box.classList.add('ir-graph-panel');
  new MutationObserver(() => {
    const header = box.querySelector('.header');
    if (!header || box.querySelector('.ir-graph-info')) return;
    const slug = slugIn(box);
    // A plain loop: the page's own array methods can't call a function of ours.
    for (const project of graph.data?.projects ?? []) {
      if (project.slug !== slug) continue;
      const block = infoBlock(project);
      header.after(block);
      // Does nothing once another project's box has replaced it.
      void completeTeam(project, () => block.replaceWith(infoBlock(project)));
      return;
    }
  }).observe(box, { childList: true });
}

function el(tag: string, className: string, ...children: (Node | string)[]) {
  const e = document.createElement(tag);
  e.className = className;
  e.append(...children);
  return e;
}

const STATES: Record<string, string> = {
  done: 'Done',
  fail: 'Failed',
  in_progress: 'In progress',
  available: 'Available',
  not_recommended: 'Not recommended',
  unavailable: 'Unavailable',
};

function stateChip({ state, final_mark: mark }: GraphProject) {
  const marked = (state === 'done' || state === 'fail') && mark !== null;
  return el('span', `ir-graph-state ${state}`, marked ? `${STATES[state]} · ${mark}` : (STATES[state] ?? state));
}

/** Team and language, what it asks for, and its XP: in the card and in the box. */
function infoBlock(project: GraphProject) {
  const block = el('div', 'ir-graph-info');
  const info = infoOf(project);
  if (info) {
    const chips = el('div', 'ir-graph-chips');
    if (info.team) chips.append(el('span', info.team === 'Solo' ? '' : 'team', info.team));
    if (info.language) chips.append(el('span', '', info.language));
    if (chips.childElementCount) block.append(chips);
    block.append(el('p', '', info.about));
  }
  if (project.difficulty) block.append(xpTiles(project));
  return block;
}

function xpTiles(project: GraphProject) {
  const { state, final_mark: mark } = project;
  const tile = (label: string, at: number, className = '') =>
    el('div', className, el('dt', '', `${label} · ${at}`), el('dd', '', xpAt(project, at).toLocaleString('en-US'), el('small', '', ' XP')));
  const tiles = el('dl', 'ir-graph-xp', tile('No bonus', 100));
  if (!isExam(project)) tiles.append(tile('Bonus', BONUS_MARK));
  if (state === 'done' && mark !== null) tiles.append(tile('Yours', mark, 'yours'));
  return tiles;
}
