// What the extension's hover card shows for a student (name, photo, where they are), for those intra
// won't tell other students about: pisciners' profiles answer 403. Kept a few minutes, so hovering
// around costs few API calls.
import { FtApiError, type FtApi } from '../lib/ft-api.ts';
import { TtlCache } from '../lib/cache.ts';

const TTL = 5 * 60_000;
const UNKNOWN_TTL = 3_600_000;

export interface UserCard {
  login: string;
  name: string;
  image: string | null;
  location: string | null;
  groups: string[];
}

interface ApiUser {
  login: string;
  displayname?: string | null;
  usual_full_name?: string | null;
  location?: string | null;
  image?: { link?: string | null; versions?: { large?: string | null; medium?: string | null } | null } | null;
  groups?: { name: string }[];
}

export class UserCards {
  readonly #api: FtApi;
  #cache = new TtlCache<UserCard | null>(2000);
  #inflight = new Map<string, Promise<UserCard | null>>();

  constructor(api: FtApi) {
    this.#api = api;
  }

  /** null = no such login. */
  async get(login: string): Promise<UserCard | null> {
    const hit = this.#cache.get(login);
    if (hit !== undefined) return hit;
    let p = this.#inflight.get(login);
    if (!p) {
      p = this.#load(login).finally(() => this.#inflight.delete(login));
      this.#inflight.set(login, p);
    }
    return p;
  }

  async #load(login: string): Promise<UserCard | null> {
    try {
      const u = await this.#api.get<ApiUser>(`/v2/users/${encodeURIComponent(login)}`);
      const card = {
        login: u.login,
        name: u.usual_full_name || u.displayname || u.login,
        image: u.image?.versions?.large ?? u.image?.versions?.medium ?? u.image?.link ?? null,
        location: u.location ?? null,
        groups: (u.groups ?? []).map((g) => g.name),
      };
      this.#cache.set(login, card, TTL);
      return card;
    } catch (e) {
      if (!(e instanceof FtApiError) || e.status !== 404) throw e;
      this.#cache.set(login, null, UNKNOWN_TTL);
      return null;
    }
  }
}
