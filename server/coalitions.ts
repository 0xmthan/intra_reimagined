// Which coalition each student at a campus is in, for the event subscriber list. The campus's
// 42cursus coalitions come from its bloc (/v2/blocs), their members from /v2/coalitions/:id/users.
// A few pages per coalition: kept in memory and refreshed every 12 hours in the background. The
// first load isn't waited on: until it's done, lookups simply find nothing.
import type { FtApi } from './ft-api.ts';

const PER_PAGE = 100;
const MAX_PAGES = 40; // 4000 members per coalition
const STALE_MS = 12 * 3_600_000;
const RETRY_MS = 10 * 60_000; // after a failed load, before the next try
const CURSUS = 21; // 42cursus

export interface Coalition {
  name: string;
  color: string; // #rrggbb
}

interface ApiBloc {
  coalitions?: { id: number; name: string; color: string | null }[];
}

type Hit = { byLogin: Map<string, Coalition>; loadedAt: number };

export class CampusCoalitions {
  readonly #api: FtApi;
  #memory = new Map<number, Hit>();
  #inflight = new Set<number>();
  #failedAt = new Map<number, number>();

  constructor(api: FtApi) {
    this.#api = api;
  }

  async #load(campusId: number): Promise<Hit> {
    const blocs = await this.#api.get<ApiBloc[]>(`/v2/blocs?filter[campus_id]=${campusId}&filter[cursus_id]=${CURSUS}`);
    const byLogin = new Map<string, Coalition>();
    for (const c of blocs.flatMap((b) => b.coalitions ?? [])) {
      const coalition = { name: c.name, color: /^#[0-9a-f]{6}$/i.test(c.color ?? '') ? c.color! : '#888888' };
      for (let page = 1; page <= MAX_PAGES; page++) {
        const batch = await this.#api.get<{ login: string }[]>(`/v2/coalitions/${c.id}/users?per_page=${PER_PAGE}&page=${page}&sort=id`);
        for (const u of batch) byLogin.set(u.login, coalition);
        if (batch.length < PER_PAGE) break;
      }
    }
    return { byLogin, loadedAt: Date.now() };
  }

  /** The coalition of each login that has one; null while the campus's first load runs (a stale list is
   * served and refreshed behind). */
  of(campusId: number, logins: string[]): Record<string, Coalition> | null {
    const hit = this.#memory.get(campusId);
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
    const out: Record<string, Coalition> = {};
    for (const l of logins) {
      const c = hit.byLogin.get(l);
      if (c) out[l] = c;
    }
    return out;
  }
}
