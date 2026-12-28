// Background (event page): get new versions to users fast. Firefox looks for add-on updates
// about once a day; we also ask at startup and every hour, and apply an update as soon as
// Firefox has downloaded it instead of waiting for the next browser restart.
import { accept } from './core/intra-page';
import { renewLogin } from './core/renew';

interface UpdateApi {
  runtime: {
    requestUpdateCheck(): Promise<unknown>;
    reload(): void;
    getManifest(): { version: string };
    onStartup: { addListener(cb: () => void): void };
    onInstalled: { addListener(cb: (details: { reason: string; previousVersion?: string }) => void): void };
    onUpdateAvailable: { addListener(cb: () => void): void };
  };
  storage: { local: { set(items: Record<string, unknown>): Promise<void> } };
  alarms: {
    create(name: string, info: { delayInMinutes?: number; periodInMinutes: number }): void;
    onAlarm: { addListener(cb: (alarm: { name: string }) => void): void };
  };
}

const api = ((globalThis as { browser?: UpdateApi }).browser ?? (globalThis as { chrome?: UpdateApi }).chrome)!;
const ALARM = 'ir-update-check';

const check = () => {
  // Rejects when the add-on has no update source (e.g. a temporary dev install): nothing to do.
  api.runtime.requestUpdateCheck().catch(() => {});
};

const schedule = () => api.alarms.create(ALARM, { delayInMinutes: 1, periodInMinutes: 60 });

// A new id per browser start: popups dismissed with "Skip" / "Continue" come back after a restart (gate.ts).
const newSession = () => api.storage.local.set({ browserSession: crypto.randomUUID() }).catch(() => {});

api.runtime.onStartup.addListener(() => {
  newSession();
  schedule();
  check();
  void renewLogin();
});
api.runtime.onInstalled.addListener(({ reason, previousVersion }) => {
  newSession();
  schedule();
  if (reason === 'install') api.storage.local.set({ installedAt: Date.now() }).catch(() => {}); // announcements wait a day before popping up (news.ts)
  // Updated (not a first install, nor a reload of the same version): the next intra page says so (whats-new.ts).
  const { version } = api.runtime.getManifest();
  if (reason === 'update' && previousVersion !== version) api.storage.local.set({ updatedTo: version }).catch(() => {});
});
api.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== ALARM) return;
  check();
  void renewLogin();
});

// A new version is downloaded: switch to it now. Open intra tabs pick it up on their next load.
api.runtime.onUpdateAvailable.addListener(() => api.runtime.reload());

// ---------- reading intra pages for our windows (core/intra-page.ts: Clusters, Shop, Achievements, the Holy Graph) ----------
// A page can't read another intra site, so it asks here. Read-only, and only these pages.
const READABLE = [
  /^https:\/\/meta\.intra\.42\.fr\/clusters(\.json)?$/,
  /^https:\/\/cdn\.intra\.42\.fr\/cluster\/image\/\d+\/[^/?#]+\.svg$/,
  /^https:\/\/shop\.intra\.42\.fr\/$/,
  /^https:\/\/profile\.intra\.42\.fr\/users\/[a-z0-9-]{1,32}\/achievements$/,
  /^https:\/\/projects\.intra\.42\.fr\/projects\/graph(\?login=[a-z0-9-]{1,32})?$/,
  /^https:\/\/projects\.intra\.42\.fr\/project_data\.json\?cursus_id=\d+&campus_id=\d*(&login=[a-z0-9-]{1,32})?$/,
  /^https:\/\/projects\.intra\.42\.fr\/projects\/[\w.-]{1,100}$/, // a team's size
];
interface MessageApi {
  runtime: { onMessage: { addListener(cb: (msg: unknown, sender: unknown, reply: (answer: unknown) => void) => boolean): void } };
}

async function readIntra(url: string) {
  const res = await fetch(url, { credentials: 'include', headers: { Accept: accept(url) } });
  if (!res.ok) throw new Error(`intra ${res.status}`);
  if (res.redirected && res.url !== url) throw new Error('logged out of intra'); // sent to the sign-in page
  return res.text();
}

(api as unknown as MessageApi).runtime.onMessage.addListener((msg, _sender, reply) => {
  const { type, url } = (msg ?? {}) as { type?: string; url?: unknown };
  if (type === 'ir-renew-login') {
    // The login ran out (setup.ts): before the popup asks for it.
    renewLogin(5 * 60_000).then((renewed) => reply({ renewed }));
    return true;
  }
  if (type === 'ir-classic-opens') {
    // Asked on profile-v3 (leave-v3.ts): with V3 switched on, intra's classic home page redirects there.
    fetch('https://profile.intra.42.fr/', { credentials: 'include', cache: 'no-store', redirect: 'manual' }).then((r) => reply({ opens: r.ok }), () => reply({}));
    return true;
  }
  if (type !== 'ir-read-intra' || typeof url !== 'string' || !READABLE.some((r) => r.test(url))) return false;
  readIntra(url).then((text) => reply({ text }), (e) => reply({ error: String((e as Error).message ?? e) }));
  return true; // answered later
});
