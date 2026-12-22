// Where the projects after the common core go on the Holy Graph (holy-graph.ts): on five branches of
// straight and 45° lines, with the internships under the circles. Intra puts them all around the outer
// circle, one line each. The common core, inside the circles, stays as intra has it.
// Everything here is measured from the middle of the graph: x to the right, y down.

type Point = [x: number, y: number];

/** What a project hangs from (a project before it, or a joint), and the bends on the way, from there. */
type From = [from: string, ...bends: Point[]];

/** On the outer circle, whose radius is 1000: where the branches start. */
const ROOTS: Record<string, Point> = {
  left: [-1000, 0],
  upLeft: [-707, -707],
  up: [0, -1000],
  upRight: [707, -707],
  right: [1000, 0],
};

/** Where lines part without a project. */
const JOINTS: Record<string, [...Point, from: string]> = {
  // Left: web, mobile and graphics.
  L: [-1150, 0, 'left'],
  Lu: [-1150, -100, 'L'],
  Lu1: [-1150, -270, 'Lu'],
  Lu2: [-1150, -460, 'Lu1'],
  datomicRow: [-1250, -200, 'Lu'],
  tokenRow: [-1250, -370, 'Lu1'],
  mobileRow: [-1250, -560, 'Lu2'],
  mobile: [-1540, -560, 'mobileRow'],
  web: [-1540, 0, 'L'],
  web2: [-1880, 0, 'web'],
  Ld: [-1150, 200, 'L'],
  Ld1: [-1150, 560, 'Ld'],
  Ld2: [-1150, 720, 'Ld1'],
  scopRow: [-1250, 300, 'Ld'],
  unityRow: [-1250, 820, 'Ld2'],
  // Up and left: algorithms, maths and AI.
  U0: [-760, -760, 'upLeft'],
  U1: [-900, -900, 'U0'],
  U2: [-930, -930, 'U1'],
  U3: [-1060, -1060, 'U2'],
  U4: [-1220, -1220, 'U3'],
  U5: [-1250, -1250, 'U4'],
  U6: [-1400, -1400, 'U5'],
  data: [-1400, -930, 'U2'],
  // Up: servers, network and security.
  T: [0, -1200, 'up'],
  Tl: [-40, -1200, 'T'],
  Tl1: [-180, -1200, 'Tl'],
  Tl2: [-530, -1200, 'Tl1'],
  ops: [-620, -1290, 'Tl2'],
  ops1: [-620, -1480, 'ops'],
  ops2: [-620, -1670, 'ops1'],
  Tr: [190, -1200, 'T'],
  Tr1: [250, -1200, 'Tr'],
  Tr2: [450, -1200, 'Tr1'],
  // Up and right: compilers and kernels.
  V: [850, -850, 'upRight'],
  V1: [1020, -1020, 'V'],
  V2: [1060, -1060, 'V1'],
  // Right: Unix and objects.
  R: [1150, 0, 'right'],
  Ru: [1150, -230, 'R'],
  Ru1: [1150, -490, 'Ru'],
  unixRow: [1250, -330, 'Ru'],
  unix: [1430, -330, 'unixRow'],
  unix1: [1600, -330, 'unix'],
  daemonRow: [1250, -590, 'Ru1'],
  Rd: [1150, 200, 'R'],
  Rd1: [1150, 420, 'Rd'],
  Rd2: [1150, 700, 'Rd1'],
  javaRow: [1250, 300, 'Rd'],
  objectRow: [1250, 520, 'Rd1'],
  objects: [1560, 520, 'objectRow'],
  ocamlRow: [1250, 800, 'Rd2'],
};

/** Each project's place, and what it hangs from (nothing for those that don't ask for another). */
const PLACES: Record<string, [...Point, ...From[]]> = {
  // Left.
  'piscine-django': [-1370, -72],
  'piscine-ror': [-1370, 0, ['L']],
  'piscine-symfony': [-1370, 72],
  '42cursus-matcha': [-1660, -120, ['web']],
  '42cursus-hypertube': [-1830, -120, ['42cursus-matcha']],
  '42cursus-camagru': [-1660, 120, ['web']],
  '42cursus-red-tetris': [-2000, 120, ['web2']],
  '42cursus-music-room': [-2000, -120, ['web2']],
  '42cursus-darkly': [-2080, 0, ['web2']],
  datomic: [-1400, -200, ['datomicRow']],
  tokenizer: [-1400, -370, ['tokenRow']],
  tokenizeart: [-1620, -370, ['tokenizer']],
  tokenzwap: [-1840, -370, ['tokenizeart']],
  mobile: [-1400, -560, ['mobileRow']],
  '42cursus-ft_hangouts': [-1650, -670, ['mobile']],
  '42cursus-swifty-companion': [-1720, -560, ['mobile']],
  '42cursus-swifty-proteins': [-1890, -560, ['42cursus-swifty-companion']],
  peace_break: [-2060, -560, ['42cursus-swifty-proteins']],
  '42cursus-mod1': [-1030, 680, ['Ld1']],
  '42cursus-guimp': [-1270, 680, ['Ld1']],
  '42cursus-scop': [-1420, 300, ['scopRow']],
  '42cursus-42run': [-1420, 460, ['42cursus-scop']],
  '42cursus-ft_vox': [-1620, 300, ['42cursus-scop']],
  ft_minecraft: [-1850, 300, ['42cursus-ft_vox']],
  '42cursus-humangl': [-1590, 470, ['42cursus-scop']],
  '42cursus-particle-system': [-1430, 630, ['42cursus-humangl']],
  '42cursus-shaderpixel': [-1590, 640, ['42cursus-humangl']],
  '42cursus-bomberman': [-1750, 630, ['42cursus-humangl']],
  ft_newton: [-1810, 470, ['42cursus-humangl']],
  very_real_engine: [-2020, 470, ['ft_minecraft'], ['ft_newton']],
  unity: [-1400, 820, ['unityRow']],
  '42cursus-in-the-shadows': [-1580, 820, ['unity']],
  '42cursus-xv': [-1750, 820, ['42cursus-in-the-shadows']],
  'freddie-mercury': [-1920, 820, ['42cursus-xv']],

  // Up and left.
  '42cursus-rubik': [-1010, -760, ['U0']],
  '42cursus-lem_in': [-760, -940, ['U0']],
  '42cursus-n-puzzle': [-1590, -1400, ['U6']],
  '42cursus-gomoku': [-1770, -1400, ['42cursus-n-puzzle']],
  '42cursus-krpsim': [-1720, -1530, ['42cursus-n-puzzle']],
  '42cursus-expert-system': [-1720, -1270, ['42cursus-n-puzzle']],
  matrix: [-1220, -1400, ['U4']],
  ft_kalman: [-1220, -1560, ['matrix']],
  'ready-set-boole': [-1060, -1240, ['U3']],
  ft_kleene: [-1060, -1400, ['ready-set-boole']],
  '42cursus-computorv1': [-1420, -1250, ['U5']],
  '42cursus-computorv2': [-1580, -1250, ['42cursus-computorv1']],
  ftl_quantum: [-1400, -1560, ['U6']],
  supercharge: [-1400, -1720, ['ftl_quantum']],
  'piscine-deep-learning': [-1200, -1002],
  'piscine-data-science': [-1200, -930, ['U2']],
  'python-for-data-science': [-1200, -858],
  '42cursus-ft_linear_regression': [-1510, -820, ['data']],
  '42cursus-dslr': [-1600, -930, ['data']],
  leaffliction: [-1790, -930, ['42cursus-dslr']],
  learn2slither: [-1720, -810, ['42cursus-dslr']],
  '42cursus-total-perspective-vortex': [-1730, -1060, ['42cursus-dslr']],
  '42cursus-multilayer-perceptron': [-1600, -1090, ['42cursus-dslr']],
  '42cursus-call-me-maybe': [-900, -1080, ['U1']],
  '42cursus-rag-against-the-machine': [-900, -1240, ['42cursus-call-me-maybe']],
  '42cursus-agent-smith': [-900, -1400, ['42cursus-rag-against-the-machine']],

  // Up.
  'inception-of-things': [-730, -1400, ['ops']],
  '42cursus-cloud-1': [-510, -1400, ['ops']],
  ecomesh: [-730, -1590, ['ops1']],
  ft_lgtm: [-510, -1590, ['ops1']],
  'inception-of-context': [-730, -1780, ['ops2']],
  'inception-of-wisdom': [-510, -1780, ['ops2']],
  '42cursus-ft_ping': [-330, -1350, ['Tl1']],
  '42cursus-ft_ssl_md5': [-330, -1500, ['42cursus-ft_ping']],
  '42cursus-ft_ssl_des': [-330, -1650, ['42cursus-ft_ssl_md5']],
  '42cursus-ft_ssl_rsa': [-330, -1800, ['42cursus-ft_ssl_des']],
  '42cursus-ft_traceroute': [-190, -1490, ['42cursus-ft_ping']],
  '42cursus-ft_nmap': [-190, -1640, ['42cursus-ft_traceroute']],
  ft_malcolm: [-160, -1320, ['Tl']],
  'bgp-at-doors-of-autonomous-systems-is-simple': [0, -1400, ['T']],
  cybersecurity: [190, -1310, ['Tr']],
  '42cursus-snow-crash': [190, -1450, ['Tr']],
  '42cursus-boot2root': [60, -1580, ['42cursus-snow-crash']],
  unleashthebox: [60, -1740, ['42cursus-boot2root']],
  '42cursus-rainfall': [190, -1610, ['42cursus-snow-crash']],
  '42cursus-override': [190, -1770, ['42cursus-rainfall']],
  '42cursus-woody-woodpacker': [400, -1350, ['Tr1']],
  '42cursus-famine': [400, -1500, ['42cursus-woody-woodpacker']],
  '42cursus-pestilence': [400, -1650, ['42cursus-famine']],
  '42cursus-war': [400, -1800, ['42cursus-pestilence']],
  '42cursus-death': [560, -1800, ['42cursus-war']],
  '42cursus-ft_shield': [540, -1490, ['42cursus-woody-woodpacker']],
  '42cursus-dr-quine': [570, -1320, ['Tr2']],
  'tinky-winkey': [640, -1200, ['Tr2']],

  // Up and right. The kfs go round.
  ft_lex: [850, -1020, ['V']],
  ft_yacc: [850, -1180, ['ft_lex']],
  libasm: [1020, -1190, ['V1']],
  b: [1020, -1350, ['libasm']],
  cc1: [1020, -1510, ['b'], ['ft_yacc', [850, -1340]]],
  '42cursus-ft_linux': [1250, -1060, ['V2']],
  '42cursus-little-penguin-1': [1420, -1060, ['42cursus-ft_linux']],
  '42cursus-userspace_digressions': [1550, -930, ['42cursus-little-penguin-1']],
  '42cursus-drivers-and-interrupts': [1420, -1220, ['42cursus-little-penguin-1']],
  '42cursus-process-and-memory': [1550, -1190, ['42cursus-little-penguin-1']],
  '42cursus-filesystem': [1420, -1380, ['42cursus-process-and-memory', [1550, -1250]], ['42cursus-drivers-and-interrupts']],
  '42cursus-kfs-1': [1670, -1060, ['42cursus-little-penguin-1']],
  '42cursus-kfs-2': [1720, -1213, ['42cursus-kfs-1']],
  '42cursus-kfs-3': [1850, -1307, ['42cursus-kfs-2']],
  '42cursus-kfs-4': [2010, -1307, ['42cursus-kfs-3']],
  '42cursus-kfs-5': [2140, -1213, ['42cursus-kfs-4']],
  '42cursus-kfs-6': [2190, -1060, ['42cursus-kfs-5']],
  '42cursus-kfs-7': [2140, -907, ['42cursus-kfs-6']],
  '42cursus-kfs-8': [2010, -813, ['42cursus-kfs-7']],
  '42cursus-kfs-9': [1850, -813, ['42cursus-kfs-8']],
  '42cursus-kfs-x': [1720, -907, ['42cursus-kfs-9']],
  '42cursus-42sh': [2060, -130],
  '42cursus-corewar': [2193, -33],
  '42cursus-doom-nukem': [2142, 123],
  '42cursus-zappy': [1978, 123],
  '42cursus-rt': [1927, -33],

  // Right.
  '42cursus-taskmaster': [1400, -590, ['daemonRow']],
  '42cursus-matt-daemon': [1640, -590, ['42cursus-taskmaster']],
  nm: [1540, -440, ['unix']],
  '42cursus-ft_select': [1710, -440, ['unix1']],
  '42cursus-ft_script': [1810, -330, ['unix1']],
  '42cursus-ft_ls': [1540, -220, ['unix']],
  '42cursus-malloc': [1350, 0, ['R']],
  '42cursus-lem-ipc': [1540, 0, ['42cursus-malloc']],
  retroemu: [1680, -140, ['42cursus-lem-ipc']],
  '42cursus-nibbler': [1740, 0, ['42cursus-lem-ipc']],
  '42cursus-strace': [1680, 140, ['42cursus-lem-ipc']],
  '42cursus-avaj-launcher': [1400, 300, ['javaRow']],
  '42cursus-swingy': [1600, 300, ['42cursus-avaj-launcher']],
  '42cursus-fix-me': [1800, 300, ['42cursus-swingy']],
  'piscine-object': [1410, 520, ['objectRow']],
  libftpp: [1670, 410, ['objects']],
  '42cursus-abstract-vm': [1880, 410, ['libftpp']],
  abstract_data: [1670, 630, ['objects']],
  '42cursus-piscine-ocaml': [1400, 800, ['ocamlRow']],
  '42cursus-ft_turing': [1610, 800, ['42cursus-piscine-ocaml']],
  '42cursus-ft_ality': [1730, 920, ['42cursus-ft_turing']],
  '42cursus-h42n42': [1830, 800, ['42cursus-ft_turing']],

  // Under the circles.
  '42cursus-rushes': [-80, 1110],
  'ai-rushes': [80, 1110],
  'open-project': [-285, 1290],
  'part_time-i': [-95, 1290],
  'work-experience-i': [95, 1290],
  'startup-experience': [285, 1290],
  'part_time-ii': [-95, 1470],
  'work-experience-ii': [95, 1470],
};

/** Drawn a bit bigger: intra has a way to (draw_big_project). */
const BIG = new Set(['open-project', 'part_time-i', 'part_time-ii', 'work-experience-i', 'work-experience-ii', 'startup-experience']);

/** How far from the middle it goes, to each side. */
export const HALF_WIDTH = 2300;
/** Its middle, from the circles': there's more above them than under. */
export const MIDDLE = -160;

export interface PlacedProject {
  slug: string;
  kind: string;
  state: string;
  x: number;
  y: number;
  by?: { parent_id: number; points: Point[] }[];
}

const pointOf = (name: string): Point => {
  const [x, y] = ROOTS[name] ?? JOINTS[name] ?? PLACES[name];
  return [x, y];
};

/** From a project to the one it hangs from, or along the branch to the circle. */
function wayTo([from, ...bends]: From, end: Point): Point[] {
  const points = [end, ...[...bends].reverse(), pointOf(from)];
  for (let joint = JOINTS[from]; joint; joint = JOINTS[joint[2]]) points.push(pointOf(joint[2]));
  return points;
}

/** Projects of the common core you do one of, next to each other on their circle. */
export interface Choice {
  slugs: string[];
  /** Of that circle. */
  center: { x: number; y: number };
  radius: number;
  /** Their angles, in radians: the first's and the last's. */
  from: number;
  to: number;
}

/** Moves the projects around the circles to their place, with their links, before intra draws them. */
export function placeProjects(projects: PlacedProject[], center: { x: number; y: number }): Choice[] {
  const at = ([x, y]: Point): Point => [center.x + x, center.y + y];
  let unknown = 0;
  for (const project of projects) {
    const far = Math.hypot(project.x - center.x, project.y - center.y);
    // Not the common core's, nor those of another version of it, which intra puts far away.
    if (project.kind.startsWith('inner_') || far > 4000) continue;
    const place = PLACES[project.slug];
    if (!place) {
      // Newer than this list: in rows at the bottom, without a link.
      [project.x, project.y] = at([((unknown % 9) - 4) * 170, 1660 + Math.floor(unknown / 9) * 150]);
      project.by = [];
      unknown++;
      continue;
    }
    const [x, y, ...ways] = place;
    const before = project.by ?? [];
    [project.x, project.y] = at([x, y]);
    // A link's colour depends on the project it comes from: intra's is kept.
    project.by = ways.map((from, i) => ({ parent_id: before[i]?.parent_id ?? 0, points: wayTo(from, [x, y]).map(at) }));
    if (BIG.has(project.slug)) project.kind = 'big_project';
  }
  const choices = spreadChoices(projects, center);
  // Lines share the way to the circle, and the last one drawn shows: the furthest you've got there.
  projects.sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state));
  return choices;
}

const ORDER = ['unavailable', 'fail', 'not_recommended', 'available', 'in_progress', 'done'];

/** Between the middles of two projects of the common core you choose from: their tags fit too. */
const CHOICE_GAP = 142;

/** Intra draws those over each other (cub3d and miniRT): further apart, on the same circle. */
function spreadChoices(projects: PlacedProject[], center: { x: number; y: number }): Choice[] {
  const choices: Choice[] = [];
  const left = projects.filter((p) => p.kind === 'inner_linked');
  while (left.length) {
    const group = [left.pop()!];
    for (const one of group) {
      for (const other of [...left]) {
        if (Math.hypot(one.x - other.x, one.y - other.y) < 110) group.push(...left.splice(left.indexOf(other), 1));
      }
    }
    if (group.length < 2) continue;
    // Angles from the first one's, so that none is cut by the turn from 180° to -180°.
    const radius = Math.hypot(group[0].x - center.x, group[0].y - center.y);
    const first = Math.atan2(group[0].y - center.y, group[0].x - center.x);
    const turned = group.map((project) => {
      const angle = Math.atan2(project.y - center.y, project.x - center.x) - first;
      return { project, angle: Math.atan2(Math.sin(angle), Math.cos(angle)) };
    });
    turned.sort((a, b) => a.angle - b.angle);
    const middle = first + (turned[0].angle + turned[turned.length - 1].angle) / 2;
    const step = 2 * Math.asin(CHOICE_GAP / 2 / radius);
    turned.forEach(({ project }, i) => {
      const angle = middle + (i - (turned.length - 1) / 2) * step;
      project.x = center.x + radius * Math.cos(angle);
      project.y = center.y + radius * Math.sin(angle);
    });
    const half = ((turned.length - 1) / 2) * step;
    choices.push({ slugs: turned.map((t) => t.project.slug), center, radius, from: middle - half, to: middle + half });
  }
  return choices;
}
