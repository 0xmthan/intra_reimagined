// Self-hosted extension releases from RELEASES_DIR (a folder the release script copies into;
// read-only here): the signed .xpi files and Firefox's updates.json, plus unpacked Chrome zips.
//
//   /install       → the browser's store page (STORE), or until there is one our own page (install-page.ts)
//   /firefox/latest.xpi  → the newest .xpi (opening it installs it: the extension's update card)
//   /chrome/latest.zip, /chrome/intra-reimagined-<v>-chrome.zip
//   /versions.json → { firefox, chrome }, each { latest, required }: what the extension checks for updates
//   /chrome/latest.json  → { version }: the same for Chrome copies up to 1.0.5
import { createReadStream } from 'node:fs';
import { readFile, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { chromePage, firefoxPage } from './install-page.ts';

const DIR = process.env.RELEASES_DIR || new URL('../releases/', import.meta.url).pathname;
const XPI = /^\/xpi\/(intra-reimagined-\d+\.\d+\.\d+\.xpi)$/;
const CHROME_ZIP = /^intra-reimagined-(\d+\.\d+\.\d+)-chrome\.zip$/;
export const REPO = 'https://github.com/0xmthan/intra_reimagined';
/** Where /install leads: the extension's page in each browser's store. Empty: our own page. */
const STORE = {
  firefox: 'https://addons.mozilla.org/firefox/addon/intra-reimagined/',
  chrome: 'https://chromewebstore.google.com/detail/intra-reimagined/ncnfdmnampoedfljihbemmkolpcmecdk',
};
/**
 * The oldest version that may still be used: older ones get a popup that only leaves updating or the
 * original intra (src/core/update.ts). Raise it when an old version would break or is unsafe, and
 * only once people can get the newer one. A browser without a build that new here is left alone.
 */
const REQUIRED = '0.0.0';
const num = (v: string) => v.split('.').map(Number).reduce((acc, n) => acc * 1000 + n, 0);

async function sendFile(res: ServerResponse, file: string, type: string, cache: string) {
  try {
    const s = await stat(file);
    if (!s.isFile()) throw new Error('not a file');
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': String(s.size), 'Cache-Control': cache });
    createReadStream(file).pipe(res);
  } catch {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end('{"error":"not found"}');
  }
}

/** Not cached, so a new store link counts right away. */
export function redirect(res: ServerResponse, to: string) {
  res.writeHead(302, { Location: to, 'Cache-Control': 'no-store' });
  res.end();
}

/** The newest .xpi listed in updates.json, if any. */
async function latestFirefox(): Promise<{ version: string; update_link: string } | undefined> {
  try {
    const j = JSON.parse(await readFile(join(DIR, 'updates.json'), 'utf8')) as {
      addons: Record<string, { updates: { version: string; update_link: string }[] }>;
    };
    return Object.values(j.addons)
      .flatMap((a) => a.updates)
      .sort((a, b) => num(b.version) - num(a.version))[0];
  } catch {
    return undefined;
  }
}

/** /firefox/latest.xpi → the newest .xpi. */
async function sendLatest(res: ServerResponse) {
  const latest = await latestFirefox();
  if (!latest) {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end('{"error":"no release published yet"}');
    return;
  }
  redirect(res, latest.update_link);
}

/** The newest Chrome zip in RELEASES_DIR, if any. */
async function latestChrome(): Promise<{ file: string; version: string } | undefined> {
  const files = await readdir(DIR).catch(() => [] as string[]);
  return files
    .map((file) => ({ file, version: file.match(CHROME_ZIP)?.[1] ?? '' }))
    .filter((z) => z.version)
    .sort((a, b) => num(b.version) - num(a.version))[0];
}

// Firefox and its forks (Zen, Floorp, LibreWolf, Firefox for Android) say "Firefox/" in their UA.
const isFirefox = (req: IncomingMessage) => /\bFirefox\//.test(String(req.headers['user-agent'] ?? ''));

/** Our install page for the visitor's browser. */
async function sendInstallPage(req: IncomingMessage, res: ServerResponse) {
  const firefox = isFirefox(req);
  const version = (await (firefox ? latestFirefox() : latestChrome()))?.version;
  res.writeHead(version ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(firefox ? firefoxPage(version) : chromePage(version));
}

/** The newest version for each browser and the oldest one still allowed (null: none, or nothing new enough to update to). */
async function versions() {
  const [firefox, chrome] = await Promise.all([latestFirefox(), latestChrome()]);
  const of = (latest?: string) => ({ latest: latest ?? null, required: latest && num(REQUIRED) > 0 && num(latest) >= num(REQUIRED) ? REQUIRED : null });
  return { firefox: of(firefox?.version), chrome: of(chrome?.version) };
}

/** Handles /install, /versions.json, /updates.json, /xpi/<file> and /chrome/<file>; returns false for any other path. */
export function serveRelease(pathname: string, req: IncomingMessage, res: ServerResponse): boolean {
  if (pathname === '/install') {
    const store = isFirefox(req) ? STORE.firefox : STORE.chrome;
    if (store) redirect(res, store);
    else void sendInstallPage(req, res);
    return true;
  }
  if (pathname === '/firefox/latest.xpi') {
    void sendLatest(res);
    return true;
  }
  if (pathname === '/versions.json') {
    void versions().then((v) => {
      // Public, and read by the extension from intra pages: any origin may ask.
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=300', 'Access-Control-Allow-Origin': '*' });
      res.end(JSON.stringify(v));
    });
    return true;
  }
  if (pathname === '/chrome/latest.json') {
    void latestChrome().then((z) => {
      // Public, and read by the extension from intra pages: any origin may ask.
      res.writeHead(z ? 200 : 404, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=300', 'Access-Control-Allow-Origin': '*' });
      res.end(JSON.stringify(z ? { version: z.version } : { error: 'no chrome build yet' }));
    });
    return true;
  }
  if (pathname === '/chrome/latest.zip') {
    void latestChrome().then((z) => {
      res.writeHead(z ? 302 : 404, z ? { Location: `/chrome/${z.file}`, 'Cache-Control': 'no-store' } : { 'Content-Type': 'text/plain' });
      res.end(z ? undefined : 'No Chrome build published yet.');
    });
    return true;
  }
  const cz = pathname.match(/^\/chrome\/(.+)$/)?.[1];
  if (cz && CHROME_ZIP.test(cz)) {
    void sendFile(res, join(DIR, cz), 'application/zip', 'public, max-age=31536000, immutable');
    return true;
  }
  if (pathname === '/updates.json') {
    // Short cache: Firefox should see a new version within minutes of a release.
    void sendFile(res, join(DIR, 'updates.json'), 'application/json; charset=utf-8', 'public, max-age=60');
    return true;
  }
  const m = pathname.match(XPI);
  if (m) {
    // A version's file never changes once published.
    void sendFile(res, join(DIR, m[1]), 'application/x-xpinstall', 'public, max-age=31536000, immutable');
    return true;
  }
  return false;
}
