// A student's piscine and primary campus. Piscines never change: memory → Postgres → 42 API, saved on the way back.
import { FtApiError, type FtApi } from '../lib/ft-api.ts';
import { TtlCache } from '../lib/cache.ts';
import type { Db, Piscine } from '../db/db.ts';

const DAY = 86_400_000;

export class UserPiscines {
  readonly #api: FtApi;
  readonly #db: Db | undefined;
  readonly #cache = new TtlCache<Piscine | null>(5000); // hot logins, in front of Postgres

  constructor(api: FtApi, db: Db | undefined) {
    this.#api = api;
    this.#db = db;
  }

  /** What's known without asking 42; undefined = nothing yet (or no such login). */
  async peek(login: string): Promise<Piscine | undefined> {
    const hit = this.#cache.get(login);
    if (hit !== undefined) return hit ?? undefined;
    const stored = await this.#db?.getPiscine(login);
    if (!stored || stored.campusId === null) return undefined;
    this.#cache.set(login, stored, 30 * DAY);
    return stored;
  }

  /** null = no such login. */
  async get(login: string): Promise<Piscine | null> {
    const hit = this.#cache.get(login);
    if (hit !== undefined) return hit;

    const stored = await this.#db?.getPiscine(login);
    if (stored && stored.campusId !== null) {
      this.#cache.set(login, stored, 30 * DAY);
      return stored;
    }

    try {
      const u = await this.#api.get<{
        login: string;
        pool_month: string | null;
        pool_year: string | null;
        campus_users?: { campus_id: number; is_primary: boolean }[];
      }>(`/v2/users/${encodeURIComponent(login)}`);
      const campusId = u.campus_users?.find((c) => c.is_primary)?.campus_id ?? u.campus_users?.[0]?.campus_id ?? null;
      const value = { login: u.login, month: u.pool_month, year: u.pool_year, campusId };
      this.#cache.set(login, value, 30 * DAY);
      if (u.login !== login) this.#cache.set(u.login, value, 30 * DAY);
      await this.#db?.savePiscine(value);
      return value;
    } catch (e) {
      if (e instanceof FtApiError && e.status === 404) {
        this.#cache.set(login, null, DAY / 24); // remember unknown logins for an hour
        return null;
      }
      throw e;
    }
  }
}
