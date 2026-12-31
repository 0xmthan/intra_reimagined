// "New version available": tell the user when the server has a newer version than this one.
//  - Chrome only auto-updates Web Store extensions, so the Chrome zip is updated by hand.
//  - Firefox updates itself from updates.json, but only checks about once a day (and an extension
//    can't make it check sooner: runtime.requestUpdateCheck isn't in Firefox). Opening the new .xpi
//    installs it over this one, so the card's button does that.
//  - Copies from the browsers' stores are updated by the store: they never get the card.
// Checked at most every 30 minutes (the server caches the answer for 5); "Later" hides it for a day.
// A version the server doesn't allow anymore (REQUIRED in server/web/releases.ts) gets a popup
// instead, which only leaves updating or the original intra (mustUpdate).
import { ask } from './gate';
import { setHTML } from './html';
import { LOGO } from './logo';
import { setOff } from './switches';
import { getApiBase } from './api';

const CHECK_KEY = 'updateCheck'; // { at, latest, required }
const SNOOZE_KEY = 'updateSnooze'; // { version, until }
const CHECK_EVERY = 30 * 60_000;
const SNOOZE_FOR = 24 * 3_600_000;

interface Manifest {
  version: string;
  browser_specific_settings?: { gecko?: { update_url?: string } };
  update_url?: string;
}
interface Ext {
  runtime: { getManifest(): Manifest };
  storage: { local: { get(k: string): Promise<Record<string, unknown>>; set(i: Record<string, unknown>): Promise<void> } };
}
const ext = ((globalThis as { browser?: Ext }).browser ?? (globalThis as { chrome?: Ext }).chrome) as Ext | undefined;

const num = (v: string) => v.split('.').map(Number).reduce((acc, n) => acc * 1000 + (n || 0), 0);

/** Firefox copies carry Firefox's settings in their manifest; the Chrome zip doesn't. */
const isFirefox = () => !!ext?.runtime.getManifest().browser_specific_settings;

/**
 * From a browser's store? Then the store updates it. Our Firefox copies carry our update_url, the
 * store's don't (scripts/release.mjs); Chrome adds its own update_url to what its Web Store installs.
 */
const fromStore = () => {
  const m = ext?.runtime.getManifest();
  return isFirefox() ? !m?.browser_specific_settings?.gecko?.update_url : !!m?.update_url;
};

interface Versions {
  latest?: string;
  /** The oldest version still allowed. */
  required?: string;
}
const version = (v: unknown) => (typeof v === 'string' && /^\d+\.\d+\.\d+$/.test(v) ? v : undefined);

/** What the server says about versions for this browser. */
async function fetchVersions(): Promise<Versions> {
  const res = await fetch(`${getApiBase()}/versions.json`, { credentials: 'omit', signal: AbortSignal.timeout(8000) });
  if (!res.ok) return {};
  const j = ((await res.json()) as Record<string, { latest?: unknown; required?: unknown } | undefined>)[isFirefox() ? 'firefox' : 'chrome'];
  return { latest: version(j?.latest), required: version(j?.required) };
}

/** The installed version, a newer one if the server has it for this browser, and whether this one is too old to use. The server not answering never makes it too old. */
export async function updateInfo(): Promise<{ current: string; latest?: string; tooOld?: boolean } | undefined> {
  const manifest = ext?.runtime.getManifest();
  if (!ext || !getApiBase() || !manifest) return undefined;
  const current = manifest.version;
  let found: Versions;
  try {
    const api = getApiBase();
    const cached = (await ext.storage.local.get(CHECK_KEY))[CHECK_KEY] as ({ at: number; api?: string } & Versions) | undefined;
    if (cached && cached.api === api && Date.now() - cached.at < CHECK_EVERY) found = cached;
    else {
      found = await fetchVersions();
      await ext.storage.local.set({ [CHECK_KEY]: { at: Date.now(), api, ...found } });
    }
  } catch {
    return { current };
  }
  const newer = (v?: string) => (v && num(v) > num(current) ? v : undefined);
  return { current, latest: fromStore() ? undefined : newer(found.latest), tooOld: !!newer(found.required) };
}

/** Store copies: the store's page. Firefox: the newest .xpi (opening it installs it over this one). Chrome: our install page, at its update steps. */
export const installUrl = () => (fromStore() ? `${getApiBase()}/install` : isFirefox() ? `${getApiBase()}/firefox/latest.xpi` : `${getApiBase()}/install#update`);

/** Is this version too old to use? Then the popup about it stays until they update or go back to the original intra. */
export async function mustUpdate(): Promise<boolean> {
  const info = await updateInfo();
  if (!info?.tooOld) return false;
  void askToUpdate(info.current, info.latest);
  return true;
}

async function askToUpdate(current: string, latest?: string) {
  const secondary = 'Use the original intra';
  const update = await ask({
    title: 'Please update Intra Reimagined',
    body: `Your version (${current}) is too old to keep working. Update${latest ? ` to ${latest}` : ''} to keep using it. You stay logged in, with your settings.`,
    primary: 'Update',
    secondary,
    mustAnswer: true,
  });
  if (!update) return void setOff(true);
  window.open(installUrl(), '_blank', 'noopener');
  const reload = await ask({
    title: 'Almost done',
    body: fromStore() ? "Your browser updates it by itself. If it hasn't yet, look for updates on your browser's extensions page, then reload this page." : isFirefox() ? "Click Add when Firefox asks to install it, then reload this page." : 'Follow the update steps on the page that just opened, then reload this page.',
    primary: 'Reload',
    secondary,
    mustAnswer: true,
  });
  if (reload) location.reload();
  else void setOff(true);
}

/** Corner card on intra pages when a newer version is out (unless snoozed for it). */
export async function notifyUpdate() {
  const info = await updateInfo();
  if (!info?.latest || document.querySelector('intra-reimagined-update')) return;
  const snooze = (await ext!.storage.local.get(SNOOZE_KEY))[SNOOZE_KEY] as { version: string; until: number } | undefined;
  if (snooze?.version === info.latest && snooze.until > Date.now()) return;

  const host = document.createElement('intra-reimagined-update');
  const root = host.attachShadow({ mode: 'closed' });
  setHTML(
    root,
    `<style>${CSS}</style>
    <div class="card" role="status">
      <div class="logo">${LOGO}</div>
      <div class="text">
        <b>Update available</b>
        <span>Intra Reimagined ${info.latest} is out (you have ${info.current}).${isFirefox() ? ' Firefox asks to install it, then you\'re on the new one.' : ''}</span>
        <div class="actions">
          <a class="primary" href="${installUrl()}" target="_blank" rel="noopener">${isFirefox() ? 'Update' : 'Download'}</a>
          <button class="later">Later</button>
        </div>
      </div>
    </div>`,
  );
  const close = () => host.remove();
  root.querySelector('.later')!.addEventListener('click', () => {
    void ext!.storage.local.set({ [SNOOZE_KEY]: { version: info.latest, until: Date.now() + SNOOZE_FOR } });
    close();
  });
  root.querySelector('.primary')!.addEventListener('click', close);
  document.documentElement.appendChild(host);
}

const CSS = `
:host { all: initial; }
.card {
  position: fixed; right: 16px; bottom: var(--ir-update-bottom, 16px); z-index: 2147483646;
  display: flex; gap: 12px; width: min(340px, calc(100vw - 32px)); box-sizing: border-box;
  padding: 14px 16px; border-radius: 14px;
  background: var(--ir-surface); color: var(--ir-text); border: 1px solid rgba(var(--ir-ink), 0.09);
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.35);
  font: 14px/1.45 futura-pt, Helvetica, Arial, sans-serif;
  animation: rise 220ms cubic-bezier(.2, .8, .2, 1);
}
.logo { flex: none; width: 36px; height: 36px; border-radius: 10px; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.12); display: grid; place-items: center; }
.logo svg { width: 36px; height: 36px; }
.text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
b { font-size: 15px; font-weight: 600; }
span { color: var(--ir-muted); }
.actions { display: flex; gap: 8px; margin-top: 10px; }
.actions > * {
  font: inherit; font-weight: 600; cursor: pointer; text-decoration: none;
  padding: 7px 14px; border-radius: 8px; border: 0;
}
.primary { background: var(--ir-accent); color: #fff; }
.primary:hover { filter: brightness(1.08); }
.later { background: rgba(var(--ir-ink), 0.07); color: var(--ir-text); }
.later:hover { background: rgba(var(--ir-ink), 0.12); }
:focus-visible { outline: 2px solid var(--ir-accent); outline-offset: 2px; }
@keyframes rise { from { opacity: 0; transform: translateY(10px); } }
@media (prefers-reduced-motion: reduce) { .card { animation: none; } }
`;
