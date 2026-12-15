// Updates the README's Contributors section: everyone GitHub lists as a contributor (bots left out),
// most commits first, with round copies of their GitHub photos in docs/contributors/.
//
//   node scripts/contributors.mjs
//
// Run it when someone new has contributed, or changed their photo. The photos are cut here because
// GitHub removes any styling from a README. Needs Chromium (set CHROMIUM if it's somewhere else) and
// cwebp (brew install webp).
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const README = join(ROOT, 'README.md');
const OUT = join(ROOT, 'docs/contributors');
const CHROMIUM = process.env.CHROMIUM || '/Applications/Chromium.app/Contents/MacOS/Chromium';
const REPO = '0xmthan/intra_reimagined';
const SIZE = 64; // in the README; the files are twice that, for sharp screens
const PX = SIZE * 2;

const get = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r;
};

const readme = readFileSync(README, 'utf8');
const section = /(## Contributors\n\n)<p>[\s\S]*?<\/p>/;
if (!section.test(readme)) throw new Error('No "## Contributors" section with a <p> in README.md.');

const people = (await (await get(`https://api.github.com/repos/${REPO}/contributors?per_page=100`)).json()).filter((p) => p.type === 'User');
if (!people.length) throw new Error('GitHub lists no contributors.');

const tmp = mkdtempSync(join(tmpdir(), 'ir-contributors-'));
try {
  const photos = [];
  for (const { login, avatar_url } of people) {
    const url = new URL(avatar_url);
    url.searchParams.set('s', String(PX));
    const r = await get(url);
    const data = Buffer.from(await r.arrayBuffer()).toString('base64');
    const html = join(tmp, `${login}.html`);
    const png = join(tmp, `${login}.png`);
    const webp = join(tmp, `${login}.webp`);
    writeFileSync(
      html,
      `<!doctype html><style>html, body { margin: 0; background: transparent; } img { display: block; width: ${PX}px; height: ${PX}px; border-radius: 50%; object-fit: cover; }</style>
      <img src="data:${r.headers.get('content-type')};base64,${data}">`,
    );
    execFileSync(
      CHROMIUM,
      ['--headless', '--disable-gpu', '--hide-scrollbars', '--default-background-color=00000000', `--user-data-dir=${join(tmp, 'chromium')}`,
        `--window-size=${PX},${PX}`, `--screenshot=${png}`, pathToFileURL(html).href],
      { stdio: 'ignore', timeout: 60_000 },
    );
    execFileSync('cwebp', ['-quiet', '-q', '86', png, '-o', webp]);
    photos.push([login, readFileSync(webp)]);
    console.log(`  ${login}`);
  }

  // Everything worked: replace the photos and the list.
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  for (const [login, photo] of photos) writeFileSync(join(OUT, `${login}.webp`), photo);
  const list = photos.map(
    ([login]) => `  <a href="https://github.com/${login}"><img src="docs/contributors/${login}.webp" width="${SIZE}" height="${SIZE}" alt="${login}" title="${login}" /></a>\n`,
  );
  writeFileSync(README, readme.replace(section, (_, heading) => `${heading}<p>\n${list.join('')}</p>`));
  console.log(`${photos.length} contributors in README.md.`);
} finally {
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
