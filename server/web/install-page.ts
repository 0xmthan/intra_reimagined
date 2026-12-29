// The install page (/install, releases.ts), until the extension is in the browsers' stores: how to
// install and update it, for Firefox or for Chromium browsers.
import { LOGO } from './logo.ts';

/** The install page around `content`: same look for every browser. */
function page(content: string) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Install Intra Reimagined</title>
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(LOGO)}">
<style>
  :root { --bg: #f4f5f7; --card: #fff; --text: #1d2129; --muted: #5b6270; --line: rgba(0,0,0,.08); --code: rgba(0,0,0,.05); color-scheme: light dark; }
  @media (prefers-color-scheme: dark) { :root { --bg: #0b0d11; --card: #14171d; --text: #e2e4ea; --muted: #a1a7b5; --line: rgba(255,255,255,.09); --code: rgba(255,255,255,.07); } }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 16px; background: var(--bg); color: var(--text); font: 16px/1.55 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { width: min(560px, 100%); background: var(--card); border: 1px solid var(--line); border-radius: 18px; padding: 32px 28px; }
  .logo { width: 56px; height: 56px; display: block; margin-bottom: 18px; }
  h1 { margin: 0 0 4px; font-size: 24px; line-height: 1.25; }
  .sub { margin: 0 0 24px; color: var(--muted); }
  .btn { display: inline-flex; align-items: center; justify-content: center; width: 100%; padding: 13px 18px; border-radius: 11px; background: #00babc; color: #fff; font-weight: 600; text-decoration: none; }
  .btn:hover { filter: brightness(1.08); }
  ol { margin: 26px 0 0; padding-left: 22px; }
  h2 { margin: 30px 0 4px; padding-top: 22px; border-top: 1px solid var(--line); font-size: 19px; line-height: 1.3; scroll-margin-top: 16px; }
  h2 + .sub { margin-bottom: 0; }
  h2 + .sub + ol { margin-top: 16px; }
  li { margin: 0 0 14px; padding-left: 4px; }
  li::marker { color: #00babc; font-weight: 700; }
  code { padding: 2px 6px; border-radius: 6px; background: var(--code); font: 14px ui-monospace, SFMono-Regular, Menlo, monospace; user-select: all; overflow-wrap: anywhere; }
  .note { margin: 22px 0 0; padding-top: 18px; border-top: 1px solid var(--line); color: var(--muted); font-size: 14px; }
  li a { color: #00babc; }
  .note a { color: inherit; }
</style>
</head>
<body>
<main>
  ${LOGO.replace('<svg ', '<svg class="logo" ')}
${content}
</main>
</body>
</html>`;
}

/** Chromium browsers: download the zip, load it unpacked; update by hand. */
export function chromePage(version: string | undefined) {
  return page(`
  <h1>Install Intra Reimagined</h1>
  ${version
    ? `<p class="sub">For Chrome, Brave, Edge, Arc, Vivaldi and other Chromium browsers · version ${version}</p>
  <a class="btn" href="/chrome/latest.zip" download>Download for Chrome</a>
  <ol>
    <li>Unzip the download into a folder you'll keep (the browser loads it from there, so don't delete it).</li>
    <li>Open <code>chrome://extensions</code> in a new tab and turn on <b>Developer mode</b> (top right).</li>
    <li>Click <b>Load unpacked</b> and choose the unzipped folder. Then open <a href="https://profile.intra.42.fr">intra</a> and log in with 42.</li>
  </ol>
  <h2 id="update">Updating</h2>
  <p class="sub">Chrome doesn't update it by itself: the extension shows an "Update available" card when a new version is out. Then:</p>
  <ol>
    <li>Download the new version with the button above and unzip it.</li>
    <li>Put the new files in your <b>old folder</b>, in place of what's there (delete the old files first, then move the new ones in). Same folder, same place: that keeps you logged in with your settings. A new folder would be a separate copy that starts from scratch.</li>
    <li>In <code>chrome://extensions</code>, click the reload arrow <b>↻</b> on Intra Reimagined, then reload your intra tabs.</li>
  </ol>
  <p class="note">Using Firefox? Open this page in Firefox to install it with automatic updates. Phones: only Firefox for Android supports it.</p>`
    : `<p class="sub">There's no Chrome build yet. On Firefox, open this page in Firefox to install it.</p>`}`);
}

/** Firefox (and forks): install the signed .xpi; it updates itself. */
export function firefoxPage(version: string | undefined) {
  return page(`
  <h1>Install Intra Reimagined</h1>
  ${version
    ? `<p class="sub">For Firefox, Zen, Floorp, LibreWolf and Firefox for Android · version ${version}</p>
  <a class="btn" href="/firefox/latest.xpi">Install for Firefox</a>
  <ol>
    <li>Click the button: Firefox asks whether to allow this site to install an add-on. Click <b>Continue to installation</b>, then <b>Add</b>.</li>
    <li>Open <a href="https://profile.intra.42.fr">intra</a> and log in with 42.</li>
  </ol>
  <h2 id="update">Updating</h2>
  <p class="sub">Firefox updates it by itself, but only checks about once a day. When a new version is out, the extension also shows an "Update available" card. To get it right away:</p>
  <ol>
    <li>Click <b>Update</b> on that card (or the button above): Firefox asks to install the new version over the old one. You stay logged in with your settings.</li>
    <li>Or open <code>about:addons</code>, click the gear ⚙ and choose <b>Check for Updates</b>. While you're there, make sure <b>Update Add-ons Automatically</b> is ticked.</li>
  </ol>
  <p class="note">Using Chrome, Brave, Edge or Arc? Open this page there for the Chrome version.</p>`
    : `<p class="sub">No Firefox version is published yet.</p>`}`);
}
