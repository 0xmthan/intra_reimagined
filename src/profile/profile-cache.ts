// The last /profile answer per login (data.ts fetchProfile), so a profile shows its status, titles, badge and
// piscine from the first paint, then whatever changed once the server answers.
// Kept as the server sent it and parsed again on every read (parseProfile): intra's own scripts can write
// this page's storage too, so nothing read back is trusted more than an answer from the network.
// One key for every login, the most recently viewed MAX_LOGINS kept.
import { parseProfile, type ProfileParts } from './data';

const KEY = 'intra-reimagined:profiles';
const MAX_LOGINS = 100;

type Store = Record<string, { at: number; raw: Record<string, unknown> }>;

function read(): Store {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown;
    return j && typeof j === 'object' && !Array.isArray(j) ? (j as Store) : {};
  } catch {
    return {};
  }
}

/** What we last saw of `login`'s profile; parts never seen are missing. */
export function cachedProfile(login: string): Partial<ProfileParts> {
  const raw = read()[login]?.raw;
  return raw && typeof raw === 'object' ? parseProfile(raw, login) : {};
}

/** Remembers these parts of `login`'s profile (as the server sent them), on top of what's kept already. */
export function cacheProfile(login: string, raw: Record<string, unknown>) {
  try {
    const store = read();
    store[login] = { at: Date.now(), raw: { ...store[login]?.raw, ...raw } };
    const logins = Object.keys(store);
    if (logins.length > MAX_LOGINS) {
      logins.sort((a, b) => (store[b].at ?? 0) - (store[a].at ?? 0));
      for (const l of logins.slice(MAX_LOGINS)) delete store[l];
    }
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    /* storage full or blocked: the next visit just waits for the server */
  }
}
