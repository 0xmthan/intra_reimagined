// Local-only fixture. Never served or copied by the production image.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { build } from 'vite';
import config from '../vite.config.ts';
import { Db } from '../server/db/db.ts';
import { Auth } from '../server/http/auth.ts';
import { chat } from '../server/chat/index.ts';

const origin = 'http://127.0.0.1:4387';
const allowOrigin = (value) => value === origin || (!!value && /^https:\/\/(?:[a-z0-9-]+\.)+intra\.42\.fr$/i.test(value));
const users = ['mtaheri', 'ahmbasar', 'student42', 'visitor'];
const auth = new Auth('preview', 'preview', crypto.randomUUID(), origin);
const db = new Db('postgres://postgres:preview@preview-db/preview');
await db.chat.init();
const settings = config({ mode: 'test' });
await build({
  configFile: false,
  publicDir: false,
  plugins: settings.plugins.filter((p) => p && 'name' in p && (p.name === 'extension-safe-engine-globals' || p.name === 'ir-emoji')),
  define: { 'import.meta.env.VITE_IR_API': JSON.stringify(origin) },
  build: {
    lib: { entry: 'src/chat/index.ts', name: 'Chat', formats: ['iife'], fileName: () => 'chat.js' },
    outDir: 'preview-dist',
  },
});
const script = readFileSync('preview-dist/chat.js');
const css = readFileSync('src/theme/tokens.css');
const server = createServer((req, res) => {
  if (req.headers.host !== '127.0.0.1:4387') {
    res.writeHead(403);
    res.end();
    return;
  }
  const url = new URL(req.url, origin);
  if (req.headers['access-control-request-private-network'] === 'true') {
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
  }
  // The preview can also be picked as a server in the extension's Settings (Backend server): it answers
  // what the extension asks of every server, with simulated logins, and nothing else.
  const callerOrigin = req.headers.origin;
  if (callerOrigin && allowOrigin(callerOrigin)) {
    res.setHeader('Access-Control-Allow-Origin', callerOrigin);
    res.setHeader('Vary', 'Origin');
  }
  if (req.method === 'OPTIONS' && !url.pathname.startsWith('/v1/chat/')) {
    res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE', 'Access-Control-Allow-Headers': 'Authorization, Content-Type' });
    res.end();
    return;
  }
  const json = (status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  if (url.pathname === '/health') return json(200, { ok: true });
  if (url.pathname === '/versions.json') return json(200, {});
  if (url.pathname === '/v1/me/terms') return json(200, { version: '2026-01-01', agreed: true });
  if (url.pathname === '/auth/start') {
    let back;
    try {
      back = new URL(url.searchParams.get('return') ?? '');
    } catch {}
    const state = url.searchParams.get('state') ?? '';
    if (!back || !allowOrigin(back.origin) || !/^[A-Za-z0-9_-]{16,64}$/.test(state)) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      res.end('Bad login link.');
      return;
    }
    const asked = url.searchParams.get('login') ?? '';
    const as = users.includes(asked) ? asked : 'ahmbasar';
    back.hash = new URLSearchParams({ 'ir-auth': auth.issue(as), 'ir-state': state }).toString();
    res.writeHead(302, { Location: back.toString() });
    res.end();
    return;
  }
  if (url.pathname.startsWith('/v1/') && !url.pathname.startsWith('/v1/chat/')) return json(404, { error: 'not found' });
  if (url.pathname === '/preview-token') {
    const reqOrigin = req.headers.origin;
    if (reqOrigin && !allowOrigin(reqOrigin)) {
      res.writeHead(403);
      res.end();
      return;
    }
    if (reqOrigin) res.setHeader('Access-Control-Allow-Origin', reqOrigin);
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'GET',
        'Access-Control-Allow-Headers': 'Content-Type',
      });
      res.end();
      return;
    }
    if (req.method === 'GET') {
      const requested = url.searchParams.get('login') ?? '';
      const login = /^[a-z0-9-]{1,32}$/i.test(requested) ? requested.toLowerCase() : 'ahmbasar';
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ token: auth.issue(login) }));
      return;
    }
    res.writeHead(405);
    res.end();
    return;
  }
  if (url.pathname.startsWith('/v1/chat/')) return service.handle(req, res, url);
  if (url.pathname === '/chat.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript' });
    res.end(script);
    return;
  }
  const login = users.find((l) => l === url.searchParams.get('login')) ?? users[2];
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY' });
  res.end(`<!DOCTYPE html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Chat preview · ${login}</title>
 <style>${css}
 body{background:var(--ir-bg);color:var(--ir-text);font:16px/1.5 system-ui;margin:5vw}
 main{max-width:420px}nav{display:flex;gap:8px;flex-wrap:wrap}
 nav a,main button{background:var(--ir-surface-2);border:1px solid var(--ir-border);color:var(--ir-text);border-radius:12px;padding:10px 15px;text-decoration:none;cursor:pointer}
 nav a[aria-current]{color:var(--ir-accent-soft);border-color:var(--ir-accent)}
 main p{color:var(--ir-muted)}
 </style><body><main><h2>Intra Reimagined · Chat</h2>
 <p>Local preview as <strong>${login}</strong>. Open a second account in a new tab and use Chat at the bottom right.</p>
 <nav>${users.map((l) => `<a target="_blank" rel="noopener" href="/?login=${l}" ${l === login ? 'aria-current="true"' : ''}>${l}</a>`).join('')}</nav>
 <p>mtaheri is the owner. ahmbasar starts as admin. The other accounts start as members.</p>
 <button onclick="const d=document.documentElement.dataset;d.irMode=d.irMode==='light'?'dark':'light'">Toggle theme</button>
 </main><script>window.browser={storage:{local:{get:async()=>({apiToken:${JSON.stringify(auth.issue(login))}})}}}</script>
 <script src="/chat.js"></script><script>Chat.initChat()</script></body></html>`);
});
const directory = {
  get: async (path) => {
    const m = path.match(/^\/v2\/users\/([a-z0-9-]{1,32})$/i);
    return m ? { login: m[1].toLowerCase() } : {};
  },
};
const service = chat(
  server,
  db.chat,
  auth,
  directory,
  () => 'preview',
  allowOrigin,
);
server.listen(4387, '0.0.0.0');
