// A student's titles and the one they show, for the stack on their profile (intra's page only lists your own),
// and who at a campus has a title (TitleHolders, below).
// Memory → Postgres → 42 API. Once known, they're always answered right away; when they're older than
// STALE_MS, they're asked for again behind that answer, so the next visit has the new ones.
import { FtApiError, type FtApi } from '../lib/ft-api.ts';
import { TtlCache } from '../lib/cache.ts';
import type { Db } from '../db/db.ts';

const STALE_MS = 6 * 3_600_000;
const KEEP_MS = 24 * 3_600_000; // in memory, in front of Postgres
const UNKNOWN_TTL = 3_600_000;

export interface UserTitle {
  id: number;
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
      if (!stored) return this.refresh(login);
      hit = { titles: stored.titles, refreshedAt: stored.refreshedAt.getTime() };
      this.#cache.set(login, hit, KEEP_MS);
    }
    if (Date.now() - hit.refreshedAt > STALE_MS) {
      this.refresh(login).catch((e) => console.error('titles refresh failed', login, e));
    }
    return hit.titles;
  }

  /** What's known without asking 42 (refreshed behind when stale, like `get`); undefined = nothing yet. */
  async peek(login: string): Promise<UserTitle[] | undefined> {
    let hit = this.#cache.get(login);
    if (hit === null) return undefined;
    if (!hit) {
      const stored = await this.#db?.getUserTitles(login);
      if (!stored) return undefined;
      hit = { titles: stored.titles, refreshedAt: stored.refreshedAt.getTime() };
      this.#cache.set(login, hit, KEEP_MS);
    }
    if (Date.now() - hit.refreshedAt > STALE_MS) {
      this.refresh(login).catch((e) => console.error('titles refresh failed', login, e));
    }
    return hit.titles;
  }

  /** Asks 42 now, whatever is stored. */
  refresh(login: string): Promise<UserTitle[] | null> {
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
      const titles = (u.titles ?? []).map((t) => ({ id: t.id, name: t.name, selected: selected.has(t.id) }));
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

const HOLDERS_STALE_MS = 24 * 3_600_000;
const PER_PAGE = 100;
const MAX_PAGES = 20;

/** Only what the window shows: 42 also sends phones and emails here. */
export interface TitleHolder {
  login: string;
  name: string;
  image: string | null;
}

interface HoldersHit {
  holders: TitleHolder[];
  refreshedAt: number;
}

/** Everyone at a campus with a title, A–Z. A title costs 1–3 requests, so it's only asked for when someone
 * opens it, then kept like the titles above (refreshed daily, behind the answer). */
export class TitleHolders {
  readonly #api: FtApi;
  readonly #db: Db | undefined;
  #cache = new TtlCache<HoldersHit>(500);
  #inflight = new Map<string, Promise<TitleHolder[]>>();

  constructor(api: FtApi, db: Db | undefined) {
    this.#api = api;
    this.#db = db;
  }

  async get(campusId: number, titleId: number): Promise<TitleHolder[]> {
    const key = `${campusId}/${titleId}`;
    let hit = this.#cache.get(key);
    if (!hit) {
      const stored = await this.#db?.getTitleHolders(campusId, titleId);
      if (!stored) return this.refresh(campusId, titleId);
      hit = { holders: stored.holders, refreshedAt: stored.refreshedAt.getTime() };
      this.#cache.set(key, hit, KEEP_MS);
    }
    if (Date.now() - hit.refreshedAt > HOLDERS_STALE_MS) {
      this.refresh(campusId, titleId).catch((e) => console.error('title holders refresh failed', key, e));
    }
    return hit.holders;
  }

  /** Asks 42 now, whatever is stored. */
  refresh(campusId: number, titleId: number): Promise<TitleHolder[]> {
    const key = `${campusId}/${titleId}`;
    let p = this.#inflight.get(key);
    if (!p) {
      p = this.#load(campusId, titleId).finally(() => this.#inflight.delete(key));
      this.#inflight.set(key, p);
    }
    return p;
  }

  async #load(campusId: number, titleId: number): Promise<TitleHolder[]> {
    const holders: TitleHolder[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const batch = await this.#api.get<
        {
          login: string;
          displayname?: string | null;
          usual_full_name?: string | null;
          kind?: string;
          'staff?'?: boolean;
          image?: { versions?: { small?: string | null } | null } | null;
        }[]
      >(`/v2/titles/${titleId}/users?filter[primary_campus_id]=${campusId}&sort=login&per_page=${PER_PAGE}&page=${page}`);
      for (const u of batch) {
        if (u['staff?'] || u.kind !== 'student') continue;
        holders.push({ login: u.login, name: u.usual_full_name || u.displayname || u.login, image: u.image?.versions?.small ?? null });
      }
      if (batch.length < PER_PAGE) break;
    }
    await this.#db?.saveTitleHolders(campusId, titleId, holders);
    this.#cache.set(`${campusId}/${titleId}`, { holders, refreshedAt: Date.now() }, KEEP_MS);
    return holders;
  }
}
