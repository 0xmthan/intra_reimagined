// Pixel art for the Holy Graph's tags (holy-graph.ts), as SVG path data for paper.js: one square per
// '#', in the graph's own units.

/** Three people: the one in front, and the two behind (drawn fainter). */
export const FRONT = [
  '.....###.....',
  '.....###.....',
  '.....###.....',
  '.............',
  '....#####....',
  '...#######...',
  '...#######...',
];
export const BEHIND = [
  '.............',
  '.##.......##.',
  '####.....####',
  '####.....####',
  '.##.......##.',
  '##.........##',
  '##.........##',
];

/** 3 × 5 letters: only what an XP number, a team's size and "PICK 1" need. */
const LETTERS: Record<string, string[]> = {
  '0': ['###', '#.#', '#.#', '#.#', '###'],
  '1': ['.#.', '##.', '.#.', '.#.', '###'],
  '2': ['###', '..#', '###', '#..', '###'],
  '3': ['###', '..#', '.##', '..#', '###'],
  '4': ['#.#', '#.#', '###', '..#', '..#'],
  '5': ['###', '#..', '###', '..#', '###'],
  '6': ['###', '#..', '###', '#.#', '###'],
  '7': ['###', '..#', '..#', '.#.', '.#.'],
  '8': ['###', '#.#', '###', '#.#', '###'],
  '9': ['###', '#.#', '###', '..#', '###'],
  '.': ['.', '.', '.', '.', '#'],
  '–': ['..', '..', '##', '..', '..'],
  ' ': ['.', '.', '.', '.', '.'],
  k: ['#..', '#.#', '##.', '##.', '#.#'],
  X: ['#.#', '#.#', '.#.', '#.#', '#.#'],
  P: ['###', '#.#', '###', '#..', '#..'],
  I: ['###', '.#.', '.#.', '.#.', '###'],
  C: ['###', '#..', '#..', '#..', '###'],
  K: ['#.#', '#.#', '##.', '#.#', '#.#'],
};

/** A text's pixels, a column apart; letters we don't have are left out. */
export function pixelText(text: string): string[] {
  const letters = [...text].map((c) => LETTERS[c]).filter(Boolean);
  return [0, 1, 2, 3, 4].map((row) => letters.map((l) => l[row]).join('.'));
}

const n = (value: number) => +value.toFixed(3);

/** `rows` drawn from x, y with pixels of `unit`: a rectangle for each run of them. */
export function pixelPath(rows: string[], x: number, y: number, unit: number): string {
  let path = '';
  rows.forEach((row, j) => {
    for (const run of row.matchAll(/#+/g)) {
      const width = run[0].length * unit;
      path += `M${n(x + run.index * unit)} ${n(y + j * unit)}h${n(width)}v${n(unit)}h${n(-width)}z`;
    }
  });
  return path;
}

/** A box with a pixel missing at each corner. */
export function pixelBox(x: number, y: number, width: number, height: number, unit: number): string {
  const [w, h, u] = [n(width - 2 * unit), n(height - 2 * unit), n(unit)];
  return `M${n(x + unit)} ${n(y)}h${w}v${u}h${u}v${h}h${-u}v${u}h${-w}v${-u}h${-u}v${-h}h${u}z`;
}
