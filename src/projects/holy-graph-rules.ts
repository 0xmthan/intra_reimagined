// Why a project can't be taken, on the Holy Graph (holy-graph.ts) and its own page (project-rules.ts). Intra answers with every condition
// it has, in one long paragraph of slugs, whether or not it's what stops you: "You must not have
// validated any of quests common-core and common-core-rank-02. You must have validated all of…".
// Here it's read back into what to do first, or what closed it for good, from the projects you've done.

/** What we need of a project on the graph. */
export interface RuledProject {
  slug: string;
  name: string;
  state: string;
  rules?: string | null;
}

export interface Reason {
  /** closed: too late for it. todo: still to do. advice: good to know. done: already have it. */
  kind: 'closed' | 'todo' | 'advice' | 'done';
  /** `names` follow it, in bold. */
  before: string;
  names: string;
}

export interface Reasons {
  title: string;
  list: Reason[];
}

const QUESTS: Record<string, string> = {
  'common-core': 'the Common Core',
  '42next': 'the new Common Core',
  '42-to-42cursus-transfert': 'the transfer from the old 42 cursus',
};
const RANK = /^common-core-rank-(\d+)$/;
const questName = (slug: string) => QUESTS[slug] ?? slug.replace(RANK, 'Rank $1');

/** "a, b, and c" */
const slugs = (list: string) => list.split(/,\s*and\s+|,\s*|\s+and\s+/).map((s) => s.trim()).filter(Boolean);

/** "A, B and C"; what they all start with is said once: "Python Module 05, 06 and 07". */
function join(all: string[], last = 'and'): string {
  const names = [...new Set(all)]; // the old and new versions of a project share theirs
  const start = names[0]?.match(/^(.+ )\S+$/)?.[1];
  const same = !!start && names.every((n) => n.startsWith(start));
  if (same) names.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const short = same ? names.map((n, i) => (i ? n.slice(start.length) : n)) : names;
  return short.length < 2 ? (short[0] ?? '') : `${short.slice(0, -1).join(', ')} ${last} ${short[short.length - 1]}`;
}

const sentences = (project: RuledProject) => (project.rules ?? '').split(/\.\s+(?=You )/).map((s) => s.trim().replace(/\.$/, '')).filter(Boolean);

const NEEDS_QUESTS = /^You must have (?:validated all of quests:?|finished quest\(s\)) (.+)$/;

const DO = { todo: 'Do', advice: 'Better after', done: 'Did' };

/** The quests you must have finished, from what the projects you've done, or can take now, ask for. Not
 * the ones in progress: the staff can subscribe you before you have what they ask for. */
function finishedQuests(projects: Iterable<RuledProject>): (quest: string) => boolean {
  const known = new Set<string>();
  let rank = -1;
  for (const project of projects) {
    if (!/^(done|available)$/.test(project.state)) continue;
    for (const sentence of sentences(project)) {
      for (const quest of slugs(sentence.match(NEEDS_QUESTS)?.[1] ?? '')) {
        known.add(quest);
        rank = Math.max(rank, Number(quest.match(RANK)?.[1] ?? -1));
      }
    }
  }
  return (quest) => known.has(quest) || Number(quest.match(RANK)?.[1] ?? Infinity) <= rank;
}

/** Nothing for a project you can take, or one intra has no conditions for. `mine`: it's your own graph,
 * not another student's. */
export function reasonsAgainst(project: RuledProject, projects: Iterable<RuledProject>, mine: boolean): Reasons | undefined {
  const reasons = yourReasons(project, projects);
  if (mine || !reasons) return reasons;
  const theirs = (text: string) => text.replace(/\bYou\b/g, 'They').replace(/\byou\b/g, 'they');
  return { title: theirs(reasons.title), list: reasons.list.map((r) => ({ ...r, before: theirs(r.before) })) };
}

/** Who's asking: what they've done, as far as we know. */
interface Known {
  /** The project the rules are for. */
  slug: string;
  name(slug: string): string;
  finished(quest: string): boolean;
  did(slug: string): boolean;
  doing(slug: string): boolean;
  /** We only know that a rule stops you, not which of the projects or quests in it. */
  vague?: boolean;
}

const oldNames = (slug: string) => slug.replace(/^(42cursus|42next)-/, '').replace(/^deprecated-(.+)/, '$1 (old)');

function yourReasons(project: RuledProject, projects: Iterable<RuledProject>): Reasons | undefined {
  if (project.state !== 'unavailable' && project.state !== 'not_recommended') return undefined;
  const bySlug = new Map<string, RuledProject>();
  for (const p of projects) bySlug.set(p.slug, p);
  const known: Known = {
    slug: project.slug,
    name: (slug) => bySlug.get(slug)?.name ?? oldNames(slug),
    finished: finishedQuests(bySlug.values()),
    did: (slug) => bySlug.get(slug)?.state === 'done',
    doing: (slug) => bySlug.get(slug)?.state === 'in_progress',
  };
  const list = sentences(project).flatMap((sentence) => read(sentence, known));
  if (project.state === 'unavailable') return sum(list, 'You have what it asks for, but intra keeps it closed');
  // agent-smith is the only thing agent-smith recommends doing before it.
  return sum(list, list.some((r) => r.kind === 'advice') ? 'Before you take it' : 'You have what it asks for');
}

/** From a project's own page, where intra says which of its rules you meet. */
export function reasonsOnPage(slug: string, rules: { sentence: string; met: boolean }[]): Reasons | undefined {
  const list = rules.flatMap(({ sentence, met }) => {
    const yes = /^You must (not|doesn't) /.test(sentence) ? !met : met;
    return read(sentence.replace(/\.$/, ''), { slug, name: pageName, finished: () => yes, did: () => yes, doing: () => false, vague: true });
  });
  return sum(list, 'You have what it asks for');
}

/** The page has no names, only slugs: "python-module-05" → "Python Module 05". */
const pageName = (slug: string) => oldNames(slug).replace(/^(python|cpp)-module|^exam-rank/, (s) => s.replace('cpp', 'CPP').replace(/-/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase())).replace(/^(Python Module|CPP Module|Exam Rank)-/, '$1 ').replace(/ (\d+)-bis$/, ' $1 bis');

/** One of intra's sentences: nothing if it isn't in your way and says nothing useful. */
function read(sentence: string, { slug: own, name, finished, did, doing, vague }: Known): Reason[] {
  const list: Reason[] = [];
  const add = (kind: Reason['kind'], before: string, names: string) => list.push({ kind, before, names });
  const finish = (quests: string[], yes: boolean) => add(yes ? 'done' : 'todo', yes ? 'Finished' : 'Finish', join(quests.map(questName), 'or'));
  // The transfer is for students of the old cursus: only said when it's all there is.
  const current = (quests: string[]) => (quests.length > 1 ? quests.filter((q) => q !== '42-to-42cursus-transfert') : quests);
  let m: RegExpMatchArray | null;
  if ((m = sentence.match(/^You must not have validated any of quests:? (.+)$/))) {
    const quests = slugs(m[1]);
    const hit = quests.filter(finished);
    if (hit.includes('42next') && (!vague || hit.length === 1)) add('closed', 'It’s only for the', 'old Common Core');
    else if (hit.length) add('closed', 'You’ve already finished', join((vague ? current(hit) : hit).map(questName), vague ? 'or' : 'and'));
    else add('advice', 'Only until you finish', join(current(quests).map(questName), 'or'));
  } else if ((m = sentence.match(/^You must not have those projects ongoing or validated: (.+)$/))) {
    const others = slugs(m[1]).filter((s) => s !== own);
    const hit = others.filter(did);
    const ongoing = others.filter((s) => doing(s));
    if (vague && did(own)) add('closed', 'You’ve already done or started', others.length ? join(others.map(name), 'or') : 'this one');
    else if (hit.length) add('closed', 'You’ve already done', join(hit.map(name)));
    if (ongoing.length) add('closed', 'You’re already doing', join(ongoing.map(name)));
  } else if ((m = sentence.match(NEEDS_QUESTS))) {
    for (const quest of slugs(m[1])) {
      if (quest === '42next') add(finished(quest) ? 'done' : 'todo', finished(quest) ? 'On' : 'Be on', questName(quest));
      else finish([quest], finished(quest));
    }
  } else if ((m = sentence.match(/^You must have validated at least one of quests:? (.+)$/))) {
    const quests = slugs(m[1]);
    finish(current(quests), quests.some(finished));
  } else if ((m = sentence.match(/^You must not have validated more than (\d+) of (.+)$/))) {
    const all = slugs(m[2]);
    if (all.filter(did).length > Number(m[1])) add('closed', `You’ve done more than ${m[1]} of`, join(all.map(name)));
  } else if ((m = sentence.match(/^You must not have validated (.+)$/))) {
    const hit = slugs(m[1]).filter(did);
    if (hit.length) add('closed', 'You’ve already done', join(hit.map(name)));
  } else if ((m = sentence.match(/^You (must|should) have validated (\d+) of (.+)$/))) {
    const all = slugs(m[3]).filter((s) => s !== own);
    const enough = all.filter(did).length >= Number(m[2]);
    const choice = new Set(all.map(name)).size > Number(m[2]);
    const kind = enough ? 'done' : m[1] === 'must' ? 'todo' : 'advice';
    add(kind, DO[kind] + (choice ? ` ${m[2] === '1' ? 'one' : m[2]} of` : ''), join(all.map(name), Number(m[2]) === 1 ? 'or' : 'and'));
  } else if ((m = sentence.match(/^You (must|should) (?:have validated|register to) (.+)$/))) {
    for (const slug of slugs(m[2])) {
      const kind = did(slug) ? 'done' : m[1] === 'must' ? 'todo' : 'advice';
      if (slug !== own) add(kind, DO[kind], name(slug));
    }
  } else if ((m = sentence.match(/^You must be at least level (\d+) in cursus \S+$/))) {
    if (vague && did('')) add('done', 'Reached', `level ${m[1]}`);
    else add('todo', 'Reach', `level ${m[1]}`);
  } else if (/^You must doesn't have fr-alternance-.+ ongoing$/.test(sentence)) {
    if (!vague || did('')) add(vague ? 'closed' : 'advice', 'Not during', 'a French work-study year');
  } else {
    add(vague && did('') ? 'done' : 'todo', sentence, ''); // one we don't know: intra's words
  }
  return list;
}

/** `otherwise`: the title when there's nothing left to do. */
function sum(all: Reason[], otherwise: string): Reasons | undefined {
  // The same thing can be asked for twice.
  const list = all.filter((r, i) => all.findIndex((o) => o.before === r.before && o.names === r.names) === i);
  // Once it's closed, what else it would have asked for doesn't matter.
  const closed = list.filter((r) => r.kind === 'closed');
  if (closed.length) return { title: 'You can’t take this one any more', list: closed };
  if (!list.length) return undefined;
  const order = ['todo', 'advice', 'done'];
  list.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  return { title: list[0].kind === 'todo' ? 'To unlock it' : otherwise, list };
}

/** The reasons, as they show on both (holy-graph.css). */
export function reasonsBlock(reasons: Reasons): HTMLElement {
  const block = document.createElement('div');
  block.className = 'ir-graph-why';
  const title = document.createElement('div');
  title.className = 'ir-graph-why-title';
  title.textContent = reasons.title;
  const list = document.createElement('ul');
  for (const { kind, before, names } of reasons.list) {
    const item = document.createElement('li');
    item.className = kind;
    const strong = document.createElement('strong');
    strong.textContent = names;
    item.append(`${before} `, strong);
    list.append(item);
  }
  block.append(title, list);
  return block;
}
