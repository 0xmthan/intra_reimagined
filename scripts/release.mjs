// Bumps the version and builds what the browsers' stores get, into release/.
//
//   pnpm package [patch|minor|major|<x.y.z>]   only write the zips
//   pnpm release [patch|minor|major|<x.y.z>]   also submit them to both stores (scripts/submit.mjs)
//
// On master, CI does this for every extension change (.github/workflows/ci.yml): the stores review
// the new version, then update everyone who has the extension.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const manual = process.argv.includes('--manual');
const bump = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'patch';

// 1. Bump the version (the stores never take the same version twice).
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

// A failed build puts the old version back.
const run = (cmd, args, cwd) => {
  try {
    execFileSync(cmd, args, { stdio: 'inherit', env: process.env, cwd });
  } catch {
    writeFileSync('package.json', original);
    console.error(`\nFailed; package.json is back at ${JSON.parse(original).version}.`);
    process.exit(1);
  }
};

// 2. Build the source zip, and a zip for each store.
run('pnpm', ['build']);
mkdirSync('release', { recursive: true });
const src = `release/intra-reimagined-${version}-source.zip`;
rmSync(src, { force: true });
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
  .split('\n')
  .filter((f) => f && existsSync(f));
run('zip', ['-q', src, ...files]);

// Firefox zip: the build without our old update URL, which Mozilla doesn't allow in its store.
const amoZip = `release/intra-reimagined-${version}-firefox-store.zip`;
const amoDir = '.release-firefox-store';
rmSync(amoZip, { force: true });
rmSync(amoDir, { recursive: true, force: true });
cpSync('dist', amoDir, { recursive: true });
const fm = JSON.parse(readFileSync(`${amoDir}/manifest.json`, 'utf8'));
delete fm.browser_specific_settings.gecko.update_url;
writeFileSync(`${amoDir}/manifest.json`, JSON.stringify(fm, null, 2) + '\n');
run('pnpm', ['exec', 'web-ext', 'lint', '-s', amoDir, '--warnings-as-errors']);
run('zip', ['-qr', resolve(amoZip), '.'], amoDir); // manifest.json must sit at the zip's root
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

console.log(`\nReady:\n  firefox: ${resolve(amoZip)}\n  source:  ${resolve(src)}\n  chrome:  ${resolve(chrome)}`);

// 3. Submit to both stores. From here the version is used up, so package.json keeps it.
if (!manual) {
  const failed = ['firefox', 'chrome'].filter((store) => {
    try {
      execFileSync('node', ['scripts/submit.mjs', store], { stdio: 'inherit' });
    } catch {
      return true;
    }
  });
  if (failed.length) {
    console.error(`\nNot submitted: ${failed.join(', ')}. Try again with: node scripts/submit.mjs <store>`);
    process.exit(1);
  }
}
