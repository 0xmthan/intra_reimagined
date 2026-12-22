// Every event of a campus (/v2/campus/:id/events, all pages), for the Logtime calendar's dots and
// the Agenda's search (lib/event-search.ts).
// Kept in Postgres, with a copy in memory: the whole history is fetched once per campus, ever; after
// that, every REFRESH_MS, only the recent window (a month before the last refresh, a year ahead) is
// fetched again and replaces what was there, so new, changed and deleted events show up without
// refetching years of old ones. The whole history is fetched again every FULL_MS, behind, for
// changes to older events.
// Who's subscribed to one event (/v2/events/:id/users) and their feedback (/v2/events/:id/feedbacks)
// are fetched on demand and cached briefly; subscribers sooner when intra's own count says they changed.
import type { FtApi } from '../lib/ft-api.ts';
import type { Db } from '../db/db.ts';
import { TtlCache } from '../lib/cache.ts';
import { plainText, searchEvents, type Match } from '../lib/event-search.ts';

const PER_PAGE = 100;
const MAX_PAGES = 200; // 20 000 events
const REFRESH_MS = 20 * 60_000;
const DAY = 86_400_000;
const FULL_MS = 30 * DAY;
const RETRY_MS = 60_000; // after a failed load, before the next one in the background
const MAX_RESULTS = 50;
const USERS_TTL_MS = 10 * 60_000;
const MAX_USER_PAGES = 10; // 1000 subscribers
const USERS_MIN_AGE_MS = 30_000; // a list that doesn't match intra's count is fetched again at most this often

export interface CampusEvent {
  id: number;
  name: string;
  kind: string;
  location: string;
  begin: number; // ms
  end: number | null;
  subscribers: number;
  max: number | null;
}

/** As stored: with the description (plain text), which only the search uses. */
export interface StoredEvent extends CampusEvent {
  description: string;
}

/** A campus's events by id, when they were last refreshed and last fetched whole (ms). */
interface Hit {
  events: Map<number, StoredEvent>;
  refreshedAt: number;
  fullAt: number;
}

export type EventMatch = CampusEvent & Omit<Match<CampusEvent>, 'event'>;

export interface EventUser {
  login: string;
  name: string;
  image: string | null;
}

export interface EventFeedback {
  login: string;
  rating: number; // 0–5, overall
  comment: string;
  at: number; // ms
  details: Record<string, number>; // criterion (interesting, pertinent, quality, accuracy) → 0–4
}

interface ApiEvent {
  id: number;
  name: string;
  kind: string | null;
  location: string | null;
  begin_at: string;
  end_at: string | null;
  nbr_subscribers?: number | null;
  max_people?: number | null;
  description?: string | null;
}

// Postgres refuses these in jsonb: one such event would keep the campus's from being stored.
const clean = (s: string | null | undefined) => (s ?? '').replaceAll('\0', '').toWellFormed();

const toEvent = (e: ApiEvent): StoredEvent => ({
  id: e.id,
  name: clean(e.name),
  kind: clean(e.kind),
  location: clean(e.location),
  begin: Date.parse(e.begin_at),
  end: e.end_at ? Date.parse(e.end_at) : null,
  subscribers: e.nbr_subscribers ?? 0,
  max: e.max_people || null,
  description: plainText(e.description),
});

const withoutDescription = ({ description: _, ...e }: StoredEvent): CampusEvent => e;

export class CampusEvents {
  readonly #api: FtApi;
  readonly #db: Db | undefined;
  #memory = new Map<number, Hit>();
  #restoring = new Map<number, Promise<Hit | undefined>>();
  #inflight = new Map<number, Promise<Hit>>();
  #failedAt = new Map<number, number>();
  #users = new TtlCache<{ at: number; list: Promise<EventUser[]> }>(500);
  #subscribed = new TtlCache<Promise<CampusEvent[]>>(2000);
  #feedbacks = new TtlCache<Promise<EventFeedback[]>>(500);

  constructor(api: FtApi, db: Db | undefined) {
    this.#api = api;
    this.#db = db;
  }

  async #pages(path: string): Promise<StoredEvent[]> {
    const out: StoredEvent[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const sep = path.includes('?') ? '&' : '?';
      const batch = await this.#api.get<ApiEvent[]>(`${path}${sep}per_page=${PER_PAGE}&page=${page}&sort=-begin_at`);
      out.push(...batch.map(toEvent).filter((e) => Number.isFinite(e.begin)));
      if (batch.length < PER_PAGE) break;
    }
    return out;
  }

  /** What we have for a campus, from memory or else Postgres; undefined = never fetched. */
  async #stored(campusId: number): Promise<Hit | undefined> {
    const hit = this.#memory.get(campusId);
    if (hit || !this.#db) return hit;
    let p = this.#restoring.get(campusId);
    if (!p) {
      p = this.#db
        .getCampusEvents(campusId)
        .then((row) => {
          if (row && !this.#memory.has(campusId)) {
            this.#memory.set(campusId, {
              events: new Map(row.events.map((e) => [e.id, e])),
              refreshedAt: row.refreshedAt.getTime(),
              fullAt: row.fullAt.getTime(),
            });
          }
          return this.#memory.get(campusId);
        })
        .finally(() => this.#restoring.delete(campusId));
      this.#restoring.set(campusId, p);
    }
    return p;
  }

  /** Fetches a campus's events from 42 (all of them, or the recent ones) and stores them. */
  #load(campusId: number): Promise<Hit> {
    let p = this.#inflight.get(campusId);
    if (!p) {
      p = this.#fetch(campusId, this.#memory.get(campusId))
        .then(async (hit) => {
          this.#memory.set(campusId, hit);
          this.#failedAt.delete(campusId);
          // Not being able to store them doesn't cost us the list.
          await this.#db
            ?.saveCampusEvents(campusId, [...hit.events.values()], new Date(hit.refreshedAt), new Date(hit.fullAt))
            .catch((e) => console.error('events not saved', campusId, e));
          return hit;
        })
        .catch((e) => {
          this.#failedAt.set(campusId, Date.now());
          throw e;
        })
        .finally(() => this.#inflight.delete(campusId));
      this.#inflight.set(campusId, p);
    }
    return p;
  }

  async #fetch(campusId: number, old: Hit | undefined): Promise<Hit> {
    const now = Date.now();
    if (!old || now - old.fullAt > FULL_MS) {
      const all = await this.#pages(`/v2/campus/${campusId}/events`);
      return { events: new Map(all.map((e) => [e.id, e])), refreshedAt: now, fullAt: now };
    }
    const from = old.refreshedAt - 30 * DAY; // from the last refresh, so time the server was off is covered
    const to = now + 365 * DAY;
    const recent = await this.#pages(
      `/v2/campus/${campusId}/events?range[begin_at]=${new Date(from).toISOString()},${new Date(to).toISOString()}`,
    );
    const events = new Map(old.events);
    for (const [id, e] of events) if (e.begin >= from && e.begin <= to) events.delete(id);
    for (const e of recent) events.set(e.id, e);
    return { events, refreshedAt: now, fullAt: old.fullAt };
  }

  /** Loads in the background, unless that's already running or has just failed. */
  #loadBehind(campusId: number) {
    if (this.#inflight.has(campusId) || Date.now() - (this.#failedAt.get(campusId) ?? 0) < RETRY_MS) return;
    this.#load(campusId).catch((e) => console.error('events refresh failed', campusId, e));
  }

  /** Every event at a campus, oldest first (a stale list is served and refreshed behind). */
  async get(campusId: number): Promise<CampusEvent[]> {
    let hit = await this.#stored(campusId);
    if (!hit) hit = await this.#load(campusId);
    else if (Date.now() - hit.refreshedAt > REFRESH_MS) this.#loadBehind(campusId);
    return [...hit.events.values()].sort((a, b) => a.begin - b.begin).map(withoutDescription);
  }

  /** The events `login` subscribed to, at any campus, oldest first. Throws FtApiError (404: no such login). */
  subscribed(login: string): Promise<CampusEvent[]> {
    let p = this.#subscribed.get(login);
    if (!p) {
      p = this.#pages(`/v2/users/${encodeURIComponent(login)}/events`).then((all) => all.map(withoutDescription).sort((a, b) => a.begin - b.begin));
      p.catch(() => this.#subscribed.delete(login)); // failures aren't cached
      this.#subscribed.set(login, p, USERS_TTL_MS);
    }
    return p;
  }

  /**
   * A campus's events matching `query`, best first: the first MAX_RESULTS, and how many there are.
   * 'pending' while the campus's very first load runs, 'failed' if that has just failed.
   */
  async search(campusId: number, query: string): Promise<{ total: number; events: EventMatch[] } | 'pending' | 'failed'> {
    const hit = await this.#stored(campusId);
    if (!hit || Date.now() - hit.refreshedAt > REFRESH_MS) this.#loadBehind(campusId);
    if (!hit) return this.#inflight.has(campusId) ? 'pending' : 'failed';
    const { total, matches } = searchEvents(hit.events.values(), query, MAX_RESULTS);
    return { total, events: matches.map(({ event, ...m }) => ({ ...withoutDescription(event), ...m })) };
  }

  /**
   * Everyone subscribed to an event, in subscription order. `count` is how many intra says there are:
   * a cached list of another length is fetched again. Throws FtApiError (404: no such event).
   */
  async users(eventId: number, count?: number): Promise<EventUser[]> {
    const key = String(eventId);
    const hit = this.#users.get(key);
    if (!hit) return this.#loadUsers(eventId);
    const list = await hit.list;
    const want = count === undefined ? list.length : Math.min(count, PER_PAGE * MAX_USER_PAGES);
    if (list.length === want || Date.now() - hit.at < USERS_MIN_AGE_MS) return list;
    // Someone else may have started the refetch while we waited: share theirs.
    const now = this.#users.get(key);
    return now && now !== hit ? now.list : this.#loadUsers(eventId, list);
  }

  /** Fetches and caches an event's subscribers; `old` is kept if that fails. */
  #loadUsers(eventId: number, old?: EventUser[]): Promise<EventUser[]> {
    const key = String(eventId);
    const list = (async () => {
      try {
        const out: EventUser[] = [];
        for (let page = 1; page <= MAX_USER_PAGES; page++) {
          const batch = await this.#api.get<{ login: string; displayname?: string; usual_full_name?: string; image?: { versions?: { small?: string | null } } | null }[]>(
            `/v2/events/${eventId}/users?per_page=${PER_PAGE}&page=${page}`,
          );
          out.push(...batch.map((u) => ({ login: u.login, name: u.usual_full_name || u.displayname || u.login, image: u.image?.versions?.small ?? null })));
          if (batch.length < PER_PAGE) break;
        }
        return out;
      } catch (e) {
        if (!old) throw e;
        console.error('event users refresh failed', eventId, e);
        return old;
      }
    })();
    list.catch(() => this.#users.delete(key)); // failures aren't cached
    this.#users.set(key, { at: Date.now(), list }, USERS_TTL_MS);
    return list;
  }

  /** Everyone's feedback on an event, oldest first. Throws FtApiError (404: no such event). */
  feedbacks(eventId: number): Promise<EventFeedback[]> {
    const key = String(eventId);
    let p = this.#feedbacks.get(key);
    if (!p) {
      p = (async () => {
        const out: EventFeedback[] = [];
        for (let page = 1; page <= MAX_USER_PAGES; page++) {
          const batch = await this.#api.get<
            { user?: { login?: string } | null; rating?: number | null; comment?: string | null; created_at: string; feedback_details?: { kind: string; rate: number }[] }[]
          >(`/v2/events/${eventId}/feedbacks?per_page=${PER_PAGE}&page=${page}`);
          for (const f of batch) {
            if (!f.user?.login) continue;
            out.push({
              login: f.user.login,
              rating: f.rating ?? 0,
              comment: f.comment?.trim() ?? '',
              at: Date.parse(f.created_at),
              details: Object.fromEntries((f.feedback_details ?? []).map((d) => [d.kind, d.rate])),
            });
          }
          if (batch.length < PER_PAGE) break;
        }
        return out.sort((a, b) => a.at - b.at);
      })();
      p.catch(() => this.#feedbacks.delete(key));
      this.#feedbacks.set(key, p, USERS_TTL_MS);
    }
    return p;
  }
}
