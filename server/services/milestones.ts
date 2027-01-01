// Where each active student at a campus is on the Common Core, for the milestone rings. 42 has no
// milestone field, but each milestone ends with a Common Core rank quest (rank 00 closes milestone 0,
// rank 01 milestone 1, …), so a student's milestone is one past the highest rank they validated.
// Rank 06 or the "common-core" quest validated (or the Transcender grade) means transcended.
// Blackholed students are left out, frozen ones aren't: 42 ends the cursus of the blackholed (end_at). Their
// blackholed_at says nothing: it isn't updated for extra days, so it can be long past for someone still in. A few pages of cursus_users plus a few per rank quest: kept in
// Postgres and refreshed every 6 hours in the background. The first load takes a minute or two, so
// nobody waits on it: get() starts it and says it's pending (the route answers 202). A refresh that
// fails isn't tried again for RETRY_MS: a stale list is served meanwhile, and with none at all get()
// says it failed (the route answers 502) instead of pending forever.
// Curriculum: both Common Cores live in cursus 21 (and both start with libft), so it's read from what
// a student does now, then from when they started: anyone registered in a project only the new
// (Python) Common Core has is on it, whatever their kickoff (someone who came back after a blackhole
// and restarted on it, say). Otherwise, at a campus in NEW_CURRICULUM_FROM, a kickoff (cursus
// begin_at) on or after its first new-curriculum one means new, earlier means old (C/C++); at any
// other campus it's unknown (null).
import type { FtApi } from '../lib/ft-api.ts';
import type { Db, MilestoneStudent } from '../db/db.ts';

const PER_PAGE = 100;
const MAX_PAGES = 50;
const STALE_MS = 6 * 3_600_000;
export const MILESTONES_RETRY_MS = 5 * 60_000; // after a failed refresh, before the next try
const CURSUS = 21; // 42cursus
const PISCINE = 9; // C Piscine: the ones in it now are shown below milestone 0
/** Quest ids of Common Core ranks 00–05 (cursus 21). */
const RANKS = [44, 45, 46, 47, 48, 49];
/** Rank 06 (the optional and the main quest) and the "common-core" quest: done with the Common Core. */
const DONE = [106, 141, 37];
/** Projects only the new Common Core has: 42next-born2beroot, 42next-push_swap, 42next-exam-rank-02, python-module-00. */
const NEW_PROJECTS = [2686, 2687, 2708, 2690];
/** Campus id → its first new-curriculum kickoff (UTC day). */
const NEW_CURRICULUM_FROM: Record<number, string> = {
  49: '2026-01-05', // Istanbul
};

interface CursusUser {
  begin_at: string | null;
  grade: string | null;
  level: number;
  end_at: string | null;
  user: {
    login: string;
    kind?: string;
    'active?'?: boolean;
    'alumni?'?: boolean;
    alumnized_at?: string | null;
    pool_month?: string | null;
    pool_year?: string | null;
    image?: { link?: string | null; versions?: { small?: string | null } | null } | null;
  };
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** A student's piscine as "2026-07". */
function poolOf(u: CursusUser['user']): string | null {
  const m = MONTHS.indexOf(u.pool_month?.toLowerCase() ?? '') + 1;
  return m && /^\d{4}$/.test(u.pool_year ?? '') ? `${u.pool_year}-${String(m).padStart(2, '0')}` : null;
}

type Hit = { students: MilestoneStudent[]; refreshedAt: number };

/** What get() has for a campus: the list, the first load still running, or it failed (until `retryAt`, ms). */
export type MilestonesResult = ({ status: 'ready' } & Hit) | { status: 'pending' } | { status: 'failed'; retryAt: number };

interface ProjectUser {
  user: { login: string };
}

interface QuestUser {
  validated_at: string | null;
  user: { login: string };
}

/** Fewest students on a ring an anonymous user could be, for them to be counted there. */
const ANON_MIN = 3;

/**
 * The list as `me` sees it, with who uses Intra Reimagined (`users`: login → hidden) for its filter. Those who
 * hide their badge aren't marked: `anon` only counts them per ring ('piscine', '0'–'6', 'transcended', 'alumni'),
 * and not on a ring with so few unmarked students that the count would give them away. `irTotal` counts every
 * user, those left out of `anon` too, without saying which ring they're on. You always see yourself.
 */
export function markIrUsers(students: MilestoneStudent[], users: Map<string, boolean>, me: string) {
  const unmarked: Record<string, number> = {};
  const hidden: Record<string, number> = {};
  const marked = students.map((s) => {
    const uses = users.has(s.login);
    if (uses && (s.login === me || !users.get(s.login))) return { ...s, ir: true };
    const ring = s.piscine ? 'piscine' : s.alumni ? 'alumni' : s.transcended ? 'transcended' : String(s.milestone);
    unmarked[ring] = (unmarked[ring] ?? 0) + 1;
    if (uses) hidden[ring] = (hidden[ring] ?? 0) + 1;
    return s;
  });
  const anon = Object.fromEntries(Object.entries(hidden).filter(([ring]) => unmarked[ring] >= ANON_MIN));
  const irTotal = students.filter((s) => users.has(s.login)).length;
  return { students: marked, anon, irTotal };
}

/**
 * Everyone who uses Intra Reimagined, from several campuses' lists. Each campus is marked on its own, so
 * ANON_MIN holds for each, and only then added up: nothing says which campus the anonymous are at.
 */
export function mergeIrUsers(lists: MilestoneStudent[][], users: Map<string, boolean>, me: string) {
  const seen = new Set<string>(); // someone can be on two campuses' lists
  const students: MilestoneStudent[] = [];
  const anon: Record<string, number> = {};
  let irTotal = 0;
  for (const list of lists) {
    const fresh = list.filter((s) => !seen.has(s.login));
    for (const s of fresh) seen.add(s.login);
    const r = markIrUsers(fresh, users, me);
    students.push(...r.students.filter((s) => 'ir' in s));
    for (const [ring, n] of Object.entries(r.anon)) anon[ring] = (anon[ring] ?? 0) + n;
    irTotal += r.irTotal;
  }
  return { students, anon, irTotal };
}

export class CampusMilestones {
  readonly #api: FtApi;
  readonly #db: Db | undefined;
  #memory = new Map<number, Hit>();
  #inflight = new Map<number, Promise<Hit>>();
  #failedAt = new Map<number, number>(); // campus → when its last refresh failed (ms)

  constructor(api: FtApi, db: Db | undefined) {
    this.#api = api;
    this.#db = db;
  }

  async #all<T>(path: string): Promise<T[]> {
    const out: T[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const batch = await this.#api.get<T[]>(`${path}&per_page=${PER_PAGE}&page=${page}`);
      out.push(...batch);
      if (batch.length < PER_PAGE) break;
    }
    return out;
  }

  /** Logins at the campus who validated quest `id`. */
  async #validated(campusId: number, id: number): Promise<Set<string>> {
    const rows = await this.#all<QuestUser>(`/v2/quests/${id}/quests_users?filter[campus_id]=${campusId}&sort=id`);
    return new Set(rows.filter((r) => r.validated_at).map((r) => r.user.login));
  }

  #refresh(campusId: number) {
    let p = this.#inflight.get(campusId);
    if (!p) {
      p = (async () => {
        const now = Date.now();
        const from = NEW_CURRICULUM_FROM[campusId];
        const cutoff = from === undefined ? undefined : Date.parse(`${from}T00:00:00Z`);
        const cursusUsers = await this.#all<CursusUser>(
          `/v2/cursus/${CURSUS}/cursus_users?filter[campus_id]=${campusId}&filter[active]=true&sort=id`,
        );
        const ranks: Set<string>[] = [];
        for (const id of RANKS) ranks.push(await this.#validated(campusId, id));
        const done = new Set<string>();
        for (const id of DONE) for (const l of await this.#validated(campusId, id)) done.add(l);
        const onNew = new Set<string>();
        for (const id of NEW_PROJECTS) {
          const rows = await this.#all<ProjectUser>(`/v2/projects/${id}/projects_users?filter[campus]=${campusId}&sort=id`);
          for (const r of rows) onNew.add(r.user.login);
        }

        const students: MilestoneStudent[] = [];
        for (const c of cursusUsers) {
          const u = c.user;
          if (u.kind !== 'student') continue;
          // 42's "active?" is false while an account is frozen too: their cursus is still running, so they stay.
          if (u['active?'] === false && u['alumni?'] === true) continue;
          if (c.end_at && Date.parse(c.end_at) <= now) continue;
          let milestone = 0;
          ranks.forEach((set, i) => {
            if (set.has(u.login)) milestone = i + 1;
          });
          const alumni = u['alumni?'] === true;
          const transcended = alumni || done.has(u.login) || /transcend/i.test(c.grade ?? '');
          const began = c.begin_at ? Date.parse(c.begin_at) : NaN;
          const curriculum = onNew.has(u.login)
            ? 'new'
            : cutoff === undefined || Number.isNaN(began)
              ? null
              : began >= cutoff
                ? 'new'
                : 'old';
          students.push({
            login: u.login,
            image: u.image?.versions?.small ?? u.image?.link ?? null,
            milestone: transcended ? RANKS.length : milestone,
            transcended,
            alumni,
            alumnizedAt: alumni && u.alumnized_at ? Date.parse(u.alumnized_at) || null : null,
            curriculum,
            kickoff: Number.isNaN(began) ? null : new Date(began).toISOString().slice(0, 10),
            pool: poolOf(u),
            level: Math.round(c.level * 100) / 100,
          });
        }
        // Pisciners now (active in the C Piscine, not yet in 42cursus): milestone -1, which clients
        // that don't know them drop.
        const inCursus = new Set(students.map((s) => s.login));
        const pisciners = await this.#all<CursusUser>(
          `/v2/cursus/${PISCINE}/cursus_users?filter[campus_id]=${campusId}&filter[active]=true&sort=id`,
        );
        for (const c of pisciners) {
          const u = c.user;
          if (u.kind !== 'student' || u['active?'] === false || inCursus.has(u.login)) continue;
          students.push({
            login: u.login,
            image: u.image?.versions?.small ?? u.image?.link ?? null,
            milestone: -1,
            transcended: false,
            piscine: true,
            curriculum: null,
            pool: poolOf(u),
            level: Math.round(c.level * 100) / 100,
          });
        }
        students.sort((a, b) => a.milestone - b.milestone || b.level - a.level || a.login.localeCompare(b.login));
        await this.#db?.saveCampusMilestones(campusId, students);
        const hit = { students, refreshedAt: Date.now() };
        this.#memory.set(campusId, hit);
        this.#failedAt.delete(campusId);
        return hit;
      })()
        .catch((e) => {
          this.#failedAt.set(campusId, Date.now());
          throw e;
        })
        .finally(() => this.#inflight.delete(campusId));
      this.#inflight.set(campusId, p);
    }
    return p;
  }

  /** The stored list (refreshed behind when stale), or that the first load is running or failed.
   * `idle`: only refresh while no other campus is, so asking for many doesn't flood 42's API. */
  async get(campusId: number, idle = false): Promise<MilestonesResult> {
    let hit = this.#memory.get(campusId);
    if (!hit) {
      const stored = await this.#db?.getCampusMilestones(campusId);
      if (stored) {
        hit = { students: stored.students, refreshedAt: stored.refreshedAt.getTime() };
        this.#memory.set(campusId, hit);
      }
    }
    const failedAt = this.#failedAt.get(campusId);
    const retryAt = failedAt === undefined ? 0 : failedAt + MILESTONES_RETRY_MS;
    const due = !hit || Date.now() - hit.refreshedAt > STALE_MS;
    if (due && !(idle && this.#inflight.size) && !this.#inflight.has(campusId) && Date.now() >= retryAt) {
      this.#refresh(campusId).catch((e) => console.error('milestones refresh failed', campusId, e));
    }
    if (hit) return { status: 'ready', ...hit };
    // Still within the wait after a failure, and nothing new running: say so rather than "pending".
    if (Date.now() < retryAt && !this.#inflight.has(campusId)) return { status: 'failed', retryAt };
    return { status: 'pending' };
  }
}
