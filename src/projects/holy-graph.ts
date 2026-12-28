// The Holy Graph, drawn by us from intra's data (holy-graph-data.ts): in the window it shares with
// Milestones (milestones/milestones.ts), and on intra's own page for it, projects.intra.42.fr/projects/graph.
// On each project's edge: a tag with its XP, and one with three people (and how many it takes) if it's
// for a team. Pointing at a project opens a small card about it (holy-graph-card.ts); a click keeps the
// card open, with intra's description and a link to the project.
// It's one SVG that's only redrawn when it moves, where intra's canvas is redrawn all the time.
import { setHTML } from '../core/html';
import { myLogin, rememberedLogin } from '../core/me';
import { zoomPan } from '../milestones/milestones-zoom';
import { el, infoBlock, infoOf, stateChip, type Whose } from './holy-graph-card';
import { placeCore, type Circle } from './holy-graph-core';
import { CURSUS, GRAPH_PAGE, loadGraph, type GraphPage, type GraphProject, type Option } from './holy-graph-data';
import { placeProjects, type Choice } from './holy-graph-layout';
import { BEHIND, FRONT, pixelBox, pixelPath, pixelText } from './holy-graph-pixels';
import { askTeamSize } from './team-size';

/** How long the pointer stays on a project before we ask intra for its team's size. */
const ASK_AY = 300;
/** From the middle of the band around the projects you do one of to its edge. */
const BAND = 68;
/** Around everything, in the window. */
const MARGIN = 110;
const CENTER = { x: 3000, y: 3000 };
const FONT = "futura-pt, Futura, 'Trebuchet MS', system-ui, sans-serif";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const short = (n: number) => (n < 1000 ? `${n} XP` : `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k XP`);
const isExam = (project: GraphProject) => /exam/.test(project.kind) || /exam-rank/.test(project.slug);
const r1 = (n: number) => +n.toFixed(1);

/** The graph's address, for `login`'s (yours without one). */
export const graphUrl = (login?: string) => GRAPH_PAGE + (login ? `?login=${login}` : '');

/** Undefined for your own graph, whether or not the address says whose it is. */
export function otherLogin(login: string | null | undefined) {
  const l = login?.toLowerCase();
  return l && /^[a-z0-9-]{1,32}$/.test(l) && l !== (myLogin() ?? rememberedLogin()) ? l : undefined;
}

// ---------- shapes ----------

interface Shape {
  /** Half its size; the same for a circle. */
  w: number;
  h: number;
  /** Its corners'; none for a circle. */
  corner?: number;
}
const circle = (r: number): Shape => ({ w: r, h: r });
/** As big as intra draws them; 50 for the rest. */
const SHAPES: Record<string, Shape> = {
  inner_exam: { w: 60, h: 30, corner: 25 },
  inner_satellite: circle(35),
  inner_big: circle(75),
  rush: { w: 60, h: 30, corner: 25 },
  piscine: { w: 90, h: 30, corner: 6 },
  exam: circle(80),
  part_time: circle(150),
  big_project: circle(70),
  first_internship: circle(100),
  second_internship: circle(100),
};
const shapeOf = ({ kind }: GraphProject) => SHAPES[kind] ?? circle(50);
/** In the older cursuses, an internship is a circle around the projects before it, with its own project on it. */
const INTERNSHIPS: Record<string, number> = { first_internship: 1000, second_internship: 2200 };

const outline = (state: string) => (/^(done|available|not_recommended)$/.test(state) ? 10 : 3);

/** Lines of a name, one under the other. */
const LINE = 1.05;
const pen = document.createElement('canvas').getContext('2d')!;

/** The way to split a name, at its spaces, _ and -, that gives the biggest letters in a circle. */
function fitName(name: string, radius: number, max: number) {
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

function nameSVG(project: GraphProject, { w, h, corner }: Shape) {
  let lines = [project.name];
  let size: number;
  if (corner === undefined) {
    const edge = project.state === 'done' ? 0 : outline(project.state) / 2;
    ({ lines, size } = fitName(project.name, (w - edge) * 0.86, w * 0.48));
  } else size = Math.min(h * 0.75, ((2 * w - 10) * 0.88 * 100) / pen.measureText(project.name).width);
  const step = size * LINE;
  const first = size * 0.34 - ((lines.length - 1) / 2) * step - (corner === undefined ? w * 0.04 : 0);
  return `<text font-size="${r1(size)}">${lines.map((l, i) => `<tspan x="0" y="${r1(first + i * step)}">${esc(l)}</tspan>`).join('')}</text>`;
}

/** On its edge: the XP at the bottom, and the people at the top right if it's for a team. */
function tagsSVG(project: GraphProject, shape: Shape) {
  if (isExam(project)) return '';
  let out = '';
  const add = (d: string, cls: string) => (out += `<path class="${cls}" d="${d}"/>`);
  if (project.difficulty) {
    const u = 1.9 * Math.min(1.5, Math.max(0.88, shape.h / 50));
    const text = pixelText(short(project.difficulty));
    const w = (text[0].length + 6) * u;
    const h = 9 * u;
    const top = shape.h - h * 0.45;
    add(pixelBox(-w / 2 - u, top - u, w + 2 * u, h + 2 * u, u), 'back');
    add(pixelBox(-w / 2, top, w, h, u), 'own');
    add(pixelPath(text, -w / 2 + 3 * u, top + 2 * u, u), 'on');
  }
  const people = infoOf(project)?.people;
  if (people !== undefined) {
    const u = 1.7;
    const size = people ? pixelText(people) : [''];
    const w = (FRONT[0].length + 4 + (size[0].length && size[0].length + 3)) * u;
    const h = (FRONT.length + 4) * u;
    const [x, y] = shape.corner === undefined ? [shape.w * 0.72, shape.h * 0.72] : [shape.w - 10, shape.h];
    const left = x - 12;
    const top = -y - h / 2;
    add(pixelBox(left - u, top - u, w + 2 * u, h + 2 * u, u), 'own');
    add(pixelBox(left, top, w, h, u), 'back');
    add(pixelPath(BEHIND, left + 2 * u, top + 2 * u, u), 'ink behind');
    add(pixelPath(FRONT, left + 2 * u, top + 2 * u, u), 'ink');
    if (people) add(pixelPath(size, left + (FRONT[0].length + 5) * u, top + 3 * u, u), 'ink');
  }
  return `<g class="tags">${out}</g>`;
}

function projectSVG(project: GraphProject) {
  const shape = shapeOf(project);
  const { w, h, corner } = shape;
  const box = corner === undefined ? `<circle class="box" r="${w}"/>` : `<rect class="box" x="${-w}" y="${-h}" width="${2 * w}" height="${2 * h}" rx="${corner}"/>`;
  return `<a class="pr s-${esc(project.state)}" href="https://projects.intra.42.fr/projects/${esc(encodeURIComponent(project.slug))}" data-id="${project.project_id}" aria-label="${esc(project.name)}" transform="translate(${r1(project.x)} ${r1(project.y)})">${box}${nameSVG(project, shape)}${tagsSVG(project, shape)}</a>`;
}

/** Behind the projects you do one of: a band along their circle that holds them, tagged "PICK 1". */
function choiceSVG({ slugs, center, radius, from, to }: Choice, projects: GraphProject[]) {
  const group = projects.filter((p) => slugs.includes(p.slug));
  // Of the one that's furthest: done, or that you can take.
  const { state } = group.find((p) => /done|in_progress/.test(p.state)) ?? group.find((p) => p.state === 'available') ?? group[0];
  const at = (angle: number, r = radius) => [r1(center.x + r * Math.cos(angle)), r1(center.y + r * Math.sin(angle))] as const;
  const arc = `M${at(from).join(' ')}A${radius} ${radius} 0 0 1 ${at(to).join(' ')}`;
  const u = 1.7;
  const text = pixelText('PICK 1');
  const w = (text[0].length + 6) * u;
  const h = 9 * u;
  // On its outer edge, away from the other tags, between the first two.
  const [x, y] = at(from + (to - from) / (slugs.length - 1) / 2, radius + BAND);
  return `<g class="pick s-${esc(state)}"><path class="edge" d="${arc}" stroke-width="${2 * BAND}"/><path class="in" d="${arc}" stroke-width="${2 * BAND - 8}"/>
    <path class="own" d="${pixelBox(x - w / 2 - u, y - h / 2 - u, w + 2 * u, h + 2 * u, u)}"/><path class="back" d="${pixelBox(x - w / 2, y - h / 2, w, h, u)}"/><path class="ink" d="${pixelPath(text, x - w / 2 + 3 * u, y - h / 2 + 2 * u, u)}"/></g>`;
}

function linksSVG(projects: GraphProject[], all: GraphProject[]) {
  const states = new Map(all.map((p) => [p.project_id, p.state]));
  return projects
    .flatMap((p) => (p.by ?? []).map(({ parent_id, points }) => {
      const before = states.get(parent_id);
      const state = !before || before === 'done' ? p.state : 'unavailable';
      return `<polyline class="link s-${esc(state)}" points="${points.map(([x, y]) => `${r1(x)},${r1(y)}`).join(' ')}"/>`;
    }))
    .join('');
}

// ---------- the graph ----------

/** Fills `into` with the graph, and `tools` with its search and filters. Fails if intra's data can't be read. */
export async function showGraph(into: HTMLElement, tools: HTMLElement, login?: string, page?: Document) {
  const graph = await loadGraph(login, page);
  // The names are measured to fit: in the font they'll have, if it comes soon.
  await Promise.race([document.fonts.load(`600 100px ${FONT}`).catch(() => undefined), new Promise((r) => setTimeout(r, 1500))]);
  let cursus = graph.cursus[0].value;
  let version = graph.version;
  let view: ReturnType<typeof draw> | undefined;
  let turn = 0;
  const show = async () => {
    const mine = ++turn;
    const all = await graph.projects(cursus);
    if (mine !== turn) return; // another cursus was picked meanwhile
    view = draw(into, all, cursus === CURSUS ? version : undefined, { mine: !login, projects: all });
    bar.filter();
  };
  const bar = toolbar(tools, graph, version, () => view, {
    cursus: (value) => {
      cursus = value;
      show().catch(() => into.replaceChildren(el('div', 'ir-graph-msg', 'Couldn’t load this one. Try again later.')));
    },
    version: (value) => {
      version = value;
      void show();
    },
  });
  await show();
}

const select = (cls: string, label: string, options: Option[], picked = '') =>
  `<select class="${cls}" aria-label="${label}">${options.map((o) => `<option value="${esc(o.value)}"${o.value === picked ? ' selected' : ''}>${esc(o.name)}</option>`).join('')}</select>`;

/** Its search and filters: a subject and a name light up the projects they're about. */
function toolbar(tools: HTMLElement, graph: GraphPage, version: string, view: () => ReturnType<typeof draw> | undefined, on: { cursus(value: string): void; version(value: string): void }) {
  setHTML(
    tools,
    `${graph.cursus.length > 1 ? select('cursus', 'Cursus', graph.cursus, graph.cursus[0].value) : ''}
     ${graph.versions.length > 1 ? select('version', 'Version of the common core', graph.versions, version) : ''}
     ${graph.layers.length ? select('layer', 'Subject', [{ value: '', name: 'All subjects' }, ...graph.layers.map((l, i) => ({ value: String(i), name: l.name }))]) : ''}
     <input type="search" placeholder="Find a project" aria-label="Find a project" spellcheck="false" autocomplete="off">`,
  );
  const input = tools.querySelector('input')!;
  const pick = (cls: string) => tools.querySelector<HTMLSelectElement>(`select.${cls}`);
  const versions = pick('version');
  const layers = pick('layer');
  const filter = () => {
    const q = input.value.trim().toLowerCase();
    const ids = layers?.value ? graph.layers[Number(layers.value)].ids : undefined;
    view()?.light(q || ids ? (p) => (!ids || ids.includes(p.project_id)) && p.name.toLowerCase().includes(q) : undefined, !!q);
  };
  // Properties, not listeners: showing the graph again fills the same tools.
  input.oninput = filter;
  input.onkeydown = (e) => {
    if (e.key === 'Enter') view()?.openFirst();
    if (e.key !== 'Escape' || !input.value) return;
    e.stopPropagation();
    input.value = '';
    filter();
  };
  if (layers) layers.onchange = filter;
  if (versions) versions.onchange = () => on.version(versions.value);
  const cursus = pick('cursus');
  if (cursus) {
    cursus.onchange = () => {
      // Subjects and versions are the 42cursus's.
      for (const s of [layers, versions]) if (s) s.hidden = cursus.value !== CURSUS;
      if (layers) layers.value = '';
      input.value = '';
      on.cursus(cursus.value);
    };
  }
  return { filter };
}

/** `version`: of the common core; without one, another cursus, as intra lays it out. */
function draw(into: HTMLElement, all: GraphProject[], version: string | undefined, of: Whose) {
  pen.font = `600 100px ${FONT}`;
  let projects = all.map((p) => ({ ...p }));
  let circles: Circle[] = [];
  let choices: Choice[] = [];
  if (version) {
    ({ projects, circles } = placeCore(all, version, CENTER));
    choices = placeProjects(projects, CENTER);
  }
  const rings = circles.map(({ radius, state }) => `<circle class="ring s-${esc(state)}" cx="${CENTER.x}" cy="${CENTER.y}" r="${r1(radius)}"/>`);
  for (const p of projects) {
    const radius = INTERNSHIPS[p.kind];
    if (!radius) continue;
    rings.push(`<circle class="ring s-${esc(p.state)}" cx="${p.x}" cy="${p.y}" r="${radius}"/>`);
    p.x += radius * Math.SQRT1_2;
    p.y += radius * Math.SQRT1_2;
  }
  const edge = (side: 1 | -1, at: 'x' | 'y') => {
    const size = at === 'x' ? 'w' : 'h';
    const ends = projects.map((p) => side * p[at] + shapeOf(p)[size]);
    const round = Math.max(0, ...circles.map((c) => c.radius));
    return side * (Math.max(...ends, ...(round ? [side * CENTER[at] + round] : [])) + MARGIN);
  };
  const [x, y] = [edge(-1, 'x'), edge(-1, 'y')];
  const home = { x, y, w: edge(1, 'x') - x, h: edge(1, 'y') - y };
  setHTML(
    into,
    `<svg class="ir-graph-svg" viewBox="${home.x} ${home.y} ${home.w} ${home.h}" role="group" aria-label="Holy graph">${rings.join('')}${linksSVG(projects, all)}${choices.map((c) => choiceSVG(c, projects)).join('')}${projects.map(projectSVG).join('')}</svg>
     <div class="ir-graph-panel ir-graph-card" role="dialog"></div>`,
  );
  const svg = into.querySelector('svg')!;
  const move = zoomPan(svg, home, { text: 16, readable: 3 });
  // Opens on the common core, its circles filling the height (on a phone, the width); zooming out shows the rest.
  const phone = matchMedia('(max-width: 767px)').matches;
  if (version) move.focus(CENTER.x, CENTER.y, phone ? 2000 : (2200 * home.w) / home.h);
  const byId = new Map(projects.map((p) => [String(p.project_id), p]));
  const nodes = new Map([...svg.querySelectorAll<SVGAElement>('.pr')].map((a) => [byId.get(a.dataset.id!)!, a]));
  const card = cards(into, svg, byId, nodes, of);
  let lit: GraphProject[] = [];
  return {
    /** Lights up the projects that match; `go`: and shows it, if there's one. */
    light(matches: ((p: GraphProject) => boolean) | undefined, go: boolean) {
      card.close();
      lit = matches ? projects.filter(matches) : [];
      svg.classList.toggle('some', !!matches);
      for (const [p, a] of nodes) a.classList.toggle('hit', lit.includes(p));
      if (go && lit.length === 1) move.focus(lit[0].x, lit[0].y, 1400);
    },
    openFirst() {
      if (!lit.length) return;
      move.focus(lit[0].x, lit[0].y, 1400);
      requestAnimationFrame(() => card.open(lit[0])); // once it has moved there
    },
  };
}

/** The card over the project you point at (under it, where there's no room); a click keeps it, and says more. */
function cards(into: HTMLElement, svg: SVGSVGElement, byId: Map<string, GraphProject>, nodes: Map<GraphProject, SVGAElement>, of: Whose) {
  const card = into.querySelector<HTMLElement>('.ir-graph-card')!;
  let current: GraphProject | undefined;
  let kept = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const close = () => {
    clearTimeout(timer);
    if (current) nodes.get(current)?.classList.remove('open');
    current = undefined;
    kept = false;
    card.classList.remove('on', 'kept');
    card.inert = true;
  };
  const fill = (project: GraphProject) => {
    const name = kept ? el('a', '', project.name) : el('strong', '', project.name);
    if (name instanceof HTMLAnchorElement) name.href = nodes.get(project)!.href.baseVal;
    card.replaceChildren(el('div', 'ir-graph-top', name, stateChip(project)), infoBlock(project, of));
    if (kept && project.description) card.append(el('p', 'ir-graph-said', project.description));
    place(project);
  };
  const show = (project: GraphProject, keep: boolean) => {
    close();
    current = project;
    kept = keep;
    card.classList.toggle('kept', keep);
    card.inert = !keep;
    card.setAttribute('aria-label', project.name);
    if (keep) nodes.get(project)!.classList.add('open');
    fill(project);
    card.classList.add('on');
    timer = setTimeout(async () => {
      if (!infoOf(project)?.sizeMissing || !(await askTeamSize(project.slug))) return;
      nodes.get(project)!.querySelector('.tags')?.replaceWith(tagsNode(project));
      if (current === project) fill(project);
    }, ASK_AY);
  };
  const place = (project: GraphProject) => {
    const around = into.getBoundingClientRect();
    const box = nodes.get(project)!.querySelector('.box')!.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = card;
    const above = box.top - around.top - 14 - h;
    const under = box.bottom - around.top + 14;
    const below = above < 8;
    // Zoomed in so far that neither side has room, it stays inside the graph.
    card.style.top = `${Math.max(8, Math.min(below ? under : above, around.height - h - 8))}px`;
    card.style.left = `${Math.max(8, Math.min(box.left - around.left + box.width / 2 - w / 2, around.width - w - 8))}px`;
    card.classList.toggle('below', below);
  };
  const projectOf = (e: Event) => byId.get((e.target as Element).closest<SVGAElement>('.pr')?.dataset.id ?? '');
  svg.addEventListener('pointermove', (e) => {
    if (kept) return;
    const project = e.buttons || e.pointerType === 'touch' ? undefined : projectOf(e);
    if (project === current) return;
    if (project) show(project, false);
    else close();
  });
  svg.addEventListener('pointerleave', () => kept || close());
  svg.addEventListener('wheel', close, { passive: true });
  svg.addEventListener('pointerdown', () => kept || close());
  svg.addEventListener('pointermove', (e) => e.buttons && svg.classList.contains('drag') && close());
  svg.addEventListener('dragstart', (e) => e.preventDefault()); // a drag moves the graph, not a link
  svg.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // a new tab: let it be
    const project = projectOf(e);
    e.preventDefault();
    if (!project || (kept && project === current)) close();
    else show(project, true);
  });
  close();
  return { close, open: (project: GraphProject) => show(project, true) };
}

function tagsNode(project: GraphProject): Node {
  const holder = document.createElement('div');
  setHTML(holder, `<svg>${tagsSVG(project, shapeOf(project))}</svg>`);
  return holder.querySelector('.tags')!;
}

// ---------- intra's own page for it ----------

export const onGraphPage = () => location.origin === new URL(GRAPH_PAGE).origin && location.pathname.replace(/\/$/, '') === '/projects/graph';

/** Ours instead of intra's. Called as soon as the page has parsed: without its canvas, intra's script has nothing to draw. */
export function reworkGraphPage() {
  const holder = document.querySelector<HTMLElement>('.view_ctn');
  if (!onGraphPage() || !holder?.querySelector('canvas.graph-canvas')) return;
  // What we read from it, before it goes.
  const page = document.implementation.createHTMLDocument();
  const row = holder.parentElement!;
  page.body.append(...[...row.children].map((c) => page.importNode(c, true)));
  const graph = el('div', 'ir-graph');
  const tools = el('div', 'ir-graph-tools');
  graph.append(el('div', 'ir-graph-msg', 'Loading the Holy Graph…'));
  const ours = el('div', 'ir-graph-page', graph, tools);
  row.replaceChildren(ours);
  showGraph(graph, tools, otherLogin(new URLSearchParams(location.search).get('login')), page).catch((e) => {
    console.warn('Intra Reimagined: holy graph', e);
    graph.replaceChildren(el('div', 'ir-graph-msg', 'Couldn’t load the Holy Graph. Reload the page to try again.'));
  });
}
