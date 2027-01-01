// A campus's running coalition tournament: the 42cursus coalitions, and every point won or lost since it began.
// 42's API doesn't say when that was (bloc_deadlines is refused), but a new tournament sets the scores back to
// zero: it began where the points, added up from the newest, make the coalitions' scores (findStart).
// The first load reads a few dozen pages of points, a minute or two, so nobody waits on it: get() starts it and
// says it's pending. After that a refresh only reads the new ones (usually two requests), at most every 10
// minutes, behind whoever asks. Who is in which coalition is read again twice a day, or when someone new scores.
// Students' own points are added up from theirs, so they always agree with the list. Kept in Postgres.
import type { FtApi } from '../lib/ft-api.ts';
import type { Db, Tournament, TournamentPoint } from '../db/db.ts';

const CURSUS = 21; // 42cursus
const PER_PAGE = 100;
const MAX_PAGES = 200;
const STALE_MS = 10 * 60_000;
const ROSTER_MS = 12 * 3_600_000;
const NEWCOMER_MS = 3_600_000; // someone unknown scored: look again, but not more often than this
const RELOAD_MS = 6 * 3_600_000; // the points stopped making the scores: read them all again, at most this often
export const TOURNAMENT_RETRY_MS = 5 * 60_000; // after a failed refresh, before the next try

interface ApiCoalition {
  id: number;
  name: string;
  slug: string;
  color: string | null;
  image_url: string | null;
  cover_url: string | null;
  score: number;
  user_id: number | null;
}
interface ApiBloc {
  id: number;
  updated_at: string;
  coalitions?: ApiCoalition[];
}
interface ApiScore {
  id: number;
  coalition_id: number;
  coalitions_user_id: number | null;
  scoreable_type: string | null;
  value: number;
  reason: string | null;
  created_at: string;
}
interface ApiUser {
  id: number;
  login: string;
  usual_full_name?: string | null;
  displayname?: string | null;
  image?: { link?: string | null; versions?: { small?: string | null; medium?: string | null; large?: string | null } | null } | null;
}

export type PointKind = 'project' | 'exam' | 'evaluation' | 'dollars' | 'logtime' | 'patronage' | 'service' | 'other';

/** What a point was for; 'other' is what staff give by hand (events, contests, tutoring), named in its reason. */
export function kindOf(type: string | null, reason: string): PointKind {
  if (/\bexam\b/i.test(reason)) return 'exam';
  switch (type) {
    case 'ProjectsUser': return 'project';
    case 'ScaleTeam': return 'evaluation';
    case 'Transaction': return 'dollars';
    case 'Location': return 'logtime';
    case 'PatronagesReport': return 'patronage';
    case 'CommunityService': return 'service';
    default: return 'other';
  }
}

type Scores = Map<number, number>; // coalition id → its score

/** How far the points are from making the scores (a few are always new or corrected meanwhile). */
function off(points: TournamentPoint[], count: number, scores: Scores): number {
  const left = new Map(scores);
  for (let i = 0; i < count; i++) left.set(points[i].coalition, (left.get(points[i].coalition) ?? 0) - points[i].value);
  return [...left.values()].reduce((a, x) => a + Math.abs(x), 0);
}
const slack = (scores: Scores) => Math.max(60, 0.02 * [...scores.values()].reduce((a, x) => a + Math.abs(x), 0));
const since = (points: TournamentPoint[], start: number) => points.findLastIndex((p) => p.at >= start) + 1;

/**
 * How many of `points` (newest first) are this tournament's, and when it began. `hints` are likely starts (the
 * one we knew, the bloc's last change), taken if the points since then make the scores. Otherwise it's where they
 * come closest; `exact` is false if that isn't close either.
 */
export function findStart(points: TournamentPoint[], scores: Scores, hints: number[]): { count: number; start: number; exact: boolean } {
  const near = slack(scores);
  for (const start of hints) {
    const count = since(points, start);
    if (off(points, count, scores) <= near) return { count, start, exact: true };
  }
  const left = new Map(scores);
  let sum = [...left.values()].reduce((a, x) => a + Math.abs(x), 0);
  let best = sum;
  let count = 0;
  points.forEach((p, i) => {
    const was = left.get(p.coalition) ?? 0;
    left.set(p.coalition, was - p.value);
    sum += Math.abs(was - p.value) - Math.abs(was);
    if (sum < best) [best, count] = [sum, i + 1];
  });
  return { count, start: points[count - 1]?.at ?? Date.now(), exact: best <= near };
}

/** What get() has: the tournament, the first load still running, it failed (until `retryAt`), or no coalitions there. */
export type TournamentResult =
  | { status: 'ready'; tournament: Tournament }
  | { status: 'pending' }
  | { status: 'none' }
  | { status: 'failed'; retryAt: number };

export class CampusTournaments {
  readonly #api: FtApi;
  readonly #db: Db | undefined;
  #memory = new Map<number, Tournament | null>(); // null: no coalitions at that campus
  #inflight = new Map<number, Promise<void>>();
  #failedAt = new Map<number, number>();

  constructor(api: FtApi, db: Db | undefined) {
    this.#api = api;
    this.#db = db;
  }

  async #all<T>(path: string): Promise<T[]> {
    const out: T[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const batch = await this.#api.get<T[]>(`${path}per_page=${PER_PAGE}&page=${page}`);
      out.push(...batch);
      if (batch.length < PER_PAGE) break;
    }
    return out;
  }

  /** The bloc's points, newest first: until one of `known`, or else until `enough`. */
  async #points(bloc: number, known: Set<number>, enough: (points: TournamentPoint[]) => boolean): Promise<TournamentPoint[]> {
    const out = new Map<number, TournamentPoint>(); // by id: a new point moves the others to the next page
    for (let page = 1; page <= MAX_PAGES; page++) {
      const batch = await this.#api.get<ApiScore[]>(`/v2/blocs/${bloc}/scores?sort=-created_at&per_page=${PER_PAGE}&page=${page}`);
      let met = false;
      for (const s of batch) {
        if (known.has(s.id)) met = true;
        else out.set(s.id, { id: s.id, member: s.coalitions_user_id, coalition: s.coalition_id, value: s.value, kind: kindOf(s.scoreable_type, s.reason ?? ''), reason: s.reason ?? '', at: Date.parse(s.created_at) });
      }
      if (met || batch.length < PER_PAGE || (!known.size && enough([...out.values()]))) break;
    }
    return [...out.values()];
  }

  async #roster(coalitions: ApiCoalition[]): Promise<Tournament['roster']> {
    const roster: Tournament['roster'] = [];
    for (const c of coalitions) {
      const users = new Map((await this.#all<ApiUser>(`/v2/coalitions/${c.id}/users?sort=id&`)).map((u) => [u.id, u]));
      for (const m of await this.#all<{ id: number; user_id: number }>(`/v2/coalitions/${c.id}/coalitions_users?`)) {
        const u = users.get(m.user_id);
        if (u) roster.push({ id: m.id, user: u.id, login: u.login, name: u.usual_full_name || u.displayname || u.login, image: u.image?.versions?.small ?? u.image?.link ?? null, photo: (u.id === c.user_id ? u.image?.versions?.large : null) ?? u.image?.versions?.medium ?? null, coalition: c.id });
      }
    }
    return roster;
  }

  async #load(campusId: number, old: Tournament | null | undefined): Promise<Tournament | null> {
    const now = Date.now();
    const blocs = await this.#api.get<ApiBloc[]>(`/v2/blocs?filter[campus_id]=${campusId}&filter[cursus_id]=${CURSUS}`);
    const bloc = blocs.filter((b) => b.coalitions?.length).sort((a, b) => b.id - a.id)[0];
    if (!bloc) return null;
    const scores: Scores = new Map(bloc.coalitions!.map((c) => [c.id, c.score]));
    const changed = Date.parse(bloc.updated_at);
    const before = old?.blocId === bloc.id ? old : undefined;
    const readAll = () =>
      this.#points(bloc.id, new Set(), (p) => {
        if (p.at(-1)!.at < changed && off(p, since(p, changed), scores) <= slack(scores)) return true;
        const sums = new Map<number, number>();
        for (const x of p) sums.set(x.coalition, (sums.get(x.coalition) ?? 0) + x.value);
        return [...scores].every(([id, score]) => (sums.get(id) ?? 0) > score * 1.1 + 50); // well past the start
      });
    let fullAt = before?.fullAt ?? now;
    let points = before?.points.length
      ? [...(await this.#points(bloc.id, new Set(before.points.map((p) => p.id)), () => false)), ...before.points]
      : await readAll();
    points.sort((a, b) => b.at - a.at || b.id - a.id);
    let found = findStart(points, scores, [...(before ? [before.start] : []), changed]);
    if (before && !found.exact && now - before.fullAt > RELOAD_MS) {
      points = await readAll();
      points.sort((a, b) => b.at - a.at || b.id - a.id);
      found = findStart(points, scores, [changed]);
      fullAt = now;
    }
    if (!found.exact) console.error('tournament points do not make the scores', campusId);
    points = points.slice(0, found.count);

    const known = new Set(before?.roster.map((m) => m.id));
    const age = now - (before?.rosterAt ?? 0);
    const newcomer = points.some((p) => p.member !== null && !known.has(p.member));
    const fresh = before && age < ROSTER_MS && !(newcomer && age > NEWCOMER_MS);
    return {
      blocId: bloc.id,
      start: found.start,
      refreshedAt: now,
      fullAt,
      coalitions: bloc.coalitions!.map((c) => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
        color: /^#[0-9a-f]{6}$/i.test(c.color ?? '') ? c.color! : '#888888',
        image: c.image_url,
        cover: c.cover_url,
        score: c.score,
        master: c.user_id,
      })),
      roster: fresh ? before.roster : await this.#roster(bloc.coalitions!),
      rosterAt: fresh ? before.rosterAt : now,
      points,
    };
  }

  #refresh(campusId: number, old: Tournament | null | undefined) {
    const p = this.#load(campusId, old)
      .then(async (t) => {
        this.#memory.set(campusId, t);
        this.#failedAt.delete(campusId);
        // Not being able to store it doesn't cost us the list.
        if (t) await this.#db?.saveTournament(campusId, t).catch((e) => console.error('tournament not saved', campusId, e));
      })
      .catch((e) => {
        this.#failedAt.set(campusId, Date.now());
        console.error('tournament refresh failed', campusId, e);
      })
      .finally(() => this.#inflight.delete(campusId));
    this.#inflight.set(campusId, p);
  }

  /** The campus's tournament (refreshed behind when stale), or why there's none to show. */
  async get(campusId: number): Promise<TournamentResult> {
    let hit = this.#memory.get(campusId);
    if (hit === undefined) {
      const stored = await this.#db?.getTournament(campusId);
      hit = this.#memory.get(campusId); // a load may have finished meanwhile
      if (hit === undefined && stored) this.#memory.set(campusId, (hit = stored));
    }
    const failedAt = this.#failedAt.get(campusId);
    const retryAt = failedAt === undefined ? 0 : failedAt + TOURNAMENT_RETRY_MS;
    const due = hit === undefined || (hit && Date.now() - hit.refreshedAt > STALE_MS);
    if (due && !this.#inflight.has(campusId) && Date.now() >= retryAt) this.#refresh(campusId, hit);
    if (hit) return { status: 'ready', tournament: hit };
    if (hit === null) return { status: 'none' };
    return this.#inflight.has(campusId) ? { status: 'pending' } : { status: 'failed', retryAt };
  }
}

/**
 * What the extension gets. Only who scored is named: everyone else is just in `members`. A point is
 * [index in people (-1: left the coalition), index in coalitions, value, kind, index in reasons, unix seconds].
 */
export function tournamentView(t: Tournament, viewer: string) {
  const scorers = new Set(t.points.map((p) => p.member));
  const masters = new Set(t.coalitions.map((c) => c.master));
  const order = new Map(t.coalitions.map((c, i) => [c.id, i]));
  const people = t.roster.filter((m) => scorers.has(m.id));
  const index = new Map(people.map((m, i) => [m.id, i]));
  const reasons: string[] = [];
  const reasonAt = new Map<string, number>();
  const person = (m: Tournament['roster'][number]) => ({ login: m.login, name: m.name, image: m.image, coalition: order.get(m.coalition) ?? -1 });
  // The viewer and the first 30 of each coalition, of the tournament and of the last 7 days: their cards have a large photo.
  const first = new Set(people.filter((m) => m.login === viewer).map((m) => m.id));
  for (const from of [0, Date.now() - 7 * 86_400_000]) {
    const sums = new Map<number, number>();
    for (const p of t.points) if (p.member !== null && p.at >= from) sums.set(p.member, (sums.get(p.member) ?? 0) + p.value);
    for (const c of t.coalitions)
      for (const m of people.filter((x) => x.coalition === c.id).sort((a, b) => (sums.get(b.id) ?? 0) - (sums.get(a.id) ?? 0)).slice(0, 30)) first.add(m.id);
  }
  const leaders = new Map(t.roster.filter((m) => masters.has(m.user)).map((m) => [m.user, { ...person(m), photo: m.photo }]));
  return {
    blocId: t.blocId,
    start: new Date(t.start).toISOString(),
    refreshedAt: new Date(t.refreshedAt).toISOString(),
    coalitions: t.coalitions.map(({ master, ...c }) => ({
      ...c,
      members: t.roster.filter((m) => m.coalition === c.id).length,
      master: master === null ? null : (leaders.get(master) ?? null),
    })),
    people: people.map((m) => (first.has(m.id) ? { ...person(m), photo: m.photo } : person(m))),
    reasons,
    points: t.points.map((p) => {
      let r = reasonAt.get(p.reason);
      if (r === undefined) {
        r = reasons.push(p.reason) - 1;
        reasonAt.set(p.reason, r);
      }
      return [p.member === null ? -1 : (index.get(p.member) ?? -1), order.get(p.coalition) ?? -1, p.value, p.kind, r, Math.floor(p.at / 1000)];
    }),
  };
}
