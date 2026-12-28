// "Turn off Profile V3" from the setup popup (setup.ts). intra's switch only takes requests from its
// own settings page, so the popup leaves a note and goes there, and this does the rest: checks V3
// is really on (intra's request flips it either way), switches it off, waits until that works,
// then opens the classic intra.
import { ask, busy } from './gate';
import { csrf, pageFetch } from './intra-post';

const SETTINGS = 'https://profile.intra.42.fr/v3_early_access';
const PATH = '/v3_early_access';
const KEY = 'leaveV3';
const NOTE_LASTS = 60_000;
const EFFECT_TAKES = 20_000; // "a few seconds", says intra

interface StorageArea {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(key: string): Promise<void>;
}
const local = ((globalThis as { browser?: { storage: { local: StorageArea } } }).browser ??
  (globalThis as { chrome?: { storage: { local: StorageArea } } }).chrome)?.storage.local;

/** The popup's button. The note is in our storage, not in the address, so no link can switch it for someone. */
export async function leaveV3() {
  await local?.set({ [KEY]: Date.now() }).catch(() => {});
  location.href = SETTINGS;
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Runtime {
  runtime: { sendMessage(msg: unknown): Promise<{ opens?: boolean } | undefined> };
}
const ext = ((globalThis as { browser?: Runtime }).browser ?? (globalThis as { chrome?: Runtime }).chrome) as Runtime | undefined;

/** On a V3 page: is V3 only being looked at, not switched on? (No answer counts as on: leaveV3 checks again.) */
export const justVisitingV3 = async (): Promise<boolean> => (await ext?.runtime.sendMessage({ type: 'ir-classic-opens' }).catch(() => undefined))?.opens === true;

/** The classic version of this V3 page: the same student's profile, or your home page. */
export function openClassic() {
  const student = location.pathname.match(/^\/users\/[a-z0-9-]{1,32}\/?$/i)?.[0];
  location.href = new URL(student ?? '/', SETTINGS).href;
}

/** Does the classic home page open? With V3 on, it redirects to V3. */
const classicOpens = () => pageFetch('/', { credentials: 'include', cache: 'no-store', redirect: 'manual' }).then((r) => r.ok, () => false);

async function switchOff(): Promise<boolean> {
  const button = document.querySelector('#pv3-early-access-button-1')?.textContent ?? '';
  if (/leave/i.test(button)) {
    const res = await pageFetch(`${PATH}/switch`, {
      method: 'POST',
      credentials: 'include',
      redirect: 'manual', // it may lead to V3, another site
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-CSRF-Token': csrf() },
    });
    if (!res.ok && res.type !== 'opaqueredirect') return false;
  } else if (!button) return false; // not the page we know
  for (const end = Date.now() + EFFECT_TAKES; Date.now() < end; await pause(1500)) if (await classicOpens()) return true;
  return false;
}

/** On intra's V3 settings page, sent by our popup: true when it's done and the classic intra is opening. */
export async function finishLeavingV3(ready: Promise<void>): Promise<boolean> {
  if (location.pathname !== PATH) return false;
  const at = (await local?.get(KEY).catch(() => undefined))?.[KEY];
  if (typeof at !== 'number') return false;
  await local!.remove(KEY).catch(() => {});
  if (Date.now() - at > NOTE_LASTS) return false;
  const close = busy('Turning off Profile V3', 'This can take a few seconds. The classic intra opens when it’s done.');
  await ready;
  if (await switchOff().catch(() => false)) {
    location.replace('/');
    return true;
  }
  close();
  await ask({ title: "That didn't work", body: 'We couldn’t confirm that Profile V3 is off. Check on this page, and use intra’s own button if it’s still on.', secondary: 'OK' });
  return false;
}
