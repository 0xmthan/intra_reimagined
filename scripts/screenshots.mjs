// Remakes the images in docs/screenshots/ from your own intra home page: readme/ for the README, and
// store/ for the browser stores (1280×800, as the Chrome Web Store asks).
// store/promo-440x280.png isn't made here.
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
// The images are public, so everyone in them is a made-up student (scripts/made-up.mjs). You are too,
// but with your GitHub name and photo, and your own numbers. If a real student is left on the page, it stops.
// Nothing is saved unless every shot worked. ALWAYS look at the images before committing them.
//
//   CHROMIUM     path to Chromium             (default /Applications/Chromium.app/…)
//   BIDI_PORT    Firefox's debugging port     (default 9223)
//   EVENT_SEARCH what to type in the Agenda   (default workshop)
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { makeUp } from './made-up.mjs';

const ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const DIST = join(ROOT, 'dist');
const OUT = join(ROOT, 'docs/screenshots');
const CHROMIUM = process.env.CHROMIUM || '/Applications/Chromium.app/Contents/MacOS/Chromium';
const PORT = process.env.BIDI_PORT || '9223';
const SEARCH = process.env.EVENT_SEARCH || 'workshop';
const HOME = 'https://profile.intra.42.fr/';
const PHOTO = 'https://github.com/0xmthan.png?size=400'; // yours, in the shots

const SCALE = 2; // device pixels per CSS pixel
const W = 1440;
const H = 995; // the window's height too, so the sidebar's bottom icons are in the picture
const STORE = { w: 1280, h: 800, scale: 1 }; // the stores' exact size, so no shot is resized (that blurs the text)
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
      size: (width, height, scale = SCALE) => send('browsingContext.setViewport', { context, viewport: { width, height }, devicePixelRatio: scale }),
      front: () => send('browsingContext.activate', { context }),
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

async function takeShots({ open, size, page, shot, front }) {
  const res = await fetch(PHOTO);
  if (!res.ok) throw new Error(`GitHub answered ${res.status} for your photo.`);
  const photo = `data:${res.headers.get('content-type')};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;

  await size(W, H);
  await open(HOME);
  await until(page, 'your home page (are you logged in to intra and the extension?)', () =>
    !!document.querySelector('#ir-hero')?.shadowRoot?.querySelector('img.avatar') && !!document.querySelector('ir-family-tree'));
  await sleep(8000); // stats, logtime, photos
  await page((mine) => {
    window.irMyPhoto = mine; // for makeUp
    document.documentElement.append(Object.assign(document.createElement('style'), { textContent: '* { scrollbar-width: none !important; }' }));
  }, photo);

  /**
   * Brings the tab to the front and ends every animation: Firefox slows them down in a covered window,
   * so a shot could show a window that's still opening.
   */
  const settle = async () => {
    await front();
    await page(async () => {
      const frame = () => Promise.race([new Promise(requestAnimationFrame), new Promise((r) => setTimeout(r, 300))]);
      const roots = (root) => [root, ...[...root.querySelectorAll('*')].flatMap((e) => (e.shadowRoot ? roots(e.shadowRoot) : []))];
      for (let i = 0; i < 3; i++) {
        await frame();
        for (const root of roots(document)) for (const a of root.getAnimations()) if (a.effect?.getTiming().iterations !== Infinity) try { a.finish(); } catch {}
      }
    });
  };

  /** Takes a shot once everyone on the page is made up. `clip`: what part, measured after that. */
  const take = async (name, clip) => {
    for (let tries = 0; ; tries++) {
      await page(makeUp);
      await sleep(400);
      const left = await page(makeUp, true); // the page can redraw a real one in between
      if (!left.length) break;
      if (tries === 4) throw new Error(`${name}: real students are still on the page (${[...new Set(left)].join(', ')}).`);
    }
    await settle();
    const box = typeof clip === 'function' ? await page(clip) : clip;
    await shot(name, box);
    return box;
  };
  const openMilestones = async () => {
    await front();
    await page(() => scrollTo(0, 0));
    await page(() => document.querySelector('#ir-milestones-button a').click());
    await until(page, 'the Milestones window', () => !!document.querySelector('#ir-milestones')?.shadowRoot?.querySelector('.st'));
    await sleep(4000); // the opening zoom
  };
  const clips = {};

  // README: the home page in every theme. drawHome puts them together.
  for (const [name, theme] of Object.entries(THEMES)) {
    await page(setTheme, theme);
    await sleep(1000);
    await take(name, { x: 0, y: 0, width: W, height: H });
  }

  // README: the family tree, then the Agenda, searching, cut after the first few events.
  await size(W, 900);
  await page(setTheme, THEMES.darkGreen);
  await page(() => document.querySelector('[data-ir-card="patronages"]').scrollIntoView({ block: 'center' }));
  await sleep(1000);
  clips.patronages = await take('patronages', () => {
    const c = document.querySelector('[data-ir-card="patronages"]').getBoundingClientRect();
    return { x: c.x, y: c.y, width: c.width, height: Math.min(c.height, 400) };
  });
  await page((q) => {
    const input = document.querySelector('.ir-agenda-search input');
    if (!input) throw new Error('no event search in the Agenda');
    input.value = q;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, SEARCH);
  await until(page, `${AGENDA_EVENTS} events matching "${SEARCH}"`, (n) => document.querySelectorAll('.ir-agenda-rows .event-item').length >= n, AGENDA_EVENTS);
  await page(() => document.querySelector('[data-ir-card="agenda"]').scrollIntoView({ block: 'start' }));
  await sleep(1000);
  await page((n) => (window.irShown = n), AGENDA_EVENTS);
  clips.agenda = await take('agenda', () => {
    const c = document.querySelector('[data-ir-card="agenda"]').getBoundingClientRect();
    const last = document.querySelectorAll('.ir-agenda-rows .event-item')[window.irShown - 1].getBoundingClientRect();
    return { x: c.x, y: c.y, width: c.width, height: last.bottom - c.y + 2 };
  });

  await openMilestones();
  clips.milestones = await take('milestones', () => {
    const w = document.querySelector('#ir-milestones').shadowRoot.querySelector('.win').getBoundingClientRect();
    return { x: w.x, y: w.y, width: w.width, height: w.height };
  });
  await page(() => document.querySelector('#ir-milestones').shadowRoot.querySelector('.close, [data-act="close"], [aria-label^="Close"]').click());
  await until(page, 'the window to close', () => !document.querySelector('#ir-milestones')?.shadowRoot?.querySelector('.st'));
  await page(() => {
    const input = document.querySelector('.ir-agenda-search input');
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

  const full = { x: 0, y: 0, width: STORE.w, height: STORE.h };
  // Stores: the home page, your friends, the cards further down, and the window.
  await size(STORE.w, STORE.h, STORE.scale);
  await page(() => scrollTo(0, 0));
  await page(setTheme, THEMES.darkTeal);
  await sleep(1500);
  await take('1-home', full);
  await page(() => document.querySelector('.ir-friends-btn').click());
  await until(page, 'your friends', () => !!document.querySelector('ir-friends')?.shadowRoot?.querySelector('a.row .name'));
  await sleep(4000); // their numbers and photos
  await take('5-friends', full);
  await page(() => document.querySelector('ir-friends').shadowRoot.querySelector('[data-act="close"]').click());
  await until(page, 'your friends to close', () => !document.documentElement.classList.contains('ir-friends-open'));
  await page(setTheme, THEMES.lightTeal);
  await page(() => {
    document.querySelector('[data-ir-card="agenda"]').scrollIntoView({ block: 'start' });
    scrollBy(0, -24);
  });
  await sleep(1500);
  await take('4-cards', full);
  await page(setTheme, THEMES.darkTeal);
  await openMilestones();
  await take('2-milestones', full);
  await front();
  await page(() => document.querySelector('#ir-milestones').shadowRoot.querySelector('.views [data-v="graph"]').click());
  await until(page, 'the Holy Graph', () => !!document.querySelector('#ir-milestones').shadowRoot.querySelector('.ir-graph-svg .pr'));
  await sleep(1200);
  // Closer in than it opens, so the projects can be read: Libft (the middle) a bit right of and above
  // the centre, and the first circle's radius 11% of the width.
  await page(() => {
    const svg = document.querySelector('#ir-milestones').shadowRoot.querySelector('.ir-graph-svg');
    const [first] = [...svg.querySelectorAll('.ring')].sort((a, b) => a.r.baseVal.value - b.r.baseVal.value);
    const box = svg.getBoundingClientRect();
    const w = first.r.baseVal.value / 0.1126;
    const h = (w * box.height) / box.width;
    svg.setAttribute('viewBox', `${first.cx.baseVal.value - w * 0.587} ${first.cy.baseVal.value - h * 0.407} ${w} ${h}`);
    svg.classList.remove('far');
  });
  await take('3-holy-graph', full);
  return clips;
}

// ---------- drawing ----------

/** Screenshots an HTML file in Chromium, `width`×`height` px. */
function chromium(html, png, width, height, ...args) {
  execFileSync(
    CHROMIUM,
    ['--headless', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', ...args,
      `--user-data-dir=${join(tmp, 'chromium')}`, `--window-size=${width},${height}`, '--virtual-time-budget=5000', `--screenshot=${png}`, pathToFileURL(html).href],
    { stdio: 'ignore', timeout: 60_000 },
  );
}

/** A store image: exactly `width`×`height`, a PNG with nothing see-through (Chrome refuses others). */
function drawStore(name, width, height, body) {
  const html = join(tmp, `${name}.html`);
  writeFileSync(html, `<!doctype html><meta charset="utf-8"><style>body { margin: 0; width: ${width}px; height: ${height}px; overflow: hidden; }</style>${body}`);
  chromium(html, join(tmp, `${name}-store.png`), width, height, '--force-device-scale-factor=1');
}

/** Draws a page of `width`×`height` px with a see-through background, saved as docs/screenshots/readme/<name>.webp. */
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
  chromium(html, png, width, height, '--default-background-color=00000000');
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
  drawCard('patronages', clips.patronages, 36, 830);
  drawCard('milestones', clips.milestones, 32, 1400);
  const shots = ['1-home', '2-milestones', '3-holy-graph', '4-cards', '5-friends'];
  for (const n of shots) drawStore(n, STORE.w, STORE.h, `<img src="${n}.png" width="${STORE.w}" height="${STORE.h}" style="display:block">`);

  for (const dir of ['readme', 'store']) mkdirSync(join(OUT, dir), { recursive: true });
  for (const n of ['home-dark', 'home-light', 'agenda', 'patronages', 'milestones']) copyFileSync(join(tmp, `${n}.webp`), join(OUT, 'readme', `${n}.webp`));
  for (const n of shots) copyFileSync(join(tmp, `${n}-store.png`), join(OUT, 'store', `${n}.png`));
  console.log('Saved to docs/screenshots/. Look at every image before committing or uploading it.');
} catch (e) {
  console.error(`\n${e.message}\nNothing was changed in docs/screenshots/.`);
  process.exitCode = 1;
} finally {
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
