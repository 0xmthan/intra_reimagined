// Which coalition each student at a campus is in, for the event subscriber list. The campus's
// coalitions come from its blocs (/v2/blocs): 42cursus ones, and the piscine's (named "Piscine …", for
// pisciners); their members from /v2/coalitions/:id/users. A 42cursus coalition wins over a piscine one.
// Anyone else (another campus) is looked up on their own, in the background (/v2/users/:login/coalitions
// and …/coalitions_users: the one they joined last), and remembered for a week.
// A few pages per coalition: kept in Postgres and refreshed every 12 hours in the background. A
// campus's very first load isn't waited on: until it's done, lookups simply find nothing.
import type { FtApi } from '../lib/ft-api.ts';
import type { Db } from '../db/db.ts';
import { TtlCache } from '../lib/cache.ts';

const PER_PAGE = 100;
const MAX_PAGES = 40; // 4000 members per coalition
const STALE_MS = 12 * 3_600_000;
const RETRY_MS = 10 * 60_000; // after a failed load, before the next try
const OUTSIDE_TTL_MS = 7 * 86_400_000;
const OUTSIDE_QUEUE = 200; // at most this many outsiders waiting to be looked up
const CURSUS = 21; // 42cursus
const PISCINE = 9; // C Piscine

export interface Coalition {
  name: string;
  color: string; // #rrggbb
  piscine?: true; // a piscine coalition
}

interface ApiBloc {
  coalitions?: { id: number; name: string; color: string | null }[];
}

type Hit = { byLogin: Map<string, Coalition>; loadedAt: number };

export class CampusCoalitions {
  readonly #api: FtApi;
  readonly #db: Db | undefined;
  #memory = new Map<number, Hit>();
  #inflight = new Set<number>();
  #failedAt = new Map<number, number>();
  #outside = new TtlCache<Coalition | null>(5000); // login → their coalition elsewhere (null: none)
  #queue = new Set<string>();
  #draining = false;

  constructor(api: FtApi, db: Db | undefined) {
    this.#api = api;
    this.#db = db;
  }

  async #load(campusId: number): Promise<Hit> {
    const byLogin = new Map<string, Coalition>();
    // The piscine's first, so 42cursus memberships overwrite them.
    for (const cursus of [PISCINE, CURSUS]) await this.#members(campusId, cursus, byLogin);
    // Not being able to store it doesn't cost us the list.
    await this.#db?.saveCampusCoalitions(campusId, Object.fromEntries(byLogin)).catch((e) => console.error('coalitions not saved', campusId, e));
    return { byLogin, loadedAt: Date.now() };
  }

  async #members(campusId: number, cursus: number, byLogin: Map<string, Coalition>) {
    const blocs = await this.#api.get<ApiBloc[]>(`/v2/blocs?filter[campus_id]=${campusId}&filter[cursus_id]=${cursus}`);
    for (const c of blocs.flatMap((b) => b.coalitions ?? [])) {
      const color = /^#[0-9a-f]{6}$/i.test(c.color ?? '') ? c.color! : '#888888';
      const coalition: Coalition =
        cursus === PISCINE ? { name: /piscine/i.test(c.name) ? c.name : `Piscine ${c.name}`, color, piscine: true } : { name: c.name, color };
      for (let page = 1; page <= MAX_PAGES; page++) {
        const batch = await this.#api.get<{ login: string }[]>(`/v2/coalitions/${c.id}/users?per_page=${PER_PAGE}&page=${page}&sort=id`);
        for (const u of batch) byLogin.set(u.login, coalition);
        if (batch.length < PER_PAGE) break;
      }
    }
  }

  /** The coalition of each login that has one, and whether that's everyone (false while some are still
   * being looked up); null while the campus's first load runs (a stale list is served and refreshed behind). */
  async of(campusId: number, logins: string[]): Promise<{ coalitions: Record<string, Coalition>; complete: boolean } | null> {
    let hit = this.#memory.get(campusId);
    if (!hit) {
      const stored = await this.#db?.getCampusCoalitions(campusId);
      hit = this.#memory.get(campusId); // a load may have finished meanwhile
      if (!hit && stored) {
        hit = { byLogin: new Map(Object.entries(stored.coalitions)), loadedAt: stored.refreshedAt.getTime() };
        this.#memory.set(campusId, hit);
      }
    }
    const failedAt = this.#failedAt.get(campusId) ?? 0;
    const due = !hit || Date.now() - hit.loadedAt > STALE_MS;
    if (due && !this.#inflight.has(campusId) && Date.now() - failedAt > RETRY_MS) {
      this.#inflight.add(campusId);
      this.#load(campusId)
        .then((h) => {
          this.#memory.set(campusId, h);
          this.#failedAt.delete(campusId);
        })
        .catch((e) => {
          this.#failedAt.set(campusId, Date.now());
          console.error('coalitions load failed', campusId, e);
        })
        .finally(() => this.#inflight.delete(campusId));
    }
    if (!hit) return null;
    const coalitions: Record<string, Coalition> = {};
    let complete = true;
    for (const l of logins) {
      const c = hit.byLogin.get(l);
      if (c) {
        coalitions[l] = c;
        continue;
      }
      const elsewhere = this.#outside.get(l);
      if (elsewhere) coalitions[l] = elsewhere;
      else if (elsewhere === undefined) {
        complete = false;
        if (this.#queue.size < OUTSIDE_QUEUE) this.#queue.add(l);
      }
    }
    void this.#drain();
    return { coalitions, complete };
  }

  /** The campus's coalitions and how many members each has, 42cursus ones first; null while its first load runs. */
  async list(campusId: number): Promise<(Coalition & { members: number })[] | null> {
    await this.of(campusId, []); // loads or refreshes it if due
    const hit = this.#memory.get(campusId);
    if (!hit) return null;
    const byName = new Map<string, Coalition & { members: number }>();
    for (const c of hit.byLogin.values()) {
      const seen = byName.get(c.name);
      if (seen) seen.members++;
      else byName.set(c.name, { ...c, members: 1 });
    }
    return [...byName.values()].sort((a, b) => Number(!!a.piscine) - Number(!!b.piscine) || a.name.localeCompare(b.name));
  }

  /** Looks up the queued outsiders one by one (failures aren't remembered: they're asked again next time). */
  async #drain() {
    if (this.#draining) return;
    this.#draining = true;
    try {
      for (const login of this.#queue) {
        this.#queue.delete(login);
        try {
          this.#outside.set(login, await this.#lookup(login), OUTSIDE_TTL_MS);
        } catch (e) {
          console.error('coalition lookup failed', login, e);
        }
      }
    } finally {
      this.#draining = false;
    }
  }

  /** The coalition someone joined last (their 42cursus one, if they got past the piscine), or null. */
  async #lookup(login: string): Promise<Coalition | null> {
    const path = `/v2/users/${encodeURIComponent(login)}`;
    const joins = await this.#api.get<{ coalition_id: number; created_at: string }[]>(`${path}/coalitions_users`);
    if (!joins.length) return null;
    const last = joins.reduce((a, b) => (Date.parse(b.created_at) > Date.parse(a.created_at) ? b : a));
    const coalitions = await this.#api.get<{ id: number; name: string; color: string | null }[]>(`${path}/coalitions`);
    const c = coalitions.find((x) => x.id === last.coalition_id);
    if (!c) return null;
    const color = /^#[0-9a-f]{6}$/i.test(c.color ?? '') ? c.color! : '#888888';
    return /piscine/i.test(c.name) ? { name: c.name, color, piscine: true } : { name: c.name, color };
  }
}
