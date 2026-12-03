// Geometry for the Milestones rings: nested circles that all touch at the bottom point (0, 0), one band
// per milestone (the innermost is a disk), transcenders in one more band outside. Students sit on a
// fixed hex grid; a band grows until enough grid points fit inside it, so a crowded milestone is thicker.

export const DOT = 11; // a student's photo radius
const COL = 30; // grid spacing
const ROW = 34; // rows are taller: the login sits under the photo
const EDGE = 16; // a student's distance from a band's edges
const MIN = 26; // the thinnest a band gets (at its top)
const STEP = 8;

export interface Band {
  r: number; // outer circle radius, centre (0, -r)
  inner: number; // the previous band's radius (0 for the disk)
  points: { x: number; y: number }[]; // one per student, in band order
}

const inside = (x: number, y: number, r: number) => Math.hypot(x, y + r);

/** Grid points that fit in the band between radii `inner` and `r`, left of the label at its top. */
function candidates(inner: number, r: number) {
  const out: { x: number; y: number; a: number }[] = [];
  const top = -2 * r;
  for (let j = 0; -j * ROW >= top; j++) {
    const y = -j * ROW - EDGE;
    const off = j % 2 ? COL / 2 : 0;
    for (let x = -Math.floor(r / COL) * COL - off; x <= r; x += COL) {
      if (inside(x, y, r) > r - EDGE) continue;
      if (inner && inside(x, y, inner) < inner + EDGE) continue;
      if (Math.abs(x) < 70 && y < top + 40) continue; // the band's name
      out.push({ x, y, a: Math.atan2(x, y + r) });
    }
  }
  return out.sort((p, q) => p.a - q.a);
}

/** How high up its band a point is: 0 at the bottom, where the circles touch, 1 at the top (under the
 * band's name), by its angle around the band's centre. */
const height = (p: { x: number; y: number }, r: number) => Math.abs(Math.atan2(p.x, p.y + r)) / Math.PI;

/** Lays out bands for the given students' levels (innermost band first). Within a band, the lower a
 * student's level the lower down, the higher the nearer the top (under the band's name); `points`
 * follow the order of `levels`. */
export function layout(levels: number[][]): Band[] {
  const bands: Band[] = [];
  let inner = 0;
  for (const lv of levels) {
    const n = lv.length;
    let r = inner + (inner ? MIN : 60);
    let pts = candidates(inner, r);
    while (pts.length < n) {
      r += STEP;
      pts = candidates(inner, r);
    }
    // Spread the students over the band's free points, evenly by angle.
    const step = n ? pts.length / n : 0;
    const chosen = Array.from({ length: n }, (_, i) => pts[Math.floor(i * step)]);
    // The lowest points to the lowest levels, the top ones to the highest.
    const byDepth = chosen.map((p) => ({ p, t: height(p, r) })).sort((a, b) => a.t - b.t);
    const byLevel = lv.map((l, i) => ({ l, i })).sort((a, b) => a.l - b.l);
    const points: { x: number; y: number }[] = new Array(n);
    byLevel.forEach(({ i }, k) => (points[i] = byDepth[k].p));
    bands.push({ r, inner, points });
    inner = r;
  }
  return bands;
}

/** Pisciners in a funnel under the rings, its tip at their bottom point (0, 0): one in the first row, two
 * more in each next one. The highest levels nearest the tip; `points` follow the order of `levels`. */
export function funnel(levels: number[]) {
  const order = levels.map((l, i) => ({ l, i })).sort((a, b) => b.l - a.l);
  const points: { x: number; y: number }[] = new Array(levels.length);
  let row = 0;
  let k = 0;
  while (k < order.length) {
    const inRow = Math.min(2 * row + 1, order.length - k);
    const y = 34 + row * ROW;
    // Centre outward: 0, -1, +1, -2, +2, …
    for (let j = 0; j < inRow; j++) {
      const off = j === 0 ? 0 : (j % 2 ? -1 : 1) * Math.ceil(j / 2);
      points[order[k++].i] = { x: off * COL, y };
    }
    row++;
  }
  const rows = row;
  return { points, bottom: 34 + (rows - 1) * ROW, half: (rows - 1) * COL };
}

const GAP = 34; // the spacing between alumni (photo and login) right at the label
const SPREAD = 1 / 300; // and how much it grows with distance from it: +100% every 300 units

/** Alumni around the "Alumni" label, just above the outer circle (radius `r`, centre (0, -r)), with no
 * band: the first (newest) nearest the label, each next one in the nearest free spot, so older ones end
 * up farther away. The farther from the label, the more room each one gets, so they thin out. Returns
 * their points (in the given order) and the farthest distance from the centre. */
export function scatter(r: number, n: number) {
  const label = { x: 0, y: -2 * r - 22 };
  const placed: { x: number; y: number }[] = [];
  const gap = (d: number) => GAP * (1 + d * SPREAD);
  // Candidate spots on a fine grid around the label, nearest first; a spot that's blocked once stays
  // blocked (others only get added), so one pass places everyone. Widen the grid if it runs out.
  for (let half = 600; placed.length < n; half *= 1.6) {
    placed.length = 0;
    const spots: { x: number; y: number; d: number }[] = [];
    for (let x = -half; x <= half; x += 8)
      for (let y = label.y - half; y <= label.y + half; y += 8) {
        if (Math.hypot(x, y + r) < r + 30) continue; // inside the outer circle
        if (Math.abs(x) < 70 && Math.abs(y - label.y) < 20) continue; // the label itself
        spots.push({ x, y, d: Math.hypot(x - label.x, y - label.y) });
      }
    spots.sort((p, q) => p.d - q.d);
    for (const s of spots) {
      if (placed.length === n) break;
      const g = gap(s.d);
      if (placed.every((p) => Math.hypot(p.x - s.x, p.y - s.y) >= g)) placed.push({ x: s.x, y: s.y });
    }
  }
  const far = placed.reduce((m, p) => Math.max(m, Math.hypot(p.x, p.y + r)), r);
  return { points: placed, far };
}
