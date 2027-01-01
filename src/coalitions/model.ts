// The coalition tournament as the Coalitions page shows it: points per day, per student and per reason,
// worked out from the server's list (GET /v1/coalitions).
import type { Point, Tournament, TournamentPerson } from '../profile/data';

const DAY = 86_400_000;
const WEEK = 7 * DAY;

export interface Person extends TournamentPerson { points: number; week: number; rank: number }
export interface Entry extends Point { who: Person | undefined; day: number }
/** Points per day since the start, added up, and every change of that total: [when, in days since the start; the new total]. */
export interface Series { name: string; color: string; days: number[]; total: number[]; steps: [number, number][]; dashed?: boolean }
export interface Coalition extends Series {
  index: number;
  id: number;
  slug: string;
  image: string | null;
  cover: string | null;
  brand: string;
  score: number;
  members: number;
  master: TournamentPerson | null;
  week: number;
  place: number;
  people: Person[];
  entries: Entry[];
}
export interface Model { days: number; on: (day: number) => Date; date: (day: number) => string; coalitions: Coalition[]; people: Person[]; entries: Entry[] }

// Lines cross each other, so they need colors everyone can tell apart: some of 42's look the same to
// colorblind people. Theirs, in dark and light mode; any other coalition's only gets a readable lightness.
const SHADES: Record<string, [string, string]> = {
  '#ff0000': ['#d9363e', '#b81f2c'],
  '#ffaa00': ['#d08c10', '#b87400'],
  '#0080cc': ['#3987e5', '#1f78c1'],
  '#00cc00': ['#3db57f', '#2a9a68'],
};
const shade = (c: string) => {
  const light = document.documentElement.dataset.irMode === 'light';
  return SHADES[c.toLowerCase()]?.[light ? 1 : 0] ?? `oklch(from ${c} clamp(0.5, l, 0.72) c h)`;
};

/** A color for a line beside that coalition's: purple, but gold by a blue one, which colorblind people can't tell from purple. */
export function beside(c: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  return b > r && b >= g ? shade('#ffaa00') : '#8b5cf6';
}

const midnight = (at: number) => new Date(at).setHours(0, 0, 0, 0);

function series(entries: Entry[], days: number) {
  const perDay: number[] = Array(days).fill(0);
  for (const e of entries) perDay[e.day] += e.value;
  let sum = 0;
  const total = perDay.map((v) => (sum += v));
  const when = (at: number, day: number) => day + Math.min(1, (at - midnight(at)) / DAY);
  let now = 0;
  const steps = [...entries].reverse().map((e): [number, number] => [when(e.at, e.day), (now += e.value)]); // oldest first
  return { days: perDay, total, steps: [[0, 0], ...steps, [when(Date.now(), days - 1), now]] as [number, number][] };
}

/** Points by kind, most first. */
export function byKind(entries: Entry[]): [Point['kind'], number][] {
  const out = new Map<Point['kind'], number>();
  for (const e of entries) out.set(e.kind, (out.get(e.kind) ?? 0) + e.value);
  return [...out].sort((a, b) => b[1] - a[1]);
}

export function own(entries: Entry[], days: number, color: string): Series {
  return { name: 'You', color, ...series(entries, days) };
}

/** What the average of these people got, of those with points. */
export function average(name: string, color: string, people: Person[], entries: Entry[], days: number): Series {
  const them = new Set(people);
  const s = series(entries.filter((e) => e.who && them.has(e.who)), days);
  const n = Math.max(1, people.filter((p) => p.points > 0).length);
  const each = (v: number) => v / n; // rounded only when shown: a week adds up its days
  return { name, color, days: s.days.map(each), total: s.total.map(each), steps: s.steps.map(([at, v]) => [at, each(v)]) };
}

export function model(t: Tournament): Model {
  const now = Date.now();
  const first = midnight(Math.min(t.start, t.points.at(-1)?.at ?? t.start));
  const dayOf = (at: number) => Math.max(0, Math.round((midnight(at) - first) / DAY)); // rounded: a day can have 23 or 25 hours
  const days = Math.max(dayOf(now), ...t.points.slice(0, 1).map((p) => dayOf(p.at))) + 1;
  const people: Person[] = t.people.map((p) => ({ ...p, points: 0, week: 0, rank: 0 }));
  const entries: Entry[] = t.points.map((p) => ({ ...p, who: people[p.person], day: dayOf(p.at) }));
  for (const e of entries) {
    if (!e.who) continue;
    e.who.points += e.value;
    if (now - e.at < WEEK) e.who.week += e.value;
  }
  const order = [...t.coalitions].sort((a, b) => b.score - a.score);
  const coalitions = t.coalitions.map((c, index): Coalition => {
    const mine = entries.filter((e) => e.coalition === index);
    const members = people.filter((p) => p.coalition === index).sort((a, b) => b.points - a.points);
    // The same points, the same rank.
    members.forEach((p, i) => (p.rank = i && members[i - 1].points === p.points ? members[i - 1].rank : i + 1));
    return {
      ...c,
      index,
      brand: c.color,
      color: shade(c.color),
      ...series(mine, days),
      week: mine.reduce((a, e) => a + (now - e.at < WEEK ? e.value : 0), 0),
      place: order.indexOf(c) + 1,
      people: members,
      entries: mine,
    };
  });
  const on = (day: number) => {
    const d = new Date(first);
    d.setDate(d.getDate() + day);
    return d;
  };
  const date = (day: number) => on(day).toLocaleDateString('en', { day: 'numeric', month: 'short' });
  return { days, on, date, coalitions: coalitions.sort((a, b) => a.place - b.place), people, entries };
}
