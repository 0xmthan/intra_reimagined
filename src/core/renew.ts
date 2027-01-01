// Keeps you logged in (background.ts runs it): our logins last 30 days, and 42 doesn't ask again
// once someone has approved the app, so a new one can be fetched without a page or a click.
// Only for whoever logged in here before, and only as the same 42 login: a first login is always
// the popup's button (setup.ts), where they agree to it. Where it can't work (42 wants an answer,
// signed out of intra, no identity API as on Android), nothing happens and the popup asks.
const IR_API = (import.meta.env.VITE_IR_API as string | undefined)?.replace(/\/+$/, '');
const EARLY = 3 * 86_400_000; // before it runs out
const HOUR = 3_600_000;
const TOKEN = /^([a-z0-9-]{1,32})\.(\d{13})\.[A-Za-z0-9_-]{43}$/;

interface Ext {
  identity?: { getRedirectURL(): string; launchWebAuthFlow(o: { url: string; interactive: boolean }): Promise<string | undefined> };
  storage: { local: { get(keys: string[]): Promise<Record<string, unknown>>; set(items: Record<string, unknown>): Promise<void>; remove(key: string): Promise<void> } };
}
const ext = ((globalThis as { browser?: Ext }).browser ?? (globalThis as { chrome?: Ext }).chrome)!;

let running: Promise<boolean> | undefined;

/** Renews a login that ran out or is about to; true when there's a new one. Tried at most once per `every`. */
export const renewLogin = (every = HOUR): Promise<boolean> => (running ??= renew(every).catch(() => false).finally(() => (running = undefined)));

async function renew(every: number): Promise<boolean> {
  if (!IR_API || !ext.identity) return false;
  const { apiToken, loginEnded, renewTriedAt } = await ext.storage.local.get(['apiToken', 'loginEnded', 'renewTriedAt']);
  const [, login, until] = (typeof apiToken === 'string' && apiToken.match(TOKEN)) || [];
  if (login && Number(until) - Date.now() > EARLY) return false;
  const who = login ?? loginEnded;
  if (typeof who !== 'string') return false; // never logged in here
  if (typeof renewTriedAt === 'number' && Math.abs(Date.now() - renewTriedAt) < every) return false;
  await ext.storage.local.set({ renewTriedAt: Date.now() });

  const state = [...crypto.getRandomValues(new Uint8Array(18))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const url = `${IR_API}/auth/start?${new URLSearchParams({ state, return: ext.identity.getRedirectURL() })}`;
  const back = await ext.identity.launchWebAuthFlow({ url, interactive: false });
  const got = new URLSearchParams(back?.split('#')[1]);
  const token = got.get('ir-auth');
  if (!token || got.get('ir-state') !== state || token.match(TOKEN)?.[1] !== who) return false;
  const now = await ext.storage.local.get(['apiToken', 'loginEnded']);
  if (!now.apiToken && !now.loginEnded) return false; // logged out meanwhile
  await ext.storage.local.set({ apiToken: token });
  await ext.storage.local.remove('loginEnded');
  return true;
}
