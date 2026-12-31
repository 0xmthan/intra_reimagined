// Which backend server the extension talks to, chosen in Settings → Intra Reimagined → Backend server.
// The build's VITE_IR_API is the default (production); a full local server and any servers the user
// adds can be picked instead. Every module asks `getApiBase()` at the moment it needs the address, so a
// change applies at once (onApiChange tells the parts that hold a connection, like the chat).
// Logins are kept per server (readPerServer / writePerServer): each server signs its own tokens.

/** The server this build was made for (empty: built without an API server). Never removable. */
export const DEFAULT_API = ((import.meta.env.VITE_IR_API as string | undefined) ?? '').replace(/\/+$/, '');
/** A full server run on this machine (`pnpm server`). */
export const LOCAL_API = 'http://127.0.0.1:8787';

const URL_KEY = 'irApiUrl';
const CUSTOM_KEY = 'irCustomServers';

export interface KV {
  get(keys: string | string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}
interface Ext {
  storage?: {
    local: KV;
    onChanged?: { addListener(fn: (changes: Record<string, { newValue?: unknown }>, area: string) => void): void };
  };
}
const ext = ((globalThis as { browser?: Ext }).browser ?? (globalThis as { chrome?: Ext }).chrome) as Ext | undefined;
const area = ext?.storage?.local;

export interface ServerEntry {
  url: string;
  label: string;
  kind: 'default' | 'local' | 'custom';
}
interface Custom {
  url: string;
  label: string;
}

/** `https://host[:port][/path]` or `http://…` without a trailing slash; undefined if it isn't an address. */
export function normalizeApiUrl(raw: string): string | undefined {
  try {
    const u = new URL(raw.trim());
    if ((u.protocol !== 'https:' && u.protocol !== 'http:') || !u.hostname || u.username || u.password) return undefined;
    return (u.origin + u.pathname).replace(/\/+$/, '');
  } catch {
    return undefined;
  }
}

let currentApi = DEFAULT_API;
let customs: Custom[] = [];
const listeners = new Set<(url: string) => void>();

const parseCustoms = (v: unknown): Custom[] =>
  Array.isArray(v)
    ? v.flatMap((c: { url?: unknown; label?: unknown }) => {
        const url = typeof c?.url === 'string' ? normalizeApiUrl(c.url) : undefined;
        return url ? [{ url, label: typeof c.label === 'string' && c.label ? c.label.slice(0, 32) : new URL(url).host }] : [];
      })
    : [];
const active = (raw: unknown) => (typeof raw === 'string' ? normalizeApiUrl(raw) : undefined) ?? DEFAULT_API;

function notify() {
  for (const fn of [...listeners]) {
    try {
      fn(currentApi);
    } catch {
      /* one listener failing must not stop the others */
    }
  }
}

let ready: Promise<string> | undefined;
/** Reads the choice from storage once (content.ts waits for it before anything else) and follows changes made in other tabs. */
export function initApi(): Promise<string> {
  return (ready ??= (async () => {
    if (area) {
      const r = await area.get([URL_KEY, CUSTOM_KEY]).catch(() => ({}) as Record<string, unknown>);
      currentApi = active(r[URL_KEY]);
      customs = parseCustoms(r[CUSTOM_KEY]);
    }
    ext?.storage?.onChanged?.addListener((changes, name) => {
      if (name !== 'local') return;
      if (changes[CUSTOM_KEY]) customs = parseCustoms(changes[CUSTOM_KEY].newValue);
      if (changes[URL_KEY]) {
        const next = active(changes[URL_KEY].newValue);
        if (next !== currentApi) {
          currentApi = next;
          notify();
        }
      }
    });
    return currentApi;
  })());
}

/** For the background script, which doesn't run initApi. */
export async function loadApiBase(): Promise<string> {
  if (!area) return DEFAULT_API;
  const r = await area.get(URL_KEY).catch(() => ({}) as Record<string, unknown>);
  return active(r[URL_KEY]);
}

/** The server in use right now ('' = none). */
export const getApiBase = () => currentApi;
export const hasApi = () => !!currentApi;

export function listServers(): ServerEntry[] {
  const out: ServerEntry[] = [];
  if (DEFAULT_API) out.push({ url: DEFAULT_API, label: 'Production', kind: 'default' });
  if (LOCAL_API !== DEFAULT_API) out.push({ url: LOCAL_API, label: 'Localhost', kind: 'local' });
  for (const c of customs) if (!out.some((s) => s.url === c.url)) out.push({ ...c, kind: 'custom' });
  if (currentApi && !out.some((s) => s.url === currentApi)) out.push({ url: currentApi, label: new URL(currentApi).host, kind: 'custom' });
  return out;
}

/** Switches every request (and the chat) to `url`; anything unusable means the default. */
export async function setApiBase(url: string): Promise<string> {
  const next = normalizeApiUrl(url) ?? DEFAULT_API;
  if (!area) return currentApi;
  if (next === DEFAULT_API) await area.remove(URL_KEY);
  else await area.set({ [URL_KEY]: next });
  if (next !== currentApi) {
    currentApi = next;
    notify();
  }
  return currentApi;
}

export async function addCustomServer(raw: string, label?: string): Promise<{ server: ServerEntry } | { error: string }> {
  const url = normalizeApiUrl(raw);
  if (!url) return { error: 'Enter a full address, like http://127.0.0.1:4387 or https://example.com' };
  if (listServers().some((s) => s.url === url)) return { error: 'That server is already in the list.' };
  if (!area) return { error: "Couldn't save it in this browser." };
  const entry: Custom = { url, label: label?.trim().slice(0, 32) || new URL(url).host };
  customs = [...customs, entry];
  await area.set({ [CUSTOM_KEY]: customs });
  return { server: { ...entry, kind: 'custom' } };
}

/** Takes a custom server off the list; true when it was the one in use (the default is back then). */
export async function removeCustomServer(url: string): Promise<boolean> {
  customs = customs.filter((c) => c.url !== url);
  await area?.set({ [CUSTOM_KEY]: customs });
  if (currentApi !== url) return false;
  await setApiBase(DEFAULT_API);
  return true;
}

/** Runs when the server in use changes (here or in another tab); returns what stops it. */
export function onApiChange(fn: (url: string) => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

// Per-server values (the login token, whether a login ended): the default server keeps the keys older
// versions wrote, so nobody is logged out by this; every other server has its own entry in a map.
export async function readPerServer(kv: KV, api: string, defaultKey: string, mapKey: string): Promise<string | undefined> {
  if (api === DEFAULT_API) {
    const v = (await kv.get(defaultKey))[defaultKey];
    return typeof v === 'string' ? v : undefined;
  }
  const v = ((await kv.get(mapKey))[mapKey] as Record<string, unknown> | undefined)?.[api];
  return typeof v === 'string' ? v : undefined;
}

export async function writePerServer(kv: KV, api: string, defaultKey: string, mapKey: string, value: string | undefined): Promise<void> {
  if (api === DEFAULT_API) {
    if (value === undefined) await kv.remove(defaultKey);
    else await kv.set({ [defaultKey]: value });
    return;
  }
  const next = { ...(((await kv.get(mapKey))[mapKey] as Record<string, unknown> | undefined) ?? {}) };
  if (value === undefined) delete next[api];
  else next[api] = value;
  await kv.set({ [mapKey]: next });
}
