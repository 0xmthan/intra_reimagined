// Every title at a campus, with how many have it, for the titles window's "All titles".
// 42 can't list a campus's titles (and its list of who has which, /v2/titles_users, has no fixed order: reading
// it all misses a third). So they're gathered from the campus's active students (the Milestones list), one
// student at a time, then each title found is counted with its real holders, former students included.
// Opening a profile already refreshes that student's titles (titles.ts), so this only asks for those nobody
// opened in MAX_AGE_MS. It runs when someone from the campus opens the list, slowly (PAUSE_MS), and everything
// is in Postgres as it goes: a restart carries on, and the list shows what's there meanwhile.
import type { Db } from '../db/db.ts';
import type { CampusMilestones } from './milestones.ts';
import type { TitleHolders, UserTitles } from './titles.ts';

const MAX_AGE_MS = 30 * 86_400_000;
const PAUSE_MS = 6000; // between students or titles: ~600 requests an hour
const RETRY_MS = 10 * 60_000; // after a failure

export interface CampusTitle {
  id: number;
  /** As 42 writes it, with "%login" where the login goes. */
  name: string;
  /** How many at the campus have it; null = not counted yet. */
  count: number | null;
}

/** `progress`: 0–99 while gathering; absent once everything is there. */
export type CampusTitlesResult = { titles: CampusTitle[]; progress?: number };

interface State {
  titles: CampusTitle[];
  /** Students and titles still to ask for. */
  logins: string[];
  uncounted: number[];
  students: number;
}

export class CampusTitles {
  readonly #db: Db | undefined;
  readonly #milestones: CampusMilestones;
  readonly #userTitles: UserTitles;
  readonly #holders: TitleHolders;
  readonly #pauseMs: number;
  #running = new Set<number>();
  #failedAt = new Map<number, number>();

  constructor(db: Db | undefined, milestones: CampusMilestones, userTitles: UserTitles, holders: TitleHolders, pauseMs = PAUSE_MS) {
    this.#db = db;
    this.#milestones = milestones;
    this.#userTitles = userTitles;
    this.#holders = holders;
    this.#pauseMs = pauseMs;
  }

  /** undefined = can't be made (no database, or the campus's students aren't available). */
  async get(campusId: number): Promise<CampusTitlesResult | undefined> {
    if (!this.#db) return undefined;
    const campus = await this.#milestones.get(campusId);
    if (campus.status === 'failed') return undefined;
    if (campus.status === 'pending') return { titles: [], progress: 0 };
    const logins = campus.students.map((s) => s.login);
    const state = await this.#state(this.#db, campusId, logins);
    if (!state.logins.length && !state.uncounted.length) return { titles: state.titles };
    if (!this.#running.has(campusId) && Date.now() - (this.#failedAt.get(campusId) ?? 0) > RETRY_MS) {
      this.#running.add(campusId);
      this.#gather(this.#db, campusId, logins)
        .catch((e) => {
          this.#failedAt.set(campusId, Date.now());
          console.error('campus titles failed', campusId, e);
        })
        .finally(() => this.#running.delete(campusId));
    }
    // Students are 90% of it, counting the titles found the rest.
    const asked = state.students ? 1 - state.logins.length / state.students : 1;
    const counted = state.logins.length || !state.titles.length ? 0 : 1 - state.uncounted.length / state.titles.length;
    return { titles: state.titles, progress: Math.min(99, Math.floor(90 * asked + 10 * counted)) };
  }

  async #state(db: Db, campusId: number, logins: string[]): Promise<State> {
    const oldest = Date.now() - MAX_AGE_MS;
    const [rows, counts] = await Promise.all([db.getTitlesOf(logins), db.getTitleCounts(campusId)]);
    const fresh = new Set(rows.filter((r) => r.refreshedAt.getTime() > oldest).map((r) => r.login));
    const names = new Map<number, string>();
    for (const r of rows) for (const t of r.titles) names.set(t.id, t.name);
    const titles = [...names].map(([id, name]) => ({ id, name, count: counts.get(id)?.count ?? null }));
    titles.sort((a, b) => (b.count ?? -1) - (a.count ?? -1) || a.name.localeCompare(b.name));
    return {
      titles,
      logins: logins.filter((l) => !fresh.has(l)),
      uncounted: titles.filter((t) => (counts.get(t.id)?.refreshedAt.getTime() ?? 0) <= oldest).map((t) => t.id),
      students: logins.length,
    };
  }

  async #gather(db: Db, campusId: number, logins: string[]) {
    const pause = () => new Promise((r) => setTimeout(r, this.#pauseMs));
    for (const login of (await this.#state(db, campusId, logins)).logins) {
      // No such login (any more): remembered as having none, or it would be asked for every time.
      if ((await this.#userTitles.refresh(login)) === null) await db.saveUserTitles(login, []);
      await pause();
    }
    for (const id of (await this.#state(db, campusId, logins)).uncounted) {
      await this.#holders.refresh(campusId, id);
      await pause();
    }
  }
}
