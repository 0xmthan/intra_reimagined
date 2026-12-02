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

/** Lays out bands for the given student counts (innermost first). */
export function layout(counts: number[]): Band[] {
  const bands: Band[] = [];
  let inner = 0;
  for (const n of counts) {
    let r = inner + (inner ? MIN : 60);
    let pts = candidates(inner, r);
    while (pts.length < n) {
      r += STEP;
      pts = candidates(inner, r);
    }
    // Spread the students over the band's free points, evenly by angle.
    const step = n ? pts.length / n : 0;
    const points = Array.from({ length: n }, (_, i) => pts[Math.floor(i * step)]);
    bands.push({ r, inner, points });
    inner = r;
  }
  return bands;
}
