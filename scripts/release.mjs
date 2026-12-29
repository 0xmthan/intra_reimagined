// Bumps the version, builds, signs and publishes the extension.
//
//   pnpm release [patch|minor|major|<x.y.z>]   sign on AMO ("unlisted": not shown on AMO) and publish
//                                              the signed .xpi + updates.json on our server
//   pnpm package [patch|minor|major|<x.y.z>]   only write the zips to release/ (no signing)
//   pnpm release … --no-publish                sign and write updates.json to release/, but don't
//                                              copy anything to the server (CI publishes it from digi)
//
// Users install it once, from the links in the README; after that Firefox updates them from
// https://intra.mthan.dev/updates.json (manifest update_url), checked hourly by background.ts.
// Chromium browsers get this version's Chrome zip instead (/chrome/latest.zip), to load unpacked
// (no auto-updates: Chrome only allows those from its Web Store).
//
// .env.release (gitignored):
//   WEB_EXT_API_KEY, WEB_EXT_API_SECRET  AMO API credentials (addons.mozilla.org/developers/addon/api/key/)
//   IR_UPDATES_BASE   public base URL of the server       (default https://intra.mthan.dev)
//   IR_DEPLOY         scp target for the releases folder, e.g. myhost:path/to/releases (needed to publish)
//
// On master, CI runs this (with --no-publish) for every extension change (.github/workflows/ci.yml).
import { execFileSync } from 'node:child_process';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

const manual = process.argv.includes('--manual');
const publish = !process.argv.includes('--no-publish');
const bump = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'patch';

if (existsSync('.env.release')) process.loadEnvFile('.env.release');
const BASE = (process.env.IR_UPDATES_BASE || 'https://intra.mthan.dev').replace(/\/+$/, '');
const DEPLOY = process.env.IR_DEPLOY;
const ADDON_ID = JSON.parse(readFileSync('public/manifest.json', 'utf8')).browser_specific_settings.gecko.id;

const missing = ['WEB_EXT_API_KEY', 'WEB_EXT_API_SECRET', ...(publish ? ['IR_DEPLOY'] : [])].filter((k) => !process.env[k]);
if (!manual && missing.length) {
  console.error(`Missing ${missing.join(', ')} (set them in .env.release), or use \`pnpm package\`.`);
  process.exit(1);
}

// 1. Bump the version (AMO never signs the same version twice).
const original = readFileSync('package.json', 'utf8');
const pkg = JSON.parse(original);
const [maj, min, pat] = pkg.version.split('.').map(Number);
const version = /^\d+\.\d+\.\d+$/.test(bump)
  ? bump
  : { major: `${maj + 1}.0.0`, minor: `${maj}.${min + 1}.0`, patch: `${maj}.${min}.${pat + 1}` }[bump];
if (!version) throw new Error(`Unknown bump "${bump}"`);
pkg.version = version;
writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n');
console.log(`${manual ? 'Packaging' : 'Releasing'} ${version}`);

// Until AMO has signed it, a failure puts the old version back so a retry reuses this number.
let signed = false;
const run = (cmd, args, cwd) => {
  try {
    execFileSync(cmd, args, { stdio: 'inherit', env: process.env, cwd });
  } catch {
    if (!signed) writeFileSync('package.json', original);
    console.error(`\nFailed${signed ? ` after signing; package.json stays at ${version}` : `; package.json is back at ${JSON.parse(original).version}`}.`);
    process.exit(1);
  }
};

// 2. Build the extension zip and the source zip.
run('pnpm', ['build']);
mkdirSync('release', { recursive: true });
const ext = `release/intra-reimagined-${version}.zip`;
const src = `release/intra-reimagined-${version}-source.zip`;
rmSync(ext, { force: true });
rmSync(src, { force: true });
run('zip', ['-qr', resolve(ext), '.'], 'dist'); // manifest.json must sit at the zip's root
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
  .split('\n')
  .filter((f) => f && existsSync(f));
run('zip', ['-q', src, ...files]);

// Zip for a public ("listed") version on addons.mozilla.org, uploaded there by hand: the same build
// without our update URL, which Mozilla doesn't allow in those. AMO takes each version number once,
// so one that was already signed for our server can't be uploaded.
const amoZip = `release/intra-reimagined-${version}-firefox-store.zip`;
const amoDir = '.release-firefox-store';
rmSync(amoZip, { force: true });
rmSync(amoDir, { recursive: true, force: true });
cpSync('dist', amoDir, { recursive: true });
const fm = JSON.parse(readFileSync(`${amoDir}/manifest.json`, 'utf8'));
delete fm.browser_specific_settings.gecko.update_url;
writeFileSync(`${amoDir}/manifest.json`, JSON.stringify(fm, null, 2) + '\n');
run('pnpm', ['exec', 'web-ext', 'lint', '-s', amoDir, '--warnings-as-errors']);
run('zip', ['-qr', resolve(amoZip), '.'], amoDir);
rmSync(amoDir, { recursive: true, force: true });

// Chrome zip: the same build, minus what only Firefox understands (its settings and update URL),
// and with the background script as a service worker (Chrome's MV3 has no event pages; AMO
// warns about service_worker, so only this zip gets it).
const chromeName = `intra-reimagined-${version}-chrome.zip`;
const chrome = `release/${chromeName}`;
const chromeDir = '.release-chrome';
rmSync(chrome, { force: true });
rmSync(chromeDir, { recursive: true, force: true });
cpSync('dist', chromeDir, { recursive: true });
const cm = JSON.parse(readFileSync(`${chromeDir}/manifest.json`, 'utf8'));
delete cm.browser_specific_settings;
cm.background = { service_worker: cm.background.scripts[0] };
writeFileSync(`${chromeDir}/manifest.json`, JSON.stringify(cm, null, 2) + '\n');
run('zip', ['-qr', resolve(chrome), '.'], chromeDir);
rmSync(chromeDir, { recursive: true, force: true });

if (manual) {
  console.log(`\nReady:\n  extension: ${resolve(ext)}\n  firefox store: ${resolve(amoZip)}\n  chrome:    ${resolve(chrome)}\n  source:    ${resolve(src)}`);
  process.exit(0);
}

// 3. Sign as "unlisted" and download the signed .xpi (waits for Mozilla's automated review). web-ext
// only uploads: its own wait gives up on the first error from AMO, so we wait ourselves. A version AMO
// already has (an earlier run that failed while waiting) isn't uploaded again, only picked up.
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const fail = (message) => {
  writeFileSync('package.json', original);
  console.error(`\n${message}\nFailed; package.json is back at ${JSON.parse(original).version}.`);
  process.exit(1);
};
const amoAuth = () => {
  const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iss: process.env.WEB_EXT_API_KEY, jti: randomUUID(), iat: now, exp: now + 60 })}`;
  return `JWT ${body}.${createHmac('sha256', process.env.WEB_EXT_API_SECRET).update(body).digest('base64url')}`;
};
/** GET from AMO, trying again for up to 10 minutes while it's unreachable, busy (429) or failing (5xx). */
async function amo(url) {
  for (const until = Date.now() + 10 * 60_000; ; await sleep(10_000)) {
    let problem;
    try {
      const res = await fetch(url, { headers: { Authorization: amoAuth() }, signal: AbortSignal.timeout(60_000) });
      if (res.status !== 429 && res.status < 500) return { status: res.status, body: Buffer.from(await res.arrayBuffer()) };
      problem = res.status;
    } catch (e) {
      problem = e.message;
    }
    if (Date.now() > until) fail(`AMO keeps failing (${problem}). Run the same version again later.`);
    console.log(`AMO: ${problem}, trying again…`);
  }
}
/** This version on AMO, or undefined if it was never uploaded. */
async function amoVersion() {
  const { status, body } = await amo(`https://addons.mozilla.org/api/v5/addons/addon/${encodeURIComponent(ADDON_ID)}/versions/v${version}/`);
  if (status === 404) return undefined;
  if (status !== 200) fail(`AMO answered ${status}: ${body.toString('utf8').slice(0, 300)}`);
  return JSON.parse(body.toString('utf8'));
}

const tmp = '.release-signed';
rmSync(tmp, { recursive: true, force: true });
let onAmo = await amoVersion();
if (onAmo) console.log(`AMO already has ${version}: not uploading it again.`);
else {
  run('pnpm', [
    'exec', 'web-ext', 'sign',
    '-s', 'dist',
    '-a', tmp,
    '--channel', 'unlisted',
    '--upload-source-code', src,
    '--approval-timeout', '0', // only upload
  ]);
}
console.log('Waiting for AMO to sign it…');
for (const until = Date.now() + 3 * 3_600_000; onAmo?.file?.status !== 'public'; onAmo = await amoVersion()) {
  if (onAmo?.file?.status === 'disabled') fail(`AMO rejected or disabled ${version}: see https://addons.mozilla.org/developers/addons`);
  if (Date.now() > until) fail('Not signed after 3 hours. Run the same version again later.');
  await sleep(10_000);
}
const file = await amo(onAmo.file.url);
if (file.status !== 200) fail(`Could not download the signed .xpi (${file.status}).`);
if (onAmo.file.hash !== `sha256:${createHash('sha256').update(file.body).digest('hex')}`) fail("The signed .xpi doesn't match AMO's hash.");
const xpiName = `intra-reimagined-${version}.xpi`;
const xpi = `release/${xpiName}`;
writeFileSync(xpi, file.body);
// It must be this build: an earlier upload of the same version may hold older code. AMO adds its
// signature (META-INF) and writes the manifest out again, so that one is compared by content.
rmSync(tmp, { recursive: true, force: true });
run('unzip', ['-q', xpi, '-d', tmp]);
const manifest = (dir) => JSON.parse(readFileSync(`${dir}/manifest.json`, 'utf8'));
try {
  // The two dotfiles are web-ext's own notes, left in dist by an upload.
  const skip = ['META-INF', 'manifest.json', '.web-extension-id', '.amo-upload-uuid'].flatMap((f) => ['-x', f]);
  execFileSync('diff', ['-rq', ...skip, 'dist', tmp], { stdio: 'inherit' });
  if (!isDeepStrictEqual(manifest('dist'), manifest(tmp))) throw new Error('manifest');
} catch {
  fail(`AMO already has a ${version} with different code. Release a higher version.`);
}
rmSync(tmp, { recursive: true, force: true });
signed = true;

// 4. updates.json: start from what the server publishes (so no version is ever dropped), add this one.
let updates = { addons: { [ADDON_ID]: { updates: [] } } };
try {
  const res = await fetch(`${BASE}/updates.json`, { cache: 'no-store' });
  if (res.ok) updates = await res.json();
} catch {
  /* first release, or server unreachable: start fresh */
}
const entry = (updates.addons[ADDON_ID] ??= { updates: [] });
entry.updates = entry.updates.filter((u) => u.version !== version);
entry.updates.push({
  version,
  update_link: `${BASE}/xpi/${xpiName}`,
  update_hash: `sha256:${createHash('sha256').update(readFileSync(xpi)).digest('hex')}`,
});
writeFileSync('release/updates.json', JSON.stringify(updates, null, 2) + '\n');

if (!publish) {
  console.log(`\nSigned ${version}, not published:\n  ${resolve(xpi)}\n  ${resolve(chrome)}\n  ${resolve('release/updates.json')}`);
  process.exit(0);
}

// 5. Publish: the .xpi first, then the updates.json that points at it.
const [host, dir] = DEPLOY.split(':');
run('ssh', [host, `mkdir -p '${dir}'`]);
run('scp', ['-q', xpi, `${DEPLOY}/${xpiName}`]);
run('scp', ['-q', chrome, `${DEPLOY}/${chromeName}`]);
run('scp', ['-q', 'release/updates.json', `${DEPLOY}/updates.json`]);

console.log(`\nPublished ${version}.`);
console.log(`  install / share:  ${BASE}/install`);
console.log(`  this version:     ${BASE}/xpi/${xpiName}`);
console.log(`  chrome zip:       ${BASE}/chrome/${chromeName}`);
console.log('Installed copies pick it up within the hour.');
