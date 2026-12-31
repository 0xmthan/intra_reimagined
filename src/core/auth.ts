// Login with 42 for our API server (see server/auth.ts). "Connect" sends this tab through the
// server's OAuth flow; it comes back to the same intra page with our token in the URL fragment,
// which we keep in extension storage and send as `Authorization: Bearer` from then on.
// Each server signs its own tokens, so they are kept per server (api.ts): switching the server in
// Settings switches the login too, and never touches the others.
import { DEFAULT_API, getApiBase, onApiChange, readPerServer, writePerServer, type KV } from './api';

/** Built with an API server, so the extension needs a login with 42. */
export const NEEDS_LOGIN = !!DEFAULT_API;
const TOKEN_KEY = 'apiToken';
const TOKENS_KEY = 'apiTokens'; // the other servers' tokens, by address
const STATE_KEY = 'apiAuthState';
const ENDED_KEY = 'loginEnded'; // whose login the server stopped accepting
const ENDED_MAP = 'loginEndedByServer';

const storage = ((globalThis as { browser?: { storage: { local: KV } } }).browser ??
  (globalThis as { chrome?: { storage: { local: KV } } }).chrome)?.storage.local;

let token: Promise<string | undefined> | undefined;

const getStored = (api = getApiBase()): Promise<string | undefined> =>
  storage ? readPerServer(storage, api, TOKEN_KEY, TOKENS_KEY).catch(() => undefined) : Promise.resolve(undefined);

export function getToken(): Promise<string | undefined> {
  return (token ??= getStored());
}

// Another server is in use now: its login (or none) replaces the one in memory.
onApiChange(() => {
  token = undefined;
  void getToken().then((t) => setLoginHint(!!t));
});

/**
 * The server rejected our token (expired): forget it, but remember whose it was, so the background
 * can renew it (renew.ts). Logging out on purpose is `logOut`.
 */
export async function dropToken() {
  const api = getApiBase();
  const old = await token;
  if (!old) return; // another request already did
  const stored = await getStored(api);
  if (stored && stored !== old) return void (token = Promise.resolve(stored)); // renewed meanwhile
  token = Promise.resolve(undefined);
  setLoginHint(false);
  if (!stored || !storage) return; // logged out in another tab
  await writePerServer(storage, api, TOKEN_KEY, TOKENS_KEY, undefined).catch(() => {});
  await writePerServer(storage, api, ENDED_KEY, ENDED_MAP, old.split('.')[0]).catch(() => {});
}

/** Logs out on purpose: nothing is left to renew, so only the popup's button logs in again. */
export async function logOut() {
  const api = getApiBase();
  token = Promise.resolve(undefined);
  setLoginHint(false);
  if (!storage) return;
  await Promise.all([
    writePerServer(storage, api, TOKEN_KEY, TOKENS_KEY, undefined).catch(() => {}),
    writePerServer(storage, api, ENDED_KEY, ENDED_MAP, undefined).catch(() => {}),
  ]);
}

// Extension storage is async, so on its own the page would show intra's old design for a moment
// before we know you're logged in. A per-origin mirror (just a yes/no, never the token) lets us
// apply the redesign at document_start; the real check follows.
const HINT_KEY = 'intra-reimagined:auth';

export function loginHint(): boolean {
  try {
    return localStorage.getItem(HINT_KEY) === '1';
  } catch {
    return false;
  }
}

export function setLoginHint(on: boolean) {
  try {
    if (on) localStorage.setItem(HINT_KEY, '1');
    else localStorage.removeItem(HINT_KEY);
  } catch {
    /* storage blocked: we just wait for extension storage */
  }
}

/** Logged in before, until the login ran out: no need for the whole setup again. */
export const wasLoggedIn = (): Promise<boolean> =>
  storage ? readPerServer(storage, getApiBase(), ENDED_KEY, ENDED_MAP).then((v) => !!v, () => false) : Promise.resolve(false);

/** 42's own sign-in and OAuth pages: that's where "Log in" leads, so never cover them. */
export const onSignIn = () => /^(api|auth|signin)\.intra\.42\.fr$/.test(location.hostname);

/** Leave this page for 42's login, coming back here afterwards. */
export async function connect() {
  const api = getApiBase();
  if (!api || !storage) return;
  const nonce = [...crypto.getRandomValues(new Uint8Array(18))].map((b) => b.toString(16).padStart(2, '0')).join('');
  await storage.set({ [STATE_KEY]: nonce });
  const back = new URL(location.href);
  back.hash = '';
  location.href = `${api}/auth/start?${new URLSearchParams({ state: nonce, return: back.toString() })}`;
}

/** On the way back from the login: keep the token (if it answers our own request) and tidy the URL. */
export function consumeAuthRedirect() {
  const frag = new URLSearchParams(location.hash.slice(1));
  const state = frag.get('ir-state');
  if (!state) return;
  history.replaceState(history.state, '', location.pathname + location.search);
  const got = frag.get('ir-auth');
  if (!storage) return;
  const api = getApiBase();
  token = storage.get(STATE_KEY).then(async (r) => {
    await storage.remove(STATE_KEY);
    if (!got || r[STATE_KEY] !== state) return getStored(api);
    await writePerServer(storage, api, TOKEN_KEY, TOKENS_KEY, got);
    await writePerServer(storage, api, ENDED_KEY, ENDED_MAP, undefined);
    return got;
  }, () => undefined);
}
