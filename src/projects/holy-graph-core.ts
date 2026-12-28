// The common core on the Holy Graph (holy-graph.ts): one circle per milestone, libft in the middle. The
// data only has the places of an older version, so the circles are listed here, as intra's page has them.
// Everything is measured from the middle of the graph: x to the right, y down.
import type { GraphProject } from './holy-graph-data';

/** The outer circle's. */
const RADIUS = 1000;
/** From the middle of the group to each of its modules. */
const PLANET = 75;

/** A project; projects you do one of; or modules in a ring of their own. */
type Slot = string | { oneOf: string[] } | { modules: string[] };
interface Ring {
  /** The first one's place, in degrees from straight down, counterclockwise. */
  angle: number;
  slots: Slot[];
}

const modules = (name: string, ...numbers: string[]): Slot => ({ modules: numbers.map((n) => `${name}-module-${n}`) });

/** Since the 2025 change, and before it: the page says which one a student is in. */
const VERSIONS: Record<string, Ring[]> = {
  '42next': [
    { angle: 0, slots: ['42cursus-libft'] },
    { angle: 0, slots: ['42cursus-get_next_line', '42cursus-ft_printf', '42next-push_swap'] },
    { angle: 75, slots: ['42next-born2beroot', '42next-exam-rank-02', modules('python', '00', '01', '02', '03', '04'), modules('python', '05-bis', '06-bis', '09', '10'), modules('python', '05', '06', '07', '08'), 'a-maze-ing'] },
    { angle: -65, slots: ['42next-exam-rank-03', 'codexion', 'fly-in', 'call-me-maybe'] },
    { angle: 150, slots: ['42next-exam-rank-04', 'rag-against-the-machine', 'pac-man', 'netpractice'] },
    { angle: -150, slots: ['42next-exam-rank-05', { oneOf: ['agent-smith', 'tree_nity'] }, 'the-answer-protocol', 'inception'] },
    { angle: 50, slots: ['ft_transcendence', '42_collaborative_resume', '42next-exam-rank-06'] },
  ],
  default: [
    { angle: 0, slots: ['42cursus-libft'] },
    { angle: 0, slots: ['42cursus-get_next_line', '42cursus-ft_printf', 'born2beroot'] },
    { angle: 75, slots: [{ oneOf: ['42cursus-fract-ol', '42cursus-fdf', 'so_long'] }, { oneOf: ['minitalk', 'pipex'] }, '42cursus-push_swap', 'ft_server', 'exam-rank-02'] },
    { angle: -65, slots: ['42cursus-philosophers', '42cursus-minishell', 'exam-rank-03'] },
    { angle: 150, slots: [modules('cpp', '00', '01', '02', '03', '04'), { oneOf: ['minirt', 'cub3d'] }, 'netpractice', 'exam-rank-04'] },
    { angle: -150, slots: [{ oneOf: ['webserv', 'ft_irc'] }, modules('cpp', '05', '06', '07', '08', '09'), 'inception', 'exam-rank-05'] },
    { angle: 50, slots: ['ft_transcendence', '42_collaborative_resume', 'exam-rank-06'] },
  ],
};

/** The same project in the other version: done there, it counts here. */
const TWINS: Record<string, string> = {};
for (const [a, b] of [
  ['42next-push_swap', '42cursus-push_swap'],
  ['42next-born2beroot', 'born2beroot'],
  ...['02', '03', '04', '05', '06'].map((n) => [`42next-exam-rank-${n}`, `exam-rank-${n}`]),
]) {
  TWINS[a] = b;
  TWINS[b] = a;
}

/** One circle around the middle, in the colour of how far you are with it. */
export interface Circle {
  radius: number;
  state: string;
}

const onCircle = (radius: number, degrees: number): [number, number] => [radius * Math.sin((degrees * Math.PI) / 180), radius * Math.cos((degrees * Math.PI) / 180)];

/** Where each slug goes, circle by circle. */
export function corePlaces(version: string) {
  const rings = VERSIONS[version] ?? VERSIONS.default;
  return rings.map(({ angle, slots }, k) => {
    const radius = (RADIUS * k) / (rings.length - 1);
    return {
      radius,
      slots: slots.map((slot, i) => {
        const degrees = angle + (i * 360) / slots.length;
        const [x, y] = onCircle(radius, degrees);
        if (typeof slot === 'string') {
          const kind = /exam-rank/.test(slot) ? 'inner_exam' : slot === 'ft_transcendence' ? 'inner_big' : 'inner_solo';
          return [{ slug: slot, kind, x, y }];
        }
        if ('oneOf' in slot) {
          // 100 apart: spreadChoices (holy-graph-layout.ts) makes the room their tags need.
          const step = (2 * Math.asin(50 / radius) * 180) / Math.PI;
          return slot.oneOf.map((slug, j) => {
            const [sx, sy] = onCircle(radius, degrees + (j - (slot.oneOf.length - 1) / 2) * step);
            return { slug, kind: 'inner_linked', x: sx, y: sy };
          });
        }
        return slot.modules.map((slug, j) => {
          const [dx, dy] = onCircle(PLANET, 36 + (j * 360) / slot.modules.length);
          return { slug, kind: 'inner_satellite', x: x + dx, y: y + dy };
        });
      }),
    };
  });
}

/** Every version's projects. */
const CORE = new Set(Object.keys(VERSIONS).flatMap((v) => corePlaces(v).flatMap((ring) => ring.slots.flat().map((p) => p.slug))));

/**
 * The projects as they show on the graph: the common core in its circles, and the others where they
 * were. Copies; those of the other version of the common core are left out.
 */
export function placeCore(all: GraphProject[], version: string, center: { x: number; y: number }): { projects: GraphProject[]; circles: Circle[] } {
  const bySlug = new Map(all.map((p) => [p.slug, p]));
  const used = new Set<GraphProject>();
  const projects: GraphProject[] = [];
  const circles: Circle[] = [];
  for (const { radius, slots } of corePlaces(version)) {
    const states = slots.flatMap((slot) => {
      const here: GraphProject[] = [];
      for (const { slug, kind, x, y } of slot) {
        let project = bySlug.get(slug);
        const twin = bySlug.get(TWINS[slug] ?? '');
        if ((!project || /^(un)?available$/.test(project.state)) && twin && /^(done|fail)$/.test(twin.state)) project = twin;
        if (!project) continue;
        used.add(project);
        here.push({ ...project, kind, x: center.x + x, y: center.y + y, by: [] });
      }
      if (!here.length) return []; // 42 has removed it since (ft_server): the circle can do without
      // Of those you do one of, once one is done the others aren't for you any more.
      const linked = slot[0].kind === 'inner_linked';
      if (linked && here.some((p) => p.state === 'done')) for (const p of here) if (p.state !== 'done') p.state = 'unavailable';
      projects.push(...here);
      const has = (state: string) => here.some((p) => p.state === state);
      if (linked) return ['done', 'in_progress', 'available', 'fail'].find(has) ?? 'unavailable';
      if (here.every((p) => p.state === here[0].state)) return here[0].state;
      return has('done') || has('in_progress') ? 'in_progress' : 'unavailable';
    });
    if (!radius) continue;
    const all = ['done', 'fail', 'available'].find((s) => states.length && states.every((state) => state === s));
    circles.push({ radius, state: all ?? (states.some((s) => s === 'done' || s === 'in_progress') ? 'in_progress' : 'unavailable') });
  }
  for (const project of all) if (!used.has(project) && !CORE.has(project.slug)) projects.push({ ...project });
  return { projects, circles };
}
