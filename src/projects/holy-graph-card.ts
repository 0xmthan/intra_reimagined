// What the Holy Graph's card says about a project (holy-graph.ts): its state, team, language, how long it
// takes, a one-sentence summary, its XP at 100 and at your own mark, and why you can't take it.
import type { GraphProject } from './holy-graph-data';
import { projectInfo } from './holy-graph-info';
import { reasonsAgainst, reasonsBlock } from './holy-graph-rules';
import { knownTeamSize } from './team-size';

/** Whose graph it is, and everything on it. */
export interface Whose {
  mine: boolean;
  projects: GraphProject[];
}

export const infoOf = (project: GraphProject) => projectInfo(project.slug, knownTeamSize(project.slug));
const xpAt = (project: GraphProject, mark: number) => Math.floor(((project.difficulty ?? 0) * mark) / 100);

export function el(tag: string, className: string, ...children: (Node | string)[]) {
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

export function stateChip({ state, final_mark: mark }: GraphProject) {
  const marked = (state === 'done' || state === 'fail') && mark !== null;
  return el('span', `ir-graph-state ${state}`, marked ? `${STATES[state]} · ${mark}` : (STATES[state] ?? state));
}

/** Team, language and how long it takes, what it asks for, and its XP: in the card and in the box. */
export function infoBlock(project: GraphProject, of: Whose) {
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
  if (project.difficulty) block.append(xpTiles(project, of.mine));
  const reasons = reasonsAgainst(project, of.projects, of.mine);
  if (reasons) block.append(reasonsBlock(reasons));
  return block;
}

function xpTiles(project: GraphProject, mine: boolean) {
  const { state, final_mark: mark } = project;
  const tile = (label: string, at: number, className = '') =>
    el('div', className, el('dt', '', `${label} · ${at}`), el('dd', '', xpAt(project, at).toLocaleString('en-US'), el('small', '', ' XP')));
  const tiles = el('dl', 'ir-graph-xp', tile('Base', 100));
  if (state === 'done' && mark !== null) tiles.append(tile(mine ? 'Yours' : 'Theirs', mark, 'yours'));
  return tiles;
}
