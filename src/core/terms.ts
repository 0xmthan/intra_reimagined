// Accepting the Terms and the Privacy Policy, in a popup of its own once you're logged in. Until
// then nothing is redesigned, loaded or recorded (acceptFirst). Whoever was already logged in when
// the extension updated gets it too, and everyone again when a new version of them comes out. The
// server keeps who accepted, which version and when (server/routes/terms.ts); its answer is
// remembered here for a while.
import { getToken, logOut, onSignIn } from './auth';
import { ask, dismiss } from './gate';

const IR_API = (import.meta.env.VITE_IR_API as string | undefined)?.replace(/\/+$/, '');
const KEY = 'terms';
const CHECK_EVERY = 6 * 3_600_000;

interface StorageArea {
  get(keys: string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(key: string): Promise<void>;
}
const local = ((globalThis as { browser?: { storage: { local: StorageArea } } }).browser ??
  (globalThis as { chrome?: { storage: { local: StorageArea } } }).chrome)?.storage.local;

async function call(token: string, version?: string): Promise<Record<string, unknown> | undefined> {
  try {
    const res = await fetch(`${IR_API}/v1/me/terms`, {
      method: version ? 'PUT' : 'GET',
      credentials: 'omit',
      signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Bearer ${token}`, ...(version && { 'Content-Type': 'application/json' }) },
      body: version && JSON.stringify({ version }),
    });
    return res.ok ? ((await res.json()) as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

const known = async () => (await local?.get([KEY]).catch(() => ({}) as Record<string, unknown>))?.[KEY] as { login?: string; at?: number } | undefined;

/** Before anything else happens with a login: true once they've accepted some version in this browser (askTerms checks for a newer one later). */
export async function acceptFirst(): Promise<boolean> {
  const login = (await getToken())?.split('.')[0];
  if (!login || (await known())?.login === login) return true;
  return onSignIn() ? false : askTerms();
}

/** Asks whoever hasn't accepted the current version. False = they logged out instead (the page reloads). Our server not answering never blocks anyone: it's asked again on a later page. */
export async function askTerms(): Promise<boolean> {
  const token = IR_API && !onSignIn() ? await getToken() : undefined;
  if (!token || !local) return true;
  const login = token.split('.')[0];
  const last = await known();
  if (last?.login === login && Date.now() - (last.at ?? 0) < CHECK_EVERY) return true;

  const now = await call(token);
  if (typeof now?.version !== 'string') return true;
  let agreed = now.agreed === true;
  if (!agreed) {
    const date = new Date(now.version).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    const yes = await ask({
      title: now.before ? 'Our terms have changed' : 'Terms and privacy',
      body: now.before
        ? `We updated our {terms} or {privacy} on ${date}. Please accept the new version to keep using Intra Reimagined.`
        : "To use Intra Reimagined, please accept our {terms} and {privacy}.\n\nIn short: our server stores your 42 login, what you add (like comments and friends) and copies of some data from 42. There are no ads, and we don't sell data.",
      primary: 'Accept',
      secondary: 'Log out',
      note: "Logging out brings back the original intra. To have data we already store deleted, email me@mthan.dev.",
      mustAnswer: true,
    });
    if (!yes) {
      await Promise.all([logOut(), dismiss('setup')]);
      location.reload();
      return false;
    }
    agreed = (await call(token, now.version))?.agreed === true;
  }
  if (agreed) await local.set({ [KEY]: { login, at: Date.now() } }).catch(() => {});
  return true;
}
