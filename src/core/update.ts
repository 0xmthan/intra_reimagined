// "Please update": the browsers' stores update the extension by themselves, so there's nothing to say
// about new versions. But a version the server doesn't allow anymore (REQUIRED in
// server/web/releases.ts) gets a popup, which only leaves updating or the original intra.
// Checked at most every 30 minutes (the server caches the answer for 5).
import { ask } from './gate';
import { setOff } from './switches';

const IR_API = (import.meta.env.VITE_IR_API as string | undefined)?.replace(/\/+$/, '');
const CHECK_KEY = 'updateCheck'; // { at, required }
const CHECK_EVERY = 30 * 60_000;

interface Ext {
  runtime: { getManifest(): { version: string; browser_specific_settings?: unknown } };
  storage: { local: { get(k: string): Promise<Record<string, unknown>>; set(i: Record<string, unknown>): Promise<void> } };
}
const ext = ((globalThis as { browser?: Ext }).browser ?? (globalThis as { chrome?: Ext }).chrome) as Ext | undefined;

const num = (v: string) => v.split('.').map(Number).reduce((acc, n) => acc * 1000 + (n || 0), 0);

/** The oldest version the server still allows for this browser, if it says so. */
async function fetchRequired(): Promise<string | undefined> {
  const res = await fetch(`${IR_API}/versions.json`, { credentials: 'omit', signal: AbortSignal.timeout(8000) });
  if (!res.ok) return undefined;
  // Only Firefox's copies carry Firefox's settings in their manifest.
  const browser = ext!.runtime.getManifest().browser_specific_settings ? 'firefox' : 'chrome';
  const required = ((await res.json()) as Record<string, { required?: unknown } | undefined>)[browser]?.required;
  return typeof required === 'string' && /^\d+\.\d+\.\d+$/.test(required) ? required : undefined;
}

/** Is this version too old to use? Then the popup about it stays until they update or go back to the original intra. The server not answering never makes it too old. */
export async function mustUpdate(): Promise<boolean> {
  if (!ext || !IR_API) return false;
  const current = ext.runtime.getManifest().version;
  let required: string | undefined;
  try {
    const cached = (await ext.storage.local.get(CHECK_KEY))[CHECK_KEY] as { at: number; required?: string } | undefined;
    if (cached && Date.now() - cached.at < CHECK_EVERY) required = cached.required;
    else {
      required = await fetchRequired();
      await ext.storage.local.set({ [CHECK_KEY]: { at: Date.now(), required } });
    }
  } catch {
    return false;
  }
  if (!required || num(required) <= num(current)) return false;
  void askToUpdate(current);
  return true;
}

async function askToUpdate(current: string) {
  const secondary = 'Use the original intra';
  const update = await ask({
    title: 'Please update Intra Reimagined',
    body: `Your version (${current}) is too old to keep working. Update to keep using it. You stay logged in, with your settings.`,
    primary: 'Update',
    secondary,
    mustAnswer: true,
  });
  if (!update) return void setOff(true);
  window.open(`${IR_API}/install`, '_blank', 'noopener'); // the browser's store
  const reload = await ask({
    title: 'Almost done',
    body: "Your browser updates it by itself. If it hasn't yet, look for updates on your browser's extensions page, then reload this page.",
    primary: 'Reload',
    secondary,
    mustAnswer: true,
  });
  if (reload) location.reload();
  else void setOff(true);
}
