// What the Holy Graph (holy-graph.ts) is drawn from: intra's own page says which cursus the student has
// and which version of the common core they're in, and project_data.json has the projects.
import { parsePage, readIntra } from '../core/intra-page';

export const GRAPH_PAGE = 'https://projects.intra.42.fr/projects/graph';

/** The 42cursus, the only one with circles. */
export const CURSUS = '21';

export interface GraphProject {
  slug: string;
  project_id: number;
  name: string;
  kind: string;
  state: string;
  final_mark: number | null;
  difficulty: number | null;
  /** "about 10 hours" */
  duration?: string | null;
  /** What intra asks for before you can take it, in a paragraph (holy-graph-rules.ts). */
  rules?: string | null;
  description?: string | null;
  x: number;
  y: number;
  by?: { parent_id: number; points: [number, number][] }[];
}

export interface Option {
  value: string;
  name: string;
}

export interface GraphPage {
  cursus: Option[];
  /** "42next" or "default". */
  version: string;
  /** To see the other version, for who may. */
  versions: Option[];
  /** Subjects, with their projects' ids. */
  layers: { name: string; ids: number[] }[];
  projects(cursus: string): Promise<GraphProject[]>;
}

/** Kept while the tab is open, so that going back and forth doesn't ask intra again. */
const KEEP = 5 * 60_000;
const kept = new Map<string, { at: number; answer: Promise<unknown> }>();

function once<T>(key: string, ask: () => Promise<T>): Promise<T> {
  const hit = kept.get(key);
  if (hit && Date.now() - hit.at < KEEP) return hit.answer as Promise<T>;
  const answer = ask();
  kept.set(key, { at: Date.now(), answer });
  answer.catch(() => kept.delete(key)); // asked again next time
  return answer;
}

const optionsOf = (page: Document, id: string): Option[] =>
  [...page.querySelectorAll<HTMLOptionElement>(`#${id} option`)].map((o) => ({ value: o.value, name: o.textContent?.trim() ?? '' }));

/** `login`: another student's; `page`: intra's page, when we're on it. */
export const loadGraph = (login?: string, page?: Document): Promise<GraphPage> =>
  once(`page ${login ?? ''}`, async () => {
    page ??= parsePage(await readIntra(GRAPH_PAGE + (login ? `?login=${login}` : '')));
    const canvas = page.querySelector<HTMLCanvasElement>('canvas.graph-canvas');
    const cursus = optionsOf(page, 'graph_cursus');
    if (!canvas || !cursus.length) throw new Error('not the graph');
    const campus = page.querySelector<HTMLInputElement>('#graph_campus')?.value ?? '';
    const ids = (value: string) => JSON.parse(value) as number[];
    return {
      cursus,
      version: canvas.dataset.quest || 'default',
      versions: optionsOf(page, 'graph_cursus_versions'),
      layers: optionsOf(page, 'graph_layer').flatMap((o) => (o.value.startsWith('[') ? [{ name: o.name, ids: ids(o.value) }] : [])),
      projects: (id) => {
        const query = new URLSearchParams({ cursus_id: id, campus_id: campus, ...(login && { login }) });
        const url = `https://projects.intra.42.fr/project_data.json?${query}`;
        return once(url, async () => JSON.parse(await readIntra(url)) as GraphProject[]);
      },
    };
  });
