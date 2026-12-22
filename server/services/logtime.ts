// All-time logtime from 42's API: /v2/users/:login/locations, every session at a campus computer.
// Intra's own locations_stats only covers the last ~4 months. A student's whole history is fetched
// once, the first time anyone asks for it, and kept in Postgres; after that a refresh only asks for
// sessions that started since the newest one we have (usually one request), when the stored copy is
// older than LOGTIME_STALE_MS. Old sessions never change, so they're never fetched again.
import type { FtApi } from '../lib/ft-api.ts';
import { TtlCache } from '../lib/cache.ts';
import { secondsPerDay } from '../lib/zone-days.ts';
import type { Db, Session } from '../db/db.ts';

const PER_PAGE = 100;
const MAX_PAGES = 100; // 10,000 sessions: years of daily logins
export const LOGTIME_STALE_MS = 10 * 60_000;
/** A session still open after this long was most likely never closed by 42: it counts for nothing, and is only looked up now and then. */
const OPEN_WINDOW_MS = 2 * 86_400_000;
const RECHECK_MS = 7 * 86_400_000;
const MAX_RECHECKS = 5; // forgotten sessions looked up per sync

interface ApiLocation {
  id: number;
  begin_at: string;
  end_at: string | null;
}

export interface Logtime {
  login: string;
  /** [start, end] in ms since epoch, oldest first; end null = still logged in (only in an up-to-date copy). */
  sessions: [number, number | null][];
  syncedAt: Date;
}

async function fetchSince(api: FtApi, login: string, since?: Date): Promise<Session[]> {
  const range = since ? `&range[begin_at]=${since.toISOString()},${new Date(Date.now() + 86_400_000).toISOString()}` : '';
  const all: Session[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const batch = await api.get<ApiLocation[]>(
      `/v2/users/${encodeURIComponent(login)}/locations?per_page=${PER_PAGE}&page=${page}${range}`,
    );
    all.push(...batch.map(toSession));
    if (batch.length < PER_PAGE) break;
  }
  return all;
}

/** Where an update starts: the oldest session that was open (and recent) at the last sync, else the newest one. */
function resumeFrom({ sessions, syncedAt }: { sessions: Session[]; syncedAt: Date }): Date | undefined {
  const recent = syncedAt.getTime() - OPEN_WINDOW_MS;
  const open = sessions.filter((s) => !s.endAt && s.beginAt.getTime() > recent);
  if (open.length) return open[0].beginAt;
  return sessions.at(-1)?.beginAt;
}

const toSession = (l: ApiLocation): Session => ({ id: l.id, beginAt: new Date(l.begin_at), endAt: l.end_at ? new Date(l.end_at) : null });

const byStart = (a: Session, b: Session) => a.beginAt.getTime() - b.beginAt.getTime();

export class LogtimeService {
  #inflight = new Map<string, Promise<Logtime>>();
  #memory = new Map<string, { sessions: Session[]; syncedAt: Date }>(); // used when there's no database
  #rechecked = new TtlCache<true>(10_000); // forgotten open sessions looked up lately, by id
  readonly #api: FtApi;
  readonly #db: Db | undefined;

  constructor(api: FtApi, db: Db | undefined) {
    this.#api = api;
    this.#db = db;
  }

  async #load(login: string): Promise<{ sessions: Session[]; syncedAt: Date } | undefined> {
    if (!this.#db) return this.#memory.get(login);
    const syncedAt = await this.#db.getLogtimeSync(login);
    return syncedAt ? { sessions: await this.#db.getLocations(login), syncedAt } : undefined;
  }

  /** Old sessions still open here that `fresh` doesn't cover, as 42 has them now: they may have been closed since. */
  async #recheck({ sessions, syncedAt }: { sessions: Session[]; syncedAt: Date }, fresh: Session[]): Promise<Session[]> {
    const got = new Set(fresh.map((s) => s.id));
    const forgotten = sessions.filter((s) => !s.endAt && !got.has(s.id) && isForgotten(s, syncedAt) && !this.#rechecked.get(String(s.id)));
    const closed: Session[] = [];
    for (const { id } of forgotten.slice(-MAX_RECHECKS)) {
      this.#rechecked.set(String(id), true, RECHECK_MS);
      const s = await this.#api.get<ApiLocation>(`/v2/locations/${id}`).then(toSession, (e) => void console.error('logtime recheck failed', id, e));
      if (s?.endAt) closed.push(s);
    }
    return closed;
  }

  /** One sync per login at a time, however many requests ask for it. */
  #sync(login: string, stored?: { sessions: Session[]; syncedAt: Date }): Promise<Logtime> {
    let p = this.#inflight.get(login);
    if (!p) {
      p = (async () => {
        const fresh = await fetchSince(this.#api, login, stored && resumeFrom(stored));
        if (stored) fresh.push(...(await this.#recheck(stored, fresh)));
        const merged = new Map((stored?.sessions ?? []).map((s) => [s.id, s]));
        for (const s of fresh) merged.set(s.id, s);
        const sessions = [...merged.values()].sort(byStart);
        if (this.#db) await this.#db.saveLocations(login, fresh);
        else this.#memory.set(login, { sessions, syncedAt: new Date() });
        return pack(login, sessions, new Date());
      })().finally(() => this.#inflight.delete(login));
      this.#inflight.set(login, p);
    }
    return p;
  }

  /**
   * The stored history, refreshed in the background when older than `staleMs` and `allow()` agrees
   * (the friends panel asks more often, within its budget). The first time waits for the whole history.
   */
  async get(login: string, staleMs = LOGTIME_STALE_MS, allow: () => boolean = () => true): Promise<Logtime> {
    const stored = await this.#load(login);
    if (!stored) return this.#sync(login); // first time: the whole history
    if (Date.now() - stored.syncedAt.getTime() > staleMs && !this.#inflight.has(login) && allow()) {
      this.#sync(login, stored).catch((e) => console.error('logtime refresh failed', login, e));
    }
    return pack(login, stored.sessions, stored.syncedAt);
  }

  /** The same as seconds per day, days starting at midnight in `timeZone`. */
  async days(login: string, timeZone: string) {
    const { sessions, syncedAt } = await this.get(login);
    const now = Date.now();
    return { login, timeZone, ...secondsPerDay(sessions.map(([a, b]) => [a, b ?? now]), timeZone, now), syncedAt };
  }
}

export const isStale = (syncedAt: Date) => Date.now() - syncedAt.getTime() > LOGTIME_STALE_MS;

const isForgotten = (s: Session, syncedAt: Date) => !s.endAt && syncedAt.getTime() - s.beginAt.getTime() > OPEN_WINDOW_MS;

/**
 * A session that was open in an outdated copy ends at that copy's sync, the last we know of it, and one
 * 42 forgot to close ends right where it began: left open, they'd count as logged in ever since.
 */
function pack(login: string, sessions: Session[], syncedAt: Date): Logtime {
  const open = isStale(syncedAt) ? syncedAt.getTime() : null;
  const end = (s: Session) => (s.endAt ? s.endAt.getTime() : isForgotten(s, syncedAt) ? s.beginAt.getTime() : open);
  return { login, sessions: sessions.map((s) => [s.beginAt.getTime(), end(s)]), syncedAt };
}
