// The legal pages: GET /privacy and GET /terms, from legal/privacy.md and legal/terms.md. Linked from
// the extension's login popup and settings, the install and friends pages, and the stores. They
// describe what the code does: when what we store, show or delete changes, change them with it.
// The newest "Last updated" date is the version people agree to: changing it asks everyone again,
// so leave it alone for typos.
import { readFileSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { LOGO } from './logo.ts';
import { REPO } from './releases.ts';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** **bold** and [links](…); a link to the other file (terms.md) goes to its page (/terms). */
const inline = (s: string) =>
  esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label: string, href: string) => `<a href="${href.replace(/^(\w+)\.md$/, '/$1')}">${label}</a>`);
const cells = (row: string) => row.split('|').slice(1, -1).map((c) => inline(c.trim()));

/** The Markdown these two files use: headings, paragraphs, lists, a two-column table and a quote (the highlighted box). Blocks are separated by empty lines. */
function render(md: string): string {
  return md
    .trim()
    .split(/\n{2,}/)
    .map((block) => {
      const lines = block.split('\n');
      if (block.startsWith('>')) return `<section class="short">${render(lines.map((l) => l.replace(/^> ?/, '')).join('\n'))}</section>`;
      if (block.startsWith('## ')) return `<h2>${inline(block.slice(3))}</h2>`;
      if (block.startsWith('# ')) return `<h1>${inline(block.slice(2))}</h1>`;
      if (block.startsWith('- ')) return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^- /, ''))}</li>`).join('')}</ul>`;
      if (block.startsWith('|')) {
        const [head, , ...rows] = lines;
        return `<div class="table"><table><thead><tr>${cells(head).map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows
          .map((r) => `<tr>${cells(r).map((c) => `<td>${c}</td>`).join('')}</tr>`)
          .join('')}</tbody></table></div>`;
      }
      return `<p>${inline(lines.join(' '))}</p>`;
    })
    .join('\n');
}

// email_off: Cloudflare would hide our address behind a script, which these pages don't allow ("[email protected]").
const page = (title: string, description: string, other: string, file: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="${description}">
<title>${title} · Intra Reimagined</title>
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(LOGO)}">
<style>
  :root { --bg: #f4f5f7; --card: #fff; --text: #1d2129; --muted: #5b6270; --line: rgba(0,0,0,.09); --link: #007a7c; --soft: rgba(0,186,188,.09); color-scheme: light dark; }
  @media (prefers-color-scheme: dark) { :root { --bg: #0b0d11; --card: #14171d; --text: #e2e4ea; --muted: #a1a7b5; --line: rgba(255,255,255,.1); --link: #2fd3d5; --soft: rgba(0,186,188,.1); } }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 32px 16px; background: var(--bg); color: var(--text); font: 16px/1.65 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { width: min(760px, 100%); margin: 0 auto; padding: 40px 44px; background: var(--card); border: 1px solid var(--line); border-radius: 18px; }
  .logo { display: block; width: 52px; height: 52px; margin-bottom: 18px; }
  h1 { margin: 0; font-size: 30px; line-height: 1.2; }
  h1 + p { margin: 6px 0 24px; color: var(--muted); font-size: 14px; }
  h1 + p + p { font-size: 17.5px; }
  h2 { margin: 36px 0 8px; font-size: 20px; line-height: 1.3; }
  p { margin: 0 0 14px; }
  ul { margin: 0 0 14px; padding-left: 22px; }
  li { margin: 0 0 7px; }
  li::marker { color: #00babc; }
  a { color: var(--link); text-underline-offset: 2px; }
  .short { margin: 24px 0 0; padding: 20px 24px 12px; border-radius: 14px; background: var(--soft); }
  .short h2 { margin-top: 0; }
  .table { margin: 0 0 16px; overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 15px; line-height: 1.5; }
  th, td { padding: 11px 16px 11px 0; border-bottom: 1px solid var(--line); text-align: left; vertical-align: top; }
  th { color: var(--muted); font-size: 13.5px; font-weight: 600; }
  td:first-child { width: 54%; }
  footer { margin-top: 40px; padding-top: 18px; border-top: 1px solid var(--line); display: flex; flex-wrap: wrap; gap: 6px 20px; font-size: 14.5px; }
  @media (max-width: 560px) { body { padding: 0; } main { padding: 28px 20px; border: 0; border-radius: 0; } h1 { font-size: 26px; } }
</style>
</head>
<body>
<!--email_off-->
<main>
  ${LOGO.replace('<svg ', '<svg class="logo" aria-hidden="true" ')}
  ${render(readFileSync(new URL(`./legal/${file}`, import.meta.url), 'utf8'))}
  <footer>${other}<a href="/install">Install</a><a href="${REPO}">GitHub</a></footer>
</main>
<!--/email_off-->
</body>
</html>`;

const updated = (file: string) => {
  const date = readFileSync(new URL(`./legal/${file}`, import.meta.url), 'utf8').match(/^Last updated: (.+)$/m)?.[1];
  const at = new Date(`${date} UTC`);
  if (Number.isNaN(at.getTime())) throw new Error(`${file} needs a line like "Last updated: 28 December 2026"`);
  return at.toISOString().slice(0, 10);
};
/** The date (2026-12-28) of whichever of the two changed last. */
export const TERMS_VERSION = [updated('privacy.md'), updated('terms.md')].sort()[1];

const PAGES: Record<string, string> = {
  '/privacy': page('Privacy Policy', 'What data Intra Reimagined uses, where it goes, and how to have it deleted.', '<a href="/terms">Terms of Service</a>', 'privacy.md'),
  '/terms': page('Terms of Service', 'The rules for using Intra Reimagined.', '<a href="/privacy">Privacy Policy</a>', 'terms.md'),
};

/** Handles /privacy and /terms; returns false for any other path. */
export function serveLegal(pathname: string, res: ServerResponse): boolean {
  const path = pathname.replace(/\/$/, '');
  const html = Object.hasOwn(PAGES, path) ? PAGES[path] : undefined;
  if (!html) return false;
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'public, max-age=300',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(html);
  return true;
}
