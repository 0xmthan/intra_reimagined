// The Holy Graph (projects.intra.42.fr/projects/graph): what a project gives and asks for, without
// leaving the graph. On each project's edge: a tag with its XP, and one with three people (and how many
// it takes) if it's for a team. Pointing at a project opens
// a small card with its language, a one-sentence summary and its XP, at 100 and at your own mark; the box
// that opens on a click gets the same.
// Intra already loads the XP with the graph (project_data.json's `difficulty`) but never shows it; the
// rest is in holy-graph-info.ts. Only a team's size we don't have is asked for, on the project you stop
// on (team-size.ts).
// The graph is one canvas (paper.js): we wrap intra's own draw_label (window.Graph) to know what's drawn
// and where, then add the tags on a layer of their own, which moves and zooms with the rest. The card finds the project under the
// pointer by the positions noted while drawing. All of this runs in the page's own world (page.ts).

import { myLogin } from '../core/me';
import { projectInfo } from './holy-graph-info';
import { type Choice, HALF_WIDTH, MIDDLE, placeProjects, type PlacedProject } from './holy-graph-layout';
import { BEHIND, FRONT, pixelBox, pixelPath, pixelText } from './holy-graph-pixels';
import { reasonsAgainst, reasonsBlock } from './holy-graph-rules';
import { askTeamSize, knownTeamSize } from './team-size';

/** A project on the page's graph (window.Graph.data.projects): only what we read. */
interface GraphProject {
  slug: string;
  name: string;
  kind: string;
  state: string;
  final_mark: number | null;
  difficulty: number | null;
  /** "about 10 hours" */
  duration?: string | null;
  /** What intra asks for before you can take it, in a paragraph (holy-graph-rules.ts). */
  rules?: string | null;
  $box?: GraphBox;
}

/** The project's circle or rectangle (paper.js's Path). */
interface GraphBox {
  bounds: { width: number; height: number; center: { x: number; y: number } };
  layer: GraphLayer;
  strokeWidth: number;
  strokeColor: GraphColor | null;
  fillColor: GraphColor | null;
  project: { activeLayer: GraphLayer & { lastChild?: GraphText }; view: GraphView; _scope: Paper };
}

/** paper.js's Color: `gray` is how light it is, 0 to 1. */
interface GraphColor {
  gray: number;
  toCSS(hex: boolean): string;
}

interface GraphItem {
  remove(): void;
  isInserted(): boolean;
}

interface GraphLayer extends GraphItem {
  activate(): void;
  addChild(item: GraphItem): void;
  insertBelow(item: GraphItem): void;
}

interface PathOptions {
  pathData: string;
  fillColor?: string;
  opacity?: number;
  strokeColor?: string;
  strokeWidth?: number;
  strokeCap?: string;
}

/** What we use of paper.js, which intra keeps to itself: its items know it. */
interface Paper {
  Layer: new () => GraphLayer;
  Group: new (children: GraphItem[]) => GraphItem;
  CompoundPath: new (options: PathOptions) => GraphItem;
}

/** What the canvas shows: the graph's point in its middle, and how far it's zoomed. */
interface GraphView {
  update(force: boolean): void;
  center: { x: number; y: number };
  viewSize: { width: number; height: number };
  zoom: number;
}

/** paper.js's PointText. */
interface GraphText {
  content?: string;
  fontSize: number;
  fontFamily: string;
  fontWeight: string | number;
  leading: number;
  fillColor: unknown;
  position: { x: number; y: number };
  matrix: { reset(): void };
  bounds: { width: number };
  scale(factor: number): void;
}

/** paper.js's Point. */
interface GraphPoint {
  x: number;
  y: number;
  add(offset: [number, number]): GraphPoint;
}

interface PageGraph {
  data?: { projects?: GraphProject[] };
  project?: { draw_label?: (project: GraphProject) => void };
  center_point?: GraphPoint;
  /** Puts the common core in its circles, before anything is drawn. */
  hack?: { hack_it?: (projects: PlacedProject[], cursus: number, ...rest: unknown[]) => void };
  zoom_handler?: { reset_zoom?: (center: GraphPoint) => void; zoom_in?: (factor: number) => void };
}

/** Where a project is on the graph. */
interface Spot {
  project: GraphProject;
  x: number;
  y: number;
  halfWidth: number;
  halfHeight: number;
  /** Its name, as intra drew it. */
  name?: GraphText;
  tags?: GraphItem;
  /** Its tags' colours: its outline's, before a selected layer turns that yellow, and one to write on it. */
  colors?: [color: string, onColor: string];
}

/** How long the pointer stays on a project before we ask intra for its team's size. */
const ASK_AY = 300;

/** Behind the tags and around them, whatever the project's colour. */
const DARK = '#0a1218';

/** From the middle of the band around the projects you do one of to its edge, and what's in it. */
const BAND = 68;
const DARK_BAND = '#0b2831';

/** How much closer than intra the graph starts: it still fits in the window, and fills more of it. */
const START_ZOOM = 1.8;
/** The same for the 42cursus, which our layout makes a bit taller. */
const LAYOUT_ZOOM = 1.7;

/** The 42cursus, the only one with circles. */
const CURSUS = 21;

const xpAt = (project: GraphProject, mark: number) => Math.floor(((project.difficulty ?? 0) * mark) / 100);
const short = (n: number) => (n < 1000 ? `${n} XP` : `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k XP`);
const infoOf = (project: GraphProject) => projectInfo(project.slug, knownTeamSize(project.slug));
/** Another student's graph is at ?login=<theirs>. */
function isMine() {
  const login = new URLSearchParams(location.search).get('login');
  return !login || login === myLogin();
}

const isExam = (project: GraphProject) => /exam/.test(project.kind) || /exam-rank/.test(project.slug);

let spots: Spot[] = [];
let spotsOf: GraphProject[] | undefined; // the project list they're from: another cursus brings another
let view: GraphView | undefined;
let tagLayer: GraphLayer | undefined;
let choices: Choice[] = [];
let choiceLayer: GraphLayer | undefined;
let undecorated: Spot[] = []; // drawn by intra, not by us yet

export function addHolyGraphInfo() {
  const canvas = document.querySelector<HTMLCanvasElement>('canvas.graph-canvas');
  if (location.hostname !== 'projects.intra.42.fr' || !canvas) return;
  const graph = (window as unknown as { Graph?: PageGraph }).Graph;
  if (!graph) return;
  // Measured before our styles changed its size (holy-graph.css): have it measured again.
  const { width, height, clientWidth, clientHeight } = canvas;
  if (Math.abs(height / devicePixelRatio - clientHeight) > 1 || Math.abs(width / devicePixelRatio - clientWidth) > 1) window.dispatchEvent(new Event('resize'));
  layOut(graph);
  startCloser(graph); // these two before labelProjects, which can have the graph drawn again
  labelProjects(graph);
  describeProjects(graph);
  showCards(canvas);
}

/** Intra starts as far out as it lets you zoom, with the graph small in the middle. */
function startCloser(graph: PageGraph) {
  const zoom = graph.zoom_handler;
  const reset = zoom?.reset_zoom;
  if (!zoom?.zoom_in || !reset) return;
  zoom.reset_zoom = (center) => {
    reset.call(zoom, isLaidOut() ? center.add([0, MIDDLE]) : center);
    zoom.zoom_in!(startZoom());
  };
}

/** The cursus being shown is the one we lay out. */
const isLaidOut = () => document.querySelector<HTMLSelectElement>('#graph_cursus')?.value === String(CURSUS);

function startZoom() {
  const canvas = document.querySelector<HTMLCanvasElement>('canvas.graph-canvas');
  if (!canvas || !isLaidOut()) return START_ZOOM;
  // Intra fits 6000 in the height. Where the branches don't fit in the width, closer is better than whole on a phone.
  const wide = (canvas.clientWidth / canvas.clientHeight) * (6000 / (2 * HALF_WIDTH));
  return wide < 1 ? LAYOUT_ZOOM : Math.min(LAYOUT_ZOOM, wide);
}

/** Our places for the projects around the circles (holy-graph-layout.ts), once intra has filled those. */
function layOut(graph: PageGraph) {
  const { hack, center_point: center } = graph;
  const fill = hack?.hack_it;
  if (!hack || !fill || !center) return;
  hack.hack_it = (projects, cursus, ...rest) => {
    fill.call(hack, projects, cursus, ...rest);
    choices = Number(cursus) === CURSUS ? placeProjects(projects, center) : [];
    choiceLayer?.remove();
    choiceLayer = undefined;
  };
}

/** Our part of each project, whenever intra draws the graph (first load, another cursus). */
function labelProjects(graph: PageGraph) {
  const draw = graph.project?.draw_label;
  if (!draw) return;
  graph.project!.draw_label = (project) => {
    draw.call(graph.project, project);
    try {
      noteSpot(project, graph);
    } catch (e) {
      console.warn('Intra Reimagined: holy graph', e); // the graph itself is drawn either way
    }
  };
  // Drawn before we got here: have intra draw it again.
  if (graph.data?.projects) document.querySelector('#graph_cursus')?.dispatchEvent(new Event('change'));
}

function noteSpot(project: GraphProject, graph: PageGraph) {
  if (graph.data?.projects !== spotsOf) {
    spotsOf = graph.data?.projects;
    spots = [];
    undecorated = [];
    tagLayer?.remove();
    tagLayer = undefined;
  }
  if (!project.$box) return;
  const { width, height, center } = project.$box.bounds;
  view = project.$box.project.view;
  const spot: Spot = { project, x: center.x, y: center.y, halfWidth: width / 2, halfHeight: height / 2 };
  const name = project.$box.project.activeLayer.lastChild; // what draw_label has just added
  if (name?.content === project.name) spot.name = name;
  // Drawn again: its old tags go.
  const before = spots.findIndex((s) => s.project === project);
  if (before >= 0) spots.splice(before, 1)[0].tags?.remove();
  spots.push(spot);
  // Once intra is done with all of them: their colours come after their names. Still before it shows.
  if (!undecorated.length) queueMicrotask(decorate);
  undecorated.push(spot);
}

function decorate() {
  const drawn = undecorated.splice(0);
  void refitWithFont(drawn);
  for (const spot of drawn) {
    try {
      enlargeName(spot);
      addTags(spot);
    } catch (e) {
      console.warn('Intra Reimagined: holy graph', e);
    }
  }
  try {
    if (!choiceLayer) drawChoices();
  } catch (e) {
    console.warn('Intra Reimagined: holy graph', e);
  }
}

/** Behind the projects you do one of: a band along their circle that holds them, tagged "PICK 1". */
function drawChoices() {
  for (const { slugs, center, radius, from, to } of choices) {
    const group = spots.filter((s) => slugs.includes(s.project.slug));
    if (group.length < 2) continue;
    const box = group[0].project.$box!;
    const paper = box.project._scope;
    const active = box.project.activeLayer;
    if (!choiceLayer) {
      choiceLayer = new paper.Layer();
      choiceLayer.insertBelow(box.layer); // over the circles, under the projects
    }
    choiceLayer.activate();
    // Of the one that's furthest: done, or that you can take.
    const color = (group.find((s) => /done|in_progress/.test(s.project.state)) ?? group.find((s) => s.project.state === 'available') ?? group[0]).colors?.[0] ?? '#ffffff';
    const at = (angle: number, r = radius) => [center.x + r * Math.cos(angle), center.y + r * Math.sin(angle)] as const;
    const pathData = `M${at(from).join(' ')}A${radius} ${radius} 0 0 1 ${at(to).join(' ')}`;
    for (const [strokeColor, strokeWidth] of [[color, 2 * BAND], [DARK_BAND, 2 * BAND - 8]] as const) {
      new paper.CompoundPath({ pathData, strokeColor, strokeWidth, strokeCap: 'round' });
    }
    const u = 1.7;
    const text = pixelText('PICK 1');
    const w = (text[0].length + 6) * u;
    const h = 9 * u;
    // On its outer edge, away from the other tags, between the first two.
    const [x, y] = at(from + (to - from) / (slugs.length - 1) / 2, radius + BAND);
    new paper.CompoundPath({ pathData: pixelBox(x - w / 2 - u, y - h / 2 - u, w + 2 * u, h + 2 * u, u), fillColor: color });
    new paper.CompoundPath({ pathData: pixelBox(x - w / 2, y - h / 2, w, h, u), fillColor: DARK });
    new paper.CompoundPath({ pathData: pixelPath(text, x - w / 2 + 3 * u, y - h / 2 + 2 * u, u), fillColor: '#ffffff' });
    active.activate();
  }
}

/** Intra may draw the names before their font has loaded: they're in another one then, and fitted to it. */
async function refitWithFont(drawn: Spot[]) {
  const name = drawn.find((s) => s.name)?.name;
  const font = name && `${name.fontWeight} 100px ${name.fontFamily}`;
  if (!font || document.fonts.check(font)) return;
  await document.fonts.load(font).catch(() => undefined);
  for (const spot of drawn) if (spots.includes(spot)) enlargeName(spot);
  view?.update(true);
}

const isRound = ({ halfWidth, halfHeight }: Spot) => Math.abs(halfWidth - halfHeight) < 1;

/** Intra writes the name on one line, however small that makes it: over up to three when it's bigger. */
function enlargeName(spot: Spot) {
  const { project, name, halfWidth: radius } = spot;
  const box = project.$box!;
  if (!name) return;
  if (project.state === 'unavailable') name.fillColor = '#b9bcc3'; // intra's gray is hard to read, and these are the ones to plan
  if (!isRound(spot)) {
    const room = (2 * radius - box.strokeWidth) * 0.88;
    if (name.bounds.width > room) name.scale(room / name.bounds.width);
    return;
  }
  // The outline is thick on the ones you can take, and can't be told from the inside on the finished ones.
  const outline = box.strokeColor?.toCSS(true) === box.fillColor?.toCSS(true) ? 0 : box.strokeWidth / 2;
  const { lines, size } = fitName(project.name, (radius - outline) * 0.86, radius * 0.48, name);
  name.matrix.reset(); // intra shrinks it to one line's width
  name.content = lines.join('\n');
  name.fontSize = size;
  name.leading = size * LINE;
  name.position.x = spot.x;
  name.position.y = spot.y + size * 0.1 - radius * 0.04; // paper.js leaves more room under a text; the XP is at the bottom
}

/** Lines of a name, one under the other. */
const LINE = 1.05;

const pen = document.createElement('canvas').getContext('2d')!;

/** The way to split a name, at its spaces, _ and -, that gives the biggest letters in a circle. */
function fitName(name: string, radius: number, max: number, font: GraphText) {
  pen.font = `${font.fontWeight} 100px ${font.fontFamily}`;
  const parts = name.match(/[^ _-]*[ _-]?/g)!.filter(Boolean);
  let best = { lines: [name], size: 0 };
  const tryLines = (from: number, lines: string[]) => {
    if (from < parts.length) {
      if (lines.length) tryLines(from + 1, [...lines.slice(0, -1), lines[lines.length - 1] + parts[from]]);
      if (lines.length < 3) tryLines(from + 1, [...lines, parts[from]]);
      return;
    }
    const trimmed = lines.map((l) => l.trim());
    // Each line's far corner touches the circle at most.
    const size = Math.min(max, ...trimmed.map((l, i) => {
      const fromMiddle = Math.abs(i - (lines.length - 1) / 2) * LINE + 0.36;
      return radius / Math.hypot(pen.measureText(l).width / 200, fromMiddle);
    }));
    if (size > best.size * 1.08 || (size > best.size && lines.length <= best.lines.length)) best = { lines: trimmed, size };
  };
  tryLines(0, []);
  return best;
}

/** On its edge: the XP at the bottom, and the people at the top right if it's for a team. */
function addTags(spot: Spot) {
  spot.tags?.remove();
  spot.tags = undefined;
  const { project, x, y, halfWidth, halfHeight } = spot;
  const box = project.$box!;
  if (isExam(project)) return;
  const paper = box.project._scope;
  const own = box.strokeColor ?? box.fillColor;
  const [color, onColor] = (spot.colors ??= [own?.toCSS(true) ?? '#ffffff', (own?.gray ?? 1) > 0.47 ? '#04181c' : '#ffffff']);
  const items: GraphItem[] = [];
  const add = (pathData: string, fillColor: string, opacity = 1) => items.push(new paper.CompoundPath({ pathData, fillColor, opacity }));
  const active = box.project.activeLayer;
  if (!tagLayer?.isInserted()) tagLayer = new paper.Layer(); // on top of the others
  tagLayer.activate();
  if (project.difficulty) {
    const u = 1.9 * Math.min(1.5, Math.max(0.88, halfHeight / 50));
    const text = pixelText(short(project.difficulty));
    const w = (text[0].length + 6) * u;
    const h = 9 * u;
    const left = x - w / 2;
    const top = y + halfHeight - h * 0.45;
    add(pixelBox(left - u, top - u, w + 2 * u, h + 2 * u, u), DARK);
    add(pixelBox(left, top, w, h, u), color);
    add(pixelPath(text, left + 3 * u, top + 2 * u, u), onColor);
  }
  const people = infoOf(project)?.people;
  if (people !== undefined) {
    const u = 1.7;
    const size = people ? pixelText(people) : [''];
    const w = (FRONT[0].length + 4 + (size[0].length && size[0].length + 3)) * u;
    const h = (FRONT.length + 4) * u;
    const [cornerX, cornerY] = isRound(spot) ? [halfWidth * 0.72, halfHeight * 0.72] : [halfWidth - 10, halfHeight];
    const left = x + cornerX - 12;
    const top = y - cornerY - h / 2;
    add(pixelBox(left - u, top - u, w + 2 * u, h + 2 * u, u), color);
    add(pixelBox(left, top, w, h, u), DARK);
    add(pixelPath(BEHIND, left + 2 * u, top + 2 * u, u), '#ffffff', 0.6);
    add(pixelPath(FRONT, left + 2 * u, top + 2 * u, u), '#ffffff');
    if (people) add(pixelPath(size, left + (FRONT[0].length + 5) * u, top + 3 * u, u), '#ffffff');
  }
  if (items.length) tagLayer.addChild((spot.tags = new paper.Group(items)));
  active.activate();
}

/** A team whose size we don't have: asks intra, writes it on the graph, then calls `show`. */
async function completeTeam(project: GraphProject, show: () => void) {
  if (!infoOf(project)?.sizeMissing || !(await askTeamSize(project.slug))) return;
  for (const spot of spots) if (spot.project.slug === project.slug) addTags(spot);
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
    timer = window.setTimeout(() => void completeTeam(spot.project, show), ASK_AY);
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
    return isRound(s) ? dx * dx + dy * dy <= s.halfWidth * s.halfWidth : dx <= s.halfWidth && dy <= s.halfHeight;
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
    for (const project of graph.data?.projects ?? []) {
      if (project.slug !== slug) continue;
      const block = infoBlock(project);
      header.after(block);
      header.querySelector('span')?.replaceWith(stateChip(project)); // intra's is empty without a mark
      // What intra says of the same: how long it takes first, and its paragraph of rules last.
      if (project.duration) box.querySelector('.content')?.classList.add('ir-graph-said');
      if (block.querySelector('.ir-graph-why')) box.querySelector('.content:last-child')?.classList.add('ir-graph-said');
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

/** Team, language and how long it takes, what it asks for, and its XP: in the card and in the box. */
function infoBlock(project: GraphProject) {
  const block = el('div', 'ir-graph-info');
  const info = infoOf(project);
  const chips = el('div', 'ir-graph-chips');
  if (info) {
    if (info.team) chips.append(el('span', info.team === 'Solo' ? '' : 'team', info.team));
    if (info.language) chips.append(el('span', '', info.language));
  }
  if (project.duration && !/ 0 /.test(project.duration)) chips.append(el('span', '', project.duration.replace(/^about /, '~')));
  if (chips.childElementCount) block.append(chips);
  if (info) block.append(el('p', '', info.about));
  if (project.difficulty) block.append(xpTiles(project));
  const reasons = reasonsAgainst(project, spotsOf ?? [], isMine());
  if (reasons) block.append(reasonsBlock(reasons));
  return block;
}

function xpTiles(project: GraphProject) {
  const { state, final_mark: mark } = project;
  const tile = (label: string, at: number, className = '') =>
    el('div', className, el('dt', '', `${label} · ${at}`), el('dd', '', xpAt(project, at).toLocaleString('en-US'), el('small', '', ' XP')));
  const tiles = el('dl', 'ir-graph-xp', tile('Base', 100));
  if (state === 'done' && mark !== null) tiles.append(tile(isMine() ? 'Yours' : 'Theirs', mark, 'yours'));
  return tiles;
}
