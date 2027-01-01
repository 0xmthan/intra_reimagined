// The Milestones window's piscine filter: everyone by the kickoff they started the Common Core at, and in it
// by the piscine they came from (a kickoff takes the successful ones of two piscines or more).
import type { MilestoneStudent } from '../profile/data';

export interface Choice { key: string; label: string; students: Set<MilestoneStudent> }
/** A kickoff: everyone in it first, then one choice per piscine. */
export interface Kickoff { label: string; choices: Choice[] }

const DAY = 86_400_000;
const ALONE = 3; // fewer than this on a day isn't a kickoff: they started late, or early
const NEAR = 31 * DAY; // and belong to the kickoff this close, if there's one
const SMALL = 0.1; // a piscine with less than this share of a kickoff goes under "Other piscines" (retakers)

/** "2026-07" or "2026-07-15" → "July 2026". */
const month = (ym: string) =>
  new Date(`${ym.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });

function by<K>(list: MilestoneStudent[], key: (s: MilestoneStudent) => K) {
  const out = new Map<K, MilestoneStudent[]>();
  for (const s of list) {
    const k = key(s);
    const group = out.get(k);
    if (group) group.push(s);
    else out.set(k, [s]);
  }
  return out;
}

const choice = (key: string, name: string, list: MilestoneStudent[]): Choice => ({ key, label: `${name} · ${list.length}`, students: new Set(list) });

/** Newest first; empty if the server doesn't say when anyone started. */
export function kickoffs(students: MilestoneStudent[]): Kickoff[] {
  const days = by(students.filter((s) => s.kickoff && !s.piscine), (s) => s.kickoff!);
  if (!days.size) return [];
  const real = [...days].filter(([, l]) => l.length >= ALONE).map(([day]) => day);
  const groups = new Map(real.map((day) => [day, [...days.get(day)!]]));
  const rest: MilestoneStudent[] = [];
  for (const [day, list] of days) {
    if (groups.has(day)) continue;
    const away = (d: string) => Math.abs(Date.parse(d) - Date.parse(day));
    const near = real.filter((d) => away(d) <= NEAR).sort((a, b) => away(a) - away(b))[0];
    (near ? groups.get(near)! : rest).push(...list);
  }
  const out: Kickoff[] = [];
  const now = students.filter((s) => s.piscine);
  if (now.length) out.push({ label: 'No kickoff yet', choices: [choice('now', 'In the piscine now', now)] });
  for (const [day, list] of [...groups].sort(([a], [b]) => b.localeCompare(a))) {
    const pools = [...by(list, (s) => s.pool ?? '')].sort(([a], [b]) => b.localeCompare(a));
    const big = pools.filter(([pool, l]) => pool && l.length >= list.length * SMALL);
    const small = pools.filter((p) => !big.includes(p)).flatMap(([, l]) => l);
    const choices = [choice(day, `${month(day)} kickoff`, list)];
    for (const [pool, l] of big) choices.push(choice(`${day} ${pool}`, `${month(pool)} piscine`, l));
    if (small.length) choices.push(choice(`${day} other`, 'Other piscines', small));
    out.push({ label: `Kickoff ${month(day)}`, choices });
  }
  if (rest.length) out.push({ label: 'Other kickoffs', choices: [choice('other', 'Started on their own', rest)] });
  return out;
}
