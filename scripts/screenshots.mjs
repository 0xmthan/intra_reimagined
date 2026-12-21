// Remakes the README's images (docs/screenshots/) from your own intra home page.
//
//   pnpm build
//   open -a Firefox --args --remote-debugging-port 9223     (quit Firefox first; be logged in to intra
//                                                            and to the extension in it)
//   node scripts/screenshots.mjs
//
// It drives that Firefox over WebDriver BiDi: loads dist/ as a temporary add-on (gone when Firefox
// quits), opens your home page in a new tab and takes the shots. Themes are only switched on that
// page, so your saved one stays. Chromium then draws the strips and rounded corners, and cwebp
// (brew install webp) compresses them.
//
// The repo is public, so other students are blurred or hidden, as are your status text and your real
// photo in the family tree (your custom one, if any, is shown). If the script can't tell that they
// are, it stops. Nothing is saved unless every shot worked. ALWAYS look at the images before
// committing them, the Agenda most of all: it shows the first events found, whose names aren't hidden.
//
//   CHROMIUM     path to Chromium             (default /Applications/Chromium.app/…)
//   BIDI_PORT    Firefox's debugging port     (default 9223)
//   EVENT_SEARCH what to type in the Agenda   (default workshop)
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const DIST = join(ROOT, 'dist');
const OUT = join(ROOT, 'docs/screenshots');
const CHROMIUM = process.env.CHROMIUM || '/Applications/Chromium.app/Contents/MacOS/Chromium';
const PORT = process.env.BIDI_PORT || '9223';
const SEARCH = process.env.EVENT_SEARCH || 'workshop';
const HOME = 'https://profile.intra.42.fr/';

const SCALE = 2; // device pixels per CSS pixel
const W = 1440;
const H = 995; // the window's height too, so the sidebar's bottom icons are in the picture
const AGENDA_EVENTS = 3; // how many found events the Agenda shot shows

if (!existsSync(join(DIST, 'manifest.json'))) throw new Error('No dist/: run `pnpm build` first.');
if (!existsSync(CHROMIUM)) throw new Error(`No Chromium at ${CHROMIUM} (set CHROMIUM).`);
execFileSync('cwebp', ['-version'], { stdio: 'ignore' });

const tmp = mkdtempSync(join(tmpdir(), 'ir-shots-'));
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

// ---------- Firefox ----------

/** Runs `fn` in a BiDi session. Firefox allows one at a time and keeps it if we die: always end it. */
async function withFirefox(fn) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/session`);
  await new Promise((ok, no) => {
    ws.onopen = ok;
    ws.onerror = () => no(new Error(`Firefox isn't listening on port ${PORT}: see the top of this file.`));
  });
  const waiting = new Map();
  let lastId = 0;
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    const w = waiting.get(m.id);
    if (!w) return; // an event
    waiting.delete(m.id);
    if (m.type === 'error') w.no(new Error(`${m.error}: ${m.message}`));
    else w.ok(m.result);
  };
  const send = (method, params = {}, ms = 45_000) =>
    new Promise((ok, no) => {
      const id = ++lastId;
      const timer = setTimeout(() => (waiting.delete(id), no(new Error(`${method} timed out`))), ms);
      const end = (f) => (v) => (clearTimeout(timer), f(v));
      waiting.set(id, { ok: end(ok), no: end(no) });
      ws.send(JSON.stringify({ id, method, params }));
    });

  let context;
  let started = false;
  let closing;
  const close = () =>
    (closing ??= (async () => {
      if (context) await send('browsingContext.close', { context }, 5000).catch(() => {});
      if (started) await send('session.end', {}, 5000).catch((e) => console.error(e.message));
      ws.close();
    })());
  const onInterrupt = () => close().then(() => process.exit(130));
  process.on('SIGINT', onInterrupt);
  try {
    await send('session.new', { capabilities: {} });
    started = true;
    await send('webExtension.install', { extensionData: { type: 'path', path: DIST } });
    ({ context } = await send('browsingContext.create', { type: 'tab', background: false }));
    await fn({
      open: (url) => send('browsingContext.navigate', { context, url, wait: 'complete' }),
      size: (width, height) => send('browsingContext.setViewport', { context, viewport: { width, height }, devicePixelRatio: SCALE }),
      /** Runs `f(...args)` in the page; arguments and result go as JSON. */
      page: async (f, ...args) => {
        const expression = `(async () => JSON.stringify(await (${f})(...${JSON.stringify(args)})))()`;
        const r = await send('script.evaluate', { expression, target: { context }, awaitPromise: true });
        if (r.type === 'exception') throw new Error(r.exceptionDetails.text);
        return r.result.value === undefined ? undefined : JSON.parse(r.result.value);
      },
      shot: async (name, clip) => {
        const r = await send('browsingContext.captureScreenshot', { context, origin: 'viewport', clip: { type: 'box', ...clip } });
        writeFileSync(join(tmp, `${name}.png`), Buffer.from(r.data, 'base64'));
        console.log(`  ${name}`);
      },
    });
  } finally {
    process.off('SIGINT', onInterrupt);
    await close();
  }
}

/** Waits until `f(...args)` is true in the page. */
async function until(page, what, f, ...args) {
  for (const end = Date.now() + 30_000; Date.now() < end; await sleep(500)) if (await page(f, ...args)) return;
  throw new Error(`Waited too long for ${what}.`);
}

const THEMES = {
  darkGreen: { light: false, green: true },
  darkTeal: { light: false, green: false },
  lightTeal: { light: true, green: false },
};
/** Switches the theme on the page only (the attributes src/theme/theme.ts sets), without saving it. */
const setTheme = ({ light, green }) => {
  const html = document.documentElement;
  if (light) html.dataset.irMode = 'light';
  else delete html.dataset.irMode;
  if (green) html.dataset.irAccent = 'green';
  else delete html.dataset.irAccent;
  html.classList.toggle('ir-dark', !light);
};

async function takeShots({ open, size, page, shot }) {
  await size(W, H);
  await open(HOME);
  await until(page, 'your home page (are you logged in to intra and the extension?)', () =>
    !!document.querySelector('#ir-hero')?.shadowRoot?.querySelector('img.avatar') && !!document.querySelector('ir-family-tree'));
  await sleep(12_000); // stats, logtime, photos

  await page(() => {
    const css = (root, text) => root.append(Object.assign(document.createElement('style'), { textContent: text }));
    css(document.documentElement, '* { scrollbar-width: none !important; } .ir-shot-hide { filter: blur(9px) !important; }');
    css(document.querySelector('#ir-hero').shadowRoot, '.status-text { display: none !important; }');
    // These name other students: blurred in case they reach into the home shot.
    for (const c of document.querySelectorAll('[data-ir-card="evals"], [data-ir-card="patronages"]')) c.classList.add('ir-shot-hide');
  });

  for (const [name, theme] of Object.entries(THEMES)) {
    await page(setTheme, theme);
    await sleep(1300);
    await shot(name, { x: 0, y: 0, width: W, height: H });
  }
  await page(setTheme, THEMES.darkGreen);
  await size(W, 900);

  // The Agenda, searching, cut after the first few events.
  await page((q) => {
    const input = document.querySelector('.ir-agenda-search input');
    if (!input) throw new Error('no event search in the Agenda');
    input.value = q;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, SEARCH);
  await until(page, `${AGENDA_EVENTS} events matching "${SEARCH}"`, (n) => document.querySelectorAll('.ir-agenda-rows .event-item').length >= n, AGENDA_EVENTS);
  await sleep(500);
  const agenda = await page(async (n) => {
    const card = document.querySelector('[data-ir-card="agenda"]');
    card.scrollIntoView({ block: 'start' });
    await new Promise((r) => setTimeout(r, 600));
    const c = card.getBoundingClientRect();
    const last = document.querySelectorAll('.ir-agenda-rows .event-item')[n - 1].getBoundingClientRect();
    return { x: c.x, y: c.y, width: c.width, height: last.bottom - c.y + 2 };
  }, AGENDA_EVENTS);
  await shot('agenda', agenda);

  // Your family tree: everyone but you hidden, and your photo as the header shows it.
  const tree = await page(async () => {
    const card = document.querySelector('[data-ir-card="patronages"]');
    const root = card.querySelector('ir-family-tree').shadowRoot;
    root.append(Object.assign(document.createElement('style'), {
      textContent: `a.node:not(.center) .avatar { filter: blur(6px) !important; }
        a.node:not(.center) .login { color: transparent !important; background: rgba(160, 170, 180, .28); border-radius: 5px; transform: scaleY(.62); }`,
    }));
    const me = root.querySelector('a.node.center .avatar');
    const photo = document.querySelector('#ir-hero').shadowRoot.querySelector('img.avatar').src;
    if (!me) throw new Error("you aren't in the middle of the family tree");
    me.style.backgroundImage = `url("${photo}")`;
    me.style.backgroundSize = 'cover';
    const img = me.querySelector('img');
    if (img) img.src = photo;
    const others = [...root.querySelectorAll('a.node:not(.center)')];
    const hidden = (n) =>
      getComputedStyle(n.querySelector('.avatar')).filter.includes('blur') && getComputedStyle(n.querySelector('.login')).color.replace(/ /g, '') === 'rgba(0,0,0,0)';
    if (!others.length || !others.every(hidden)) throw new Error("can't tell that the others in the tree are hidden");
    card.classList.remove('ir-shot-hide');
    card.scrollIntoView({ block: 'center' });
    await new Promise((r) => setTimeout(r, 1200));
    const c = card.getBoundingClientRect();
    return { x: c.x, y: c.y, width: c.width, height: Math.min(c.height, 400) };
  });
  await shot('patronages', tree);

  // The Milestones window: photos blurred, logins hidden, again whenever it redraws (the style stays).
  await page(() => document.querySelector('#ir-milestones-button a').click());
  await until(page, 'the Milestones window', () => {
    const root = document.querySelector('#ir-milestones')?.shadowRoot;
    if (root && !root.querySelector('#ir-shot')) {
      root.append(Object.assign(document.createElement('style'), { id: 'ir-shot', textContent: '.st image { filter: blur(5px) !important; } .st text { visibility: hidden !important; }' }));
    }
    return (root?.querySelectorAll('.st').length ?? 0) > 0;
  });
  await sleep(10_000); // photos, and the opening zoom
  const milestones = await page(() => {
    const root = document.querySelector('#ir-milestones').shadowRoot;
    const blurred = [...root.querySelectorAll('.st image')].every((i) => getComputedStyle(i).filter.includes('blur'));
    const noLogins = [...root.querySelectorAll('.st text')].every((t) => getComputedStyle(t).visibility === 'hidden');
    if (!blurred || !noLogins) throw new Error("can't tell that the students in Milestones are hidden");
    const w = root.querySelector('.win').getBoundingClientRect();
    return { x: w.x, y: w.y, width: w.width, height: w.height };
  });
  await shot('milestones', milestones);
  return { agenda, tree, milestones };
}

// ---------- drawing ----------

/** Draws a page of `width`×`height` px with a see-through background, saved as docs/screenshots/<name>.webp. */
function draw(name, width, height, radius, body, outWidth) {
  const html = join(tmp, `${name}.html`);
  const png = join(tmp, `${name}-drawn.png`);
  writeFileSync(
    html,
    `<!doctype html><style>
      html, body { margin: 0; background: transparent; }
      div { position: relative; width: ${width}px; height: ${height}px; border-radius: ${radius}px; overflow: hidden; }
      i, svg, b { position: absolute; inset: 0; }
      i { background-repeat: no-repeat; background-size: ${width}px auto; }
      b { border-radius: ${radius}px; box-shadow: inset 0 0 0 2px rgba(128, 128, 128, .28); }
      line { stroke: #fff; stroke-opacity: .9; stroke-width: 6; filter: drop-shadow(0 0 5px rgba(0, 0, 0, .55)); }
    </style><div>${body}<b></b></div>`,
  );
  execFileSync(
    CHROMIUM,
    ['--headless', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', '--default-background-color=00000000',
      `--user-data-dir=${join(tmp, 'chromium')}`, `--window-size=${width},${height}`, '--virtual-time-budget=5000', `--screenshot=${png}`, pathToFileURL(html).href],
    { stdio: 'ignore', timeout: 60_000 },
  );
  execFileSync('cwebp', ['-quiet', '-q', '86', '-resize', String(outWidth), '0', png, '-o', join(tmp, `${name}.webp`)]);
}

/** The home page in the first theme, with the others as slanted strips on the right. */
function drawHome(name, [main, ...strips]) {
  const [w, h] = [W * SCALE, H * SCALE];
  const slant = 300;
  const tops = [2080, 2500]; // where each strip starts, at the top
  const bg = (theme, clip = '') => `<i style="background-image:url(${theme}.png);${clip}"></i>`;
  const layers = strips.map((t, i) => bg(t, `clip-path:polygon(${tops[i]}px 0,${w}px 0,${w}px ${h}px,${tops[i] - slant}px ${h}px)`));
  const lines = strips.map((_, i) => `<line x1="${tops[i]}" y1="0" x2="${tops[i] - slant}" y2="${h}"/>`);
  draw(name, w, h, 36, `${bg(main)}${layers.join('')}<svg width="${w}" height="${h}">${lines.join('')}</svg>`, 2000);
}

function drawCard(name, clip, radius, outWidth) {
  draw(name, Math.round(clip.width * SCALE), Math.round(clip.height * SCALE), radius, `<i style="background-image:url(${name}.png)"></i>`, outWidth);
}

// ---------- all of it ----------

try {
  console.log('Taking the shots (about a minute; leave the Firefox tab alone)…');
  let clips;
  await withFirefox(async (firefox) => (clips = await takeShots(firefox)));

  console.log('Drawing…');
  drawHome('home-dark', ['darkGreen', 'darkTeal', 'lightTeal']);
  drawHome('home-light', ['lightTeal', 'darkTeal', 'darkGreen']);
  drawCard('agenda', clips.agenda, 36, 840);
  drawCard('patronages', clips.tree, 36, 830);
  drawCard('milestones', clips.milestones, 32, 1400);

  mkdirSync(OUT, { recursive: true });
  for (const n of ['home-dark', 'home-light', 'agenda', 'patronages', 'milestones']) copyFileSync(join(tmp, `${n}.webp`), join(OUT, `${n}.webp`));
  console.log('Saved to docs/screenshots/. Look at every image before committing: no other student should be recognizable.');
} catch (e) {
  console.error(`\n${e.message}\nNothing was changed in docs/screenshots/.`);
  process.exitCode = 1;
} finally {
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
