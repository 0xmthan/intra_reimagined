// A student's titles and the one they show, for the stack on their profile (intra's page only lists your own).
// Memory → Postgres → 42 API. Once known, they're always answered right away; when they're older than
// STALE_MS, they're asked for again behind that answer, so the next visit has the new ones.
import { FtApiError, type FtApi } from '../lib/ft-api.ts';
import { TtlCache } from '../lib/cache.ts';
import type { Db } from '../db/db.ts';

const STALE_MS = 6 * 3_600_000;
const KEEP_MS = 24 * 3_600_000; // in memory, in front of Postgres
const UNKNOWN_TTL = 3_600_000;

export interface UserTitle {
  /** As 42 writes it, with "%login" where the login goes. */
  name: string;
  selected: boolean;
}

interface Hit {
  titles: UserTitle[];
  refreshedAt: number;
}

export class UserTitles {
  readonly #api: FtApi;
  readonly #db: Db | undefined;
  #cache = new TtlCache<Hit | null>(5000);
  #inflight = new Map<string, Promise<UserTitle[] | null>>();

  constructor(api: FtApi, db: Db | undefined) {
    this.#api = api;
    this.#db = db;
  }

  /** null = no such login. */
  async get(login: string): Promise<UserTitle[] | null> {
    let hit = this.#cache.get(login);
    if (hit === null) return null;
    if (!hit) {
      const stored = await this.#db?.getUserTitles(login);
      if (!stored) return this.#refresh(login);
      hit = { titles: stored.titles, refreshedAt: stored.refreshedAt.getTime() };
      this.#cache.set(login, hit, KEEP_MS);
    }
    if (Date.now() - hit.refreshedAt > STALE_MS) {
      this.#refresh(login).catch((e) => console.error('titles refresh failed', login, e));
    }
    return hit.titles;
  }

  #refresh(login: string): Promise<UserTitle[] | null> {
    let p = this.#inflight.get(login);
    if (!p) {
      p = this.#load(login).finally(() => this.#inflight.delete(login));
      this.#inflight.set(login, p);
    }
    return p;
  }

  async #load(login: string): Promise<UserTitle[] | null> {
    try {
      const u = await this.#api.get<{
        titles?: { id: number; name: string }[];
        titles_users?: { title_id: number; selected: boolean }[];
      }>(`/v2/users/${encodeURIComponent(login)}`);
      const selected = new Set((u.titles_users ?? []).filter((t) => t.selected).map((t) => t.title_id));
      const titles = (u.titles ?? []).map((t) => ({ name: t.name, selected: selected.has(t.id) }));
      await this.#db?.saveUserTitles(login, titles);
      this.#cache.set(login, { titles, refreshedAt: Date.now() }, KEEP_MS);
      return titles;
    } catch (e) {
      if (!(e instanceof FtApiError) || e.status !== 404) throw e;
      this.#cache.set(login, null, UNKNOWN_TTL);
      return null;
    }
  }
}
