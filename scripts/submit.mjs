// Submits a version built by `pnpm package` (release/) to a browser's store:
//
//   node scripts/submit.mjs firefox|chrome [x.y.z]   submit it for review; once approved, the store publishes it
//   node scripts/submit.mjs firefox|chrome --check   only check the credentials and say where the version stands
//
// Without a version: the one in package.json.
//
// Running it again is safe: a version the store already has isn't sent twice.
//
// Credentials, from the environment or .env.release (see .env.release.example):
//   firefox  WEB_EXT_API_KEY, WEB_EXT_API_SECRET
//   chrome   CWS_SERVICE_ACCOUNT (the service account's JSON key), CWS_PUBLISHER_ID
import { execFileSync } from 'node:child_process';
import { createHmac, createSign, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const store = process.argv[2];
const check = process.argv.includes('--check');
if (existsSync('.env.release')) process.loadEnvFile('.env.release');
const version = process.argv.slice(3).find((a) => /^\d+\.\d+\.\d+$/.test(a)) ?? JSON.parse(readFileSync('package.json', 'utf8')).version;
const file = (kind) => `release/intra-reimagined-${version}-${kind}.zip`;

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
function fail(message) {
  console.error(`\n${store}: ${message}`);
  process.exit(1);
}
function need(names, files) {
  const missing = names.filter((n) => !process.env[n]);
  if (missing.length) fail(`missing ${missing.join(' and ')} (.env.release, or the repository's secrets).`);
  const gone = check ? [] : files.filter((f) => !existsSync(f));
  if (gone.length) fail(`${gone.join(' and ')} not found: run \`pnpm package ${version}\` first.`);
}
/** fetch, trying again for a few minutes while the store is unreachable, busy (429) or failing (5xx). Only for requests that are safe to repeat. */
async function request(url, init) {
  for (let attempt = 0; ; attempt++) {
    let problem;
    try {
      const res = await fetch(url, { ...init(), signal: AbortSignal.timeout(120_000) });
      if (res.status !== 429 && res.status < 500) return { status: res.status, text: await res.text() };
      problem = res.status;
    } catch (e) {
      problem = e.message;
    }
    if (attempt === 9) fail(`the store keeps failing (${problem}). Run this again later.`);
    console.log(`${store}: ${problem}, trying again…`);
    await sleep(20_000);
  }
}

// ---------- Firefox (addons.mozilla.org) ----------

/** What changed in this version, from CHANGELOG.md, without the part for developers. */
function releaseNotes() {
  const section = readFileSync('CHANGELOG.md', 'utf8').split(/^## /m).find((s) => s.startsWith(`${version} `));
  return section
    ?.replace(/^.*\n/, '')
    .replace(/^\[All commits\]\(.*\)$/m, '')
    .split(/^(?=### )/m)
    .filter((part) => !/^### Code\s/.test(part))
    .join('')
    .trim();
}

const FOR_REVIEWERS = `This extension only works on intra.42.fr, the private intranet of the 42 school. Accounts are personal, so we can't share a test login. We're happy to provide a video or answer questions.

Build (Node 26, pnpm 12):
pnpm install --frozen-lockfile
pnpm build
The result is in dist/. The only difference from the upload is that "update_url" is removed from manifest.json, because AMO updates this version.`;

async function firefox() {
  need(['WEB_EXT_API_KEY', 'WEB_EXT_API_SECRET'], [file('firefox-store'), file('source')]);
  const id = JSON.parse(readFileSync('public/manifest.json', 'utf8')).browser_specific_settings.gecko.id;
  const auth = () => {
    const now = Math.floor(Date.now() / 1000);
    const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iss: process.env.WEB_EXT_API_KEY, jti: randomUUID(), iat: now, exp: now + 60 })}`;
    return { headers: { Authorization: `JWT ${body}.${createHmac('sha256', process.env.WEB_EXT_API_SECRET).update(body).digest('base64url')}` } };
  };
  const { status, text } = await request(`https://addons.mozilla.org/api/v5/addons/addon/${encodeURIComponent(id)}/versions/v${version}/`, auth);
  if (status === 200) {
    const v = JSON.parse(text);
    if (v.channel !== 'listed') fail(`${version} was already used for an unlisted version. Release a higher one.`);
    return console.log(`firefox: Mozilla already has ${version} (${v.file.status}).`);
  }
  if (status !== 404) fail(`Mozilla answered ${status}: ${text.slice(0, 300)}`);
  if (check) return console.log(`firefox: the credentials work; Mozilla doesn't have ${version} yet.`);

  const tmp = mkdtempSync(join(tmpdir(), 'ir-firefox-'));
  try {
    const notes = releaseNotes();
    const metadata = join(tmp, 'metadata.json');
    writeFileSync(metadata, JSON.stringify({ version: { license: 'MIT', approval_notes: FOR_REVIEWERS, ...(notes && { release_notes: { 'en-US': notes } }) } }));
    execFileSync('unzip', ['-q', file('firefox-store'), '-d', join(tmp, 'extension')]);
    execFileSync(
      'pnpm',
      // prettier-ignore
      ['exec', 'web-ext', 'sign', '-s', join(tmp, 'extension'), '-a', join(tmp, 'signed'), '--channel', 'listed',
        '--upload-source-code', file('source'), '--amo-metadata', metadata,
        '--approval-timeout', '0'], // a review can take days: don't wait for it
      { stdio: 'inherit' },
    );
  } catch {
    fail(`${version} wasn't submitted.`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  console.log(`firefox: ${version} submitted.`);
}

// ---------- Chrome (Chrome Web Store) ----------

const CHROME_ID = 'ncnfdmnampoedfljihbemmkolpcmecdk';
const CWS = 'https://chromewebstore.googleapis.com';

async function chrome() {
  need(['CWS_SERVICE_ACCOUNT', 'CWS_PUBLISHER_ID'], [file('chrome')]);
  let account;
  try {
    account = JSON.parse(process.env.CWS_SERVICE_ACCOUNT);
  } catch {
    fail("CWS_SERVICE_ACCOUNT isn't the service account's JSON key.");
  }
  const now = Math.floor(Date.now() / 1000);
  const claim = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/chromewebstore',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })}`;
  const assertion = `${claim}.${createSign('RSA-SHA256').update(claim).sign(account.private_key, 'base64url')}`;
  const login = await request('https://oauth2.googleapis.com/token', () => ({
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  }));
  if (login.status !== 200) fail(`Google refused the service account (${login.status}): ${login.text.slice(0, 300)}`);
  const headers = { Authorization: `Bearer ${JSON.parse(login.text).access_token}` };

  const item = `v2/publishers/${process.env.CWS_PUBLISHER_ID}/items/${CHROME_ID}`;
  const call = async (what, url, init) => {
    const { status, text } = await request(url, () => ({ headers, ...init }));
    if (status !== 200) fail(`${what} failed (${status}): ${text.slice(0, 500)}`);
    return text ? JSON.parse(text) : {};
  };
  const getStatus = () => call('Reading the status', `${CWS}/${item}:fetchStatus`);
  const versionOf = (revision) => revision?.distributionChannels?.[0]?.crxVersion;

  const before = await getStatus();
  const [live, sent] = [before.publishedItemRevisionStatus, before.submittedItemRevisionStatus];
  console.log(`chrome: published ${versionOf(live) ?? 'nothing'}${sent ? `, submitted ${versionOf(sent)} (${sent.state})` : ''}.`);
  if (versionOf(live) === version || (versionOf(sent) === version && ['PENDING_REVIEW', 'STAGED'].includes(sent.state))) return console.log(`chrome: the store already has ${version}.`);
  if (check) return console.log(`chrome: the credentials work; the store doesn't have ${version} yet.`);

  // An older version still in review can't be changed: this one, which includes it, takes its place.
  if (sent?.state === 'PENDING_REVIEW') await call('Cancelling the older submission', `${CWS}/${item}:cancelSubmission`, { method: 'POST' });

  let { uploadState } = await call('Uploading', `${CWS}/upload/${item}:upload`, { method: 'POST', body: readFileSync(file('chrome')) });
  for (let i = 0; /IN_PROGRESS$/.test(uploadState ?? '') && i < 60; i++) {
    await sleep(5000);
    uploadState = (await getStatus()).lastAsyncUploadState;
  }
  if (!/SUCCEEDED$|^SUCCESS$/.test(uploadState ?? '')) fail(`the upload ended as ${uploadState}.`);
  const { state } = await call('Submitting', `${CWS}/${item}:publish`, { method: 'POST' });
  console.log(`chrome: ${version} submitted (${state}).`);
}

if (store === 'firefox') await firefox();
else if (store === 'chrome') await chrome();
else {
  console.error('Usage: node scripts/submit.mjs firefox|chrome [x.y.z] [--check]');
  process.exit(1);
}
