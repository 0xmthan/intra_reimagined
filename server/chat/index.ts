import type { IncomingMessage, ServerResponse, Server } from 'node:http';
import { Server as SocketServer } from 'socket.io';
import type { Auth } from '../http/auth.ts';
import { FtApiError, type FtApi } from '../lib/ft-api.ts';
import { readBody } from '../lib/banners.ts';
import { RateLimiter } from '../lib/rate-limit.ts';
import { ChatError, OWNER, type ChatStore } from './store.ts';

const MAX_OPEN = 10; // connections per login: one per tab with the chat open
const originOK = (origin?: string) => !!origin && /^https:\/\/(?:[a-z0-9-]+\.)+intra\.42\.fr$/.test(origin);
const errorText = (e: unknown) => (e instanceof ChatError ? e.message : 'Chat unavailable');
const audience = (login: string) => 'user:' + login;
const channel = (campus: number) => 'campus:' + campus;

export function chat(
  server: Server,
  store: ChatStore,
  auth: Auth,
  api: FtApi,
  ip: (r: IncomingMessage) => string,
  campusOf: (login: string) => Promise<number | null | undefined>,
  allowOrigin = originOK,
) {
  const io = new SocketServer(server, {
    cors: { origin: (origin, done) => done(null, allowOrigin(origin)) },
    allowRequest: (req, done) => done(null, allowOrigin(req.headers.origin) && connections.take(ip(req))),
    maxHttpBufferSize: 16384,
    connectTimeout: 10000,
  });
  io.use((_, next) => next(new Error('Unauthorized'))); // socket.io's default namespace, open to anyone: unused
  const ns = io.of('/chat');
  const connections = new RateLimiter(1200, 60000),
    requests = new RateLimiter(120, 60000);
  const typingLimit = new RateLimiter(1, 1000),
    events = new RateLimiter(100, 10000);
  /** One chat per campus; yours is your primary campus, never something the extension asks for. */
  async function myCampus(login: string) {
    const id = await campusOf(login);
    if (!id) throw new ChatError('Your campus is unknown', 404);
    return id;
  }
  const online = new Map<number, Map<string, Set<string>>>(); // campus → login → sockets
  const hiddenOnline = new Set<string>();
  const typing = new Map<number, Map<string, ReturnType<typeof setTimeout>>>();
  const photoChecked = new Set<string>();
  async function ensurePhoto(login: string) {
    if (photoChecked.has(login)) return;
    photoChecked.add(login);
    const [existing] = await store.sql<{ photo: string | null }[]>`select photo from chat_profiles where login=${login}`;
    if (existing?.photo) return;
    try {
      const u = await api.get<{ login?: string; image?: { versions?: { small?: string } } }>('/v2/users/' + login);
      const photo = u?.image?.versions?.small;
      if (typeof photo === 'string' && photo) {
        await store.sql`insert into chat_profiles(login, photo) values (${login}, ${photo})
          on conflict(login) do update set photo=excluded.photo`;
      }
    } catch (e) {
      if (!(e instanceof FtApiError && e.status === 404)) photoChecked.delete(login);
    }
  }
  const visibleOnline = (campus: number) => [...(online.get(campus)?.keys() ?? [])].filter((l) => !hiddenOnline.has(l));
  const presence = (campus: number) => ns.to(channel(campus)).emit('presence', visibleOnline(campus).length);
  function type(campus: number, login: string, on: boolean) {
    const users = typing.get(campus) ?? new Map();
    typing.set(campus, users);
    if (!on && !users.has(login)) return;
    clearTimeout(users.get(login));
    if (on)
      users.set(
        login,
        setTimeout(() => type(campus, login, false), 5000),
      );
    else users.delete(login);
    ns.to(channel(campus)).emit('typing:update', [...users.keys()]);
  }

  ns.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    const session = typeof token === 'string' && auth.session(token);
    if (!session) return next(new Error('Unauthorized'));
    socket.data = session;
    next();
  });
  ns.on('connection', (s) => {
    const { login, expires } = s.data;
    if ((ns.adapter.rooms.get(audience(login))?.size ?? 0) >= MAX_OPEN) {
      s.emit('chat:error', 'The chat is open in too many tabs');
      s.disconnect(true);
      return;
    }
    s.join(audience(login));
    let joined = 0; // the campus, once joined
    function leave() {
      if (!joined) return;
      const old = joined,
        users = online.get(old)!;
      joined = 0;
      s.leave(channel(old));
      const sockets = users.get(login)!;
      sockets.delete(s.id);
      if (!sockets.size) {
        type(old, login, false);
        setTimeout(() => {
          if (!sockets.size && users.get(login) === sockets) {
            users.delete(login);
            presence(old);
          }
        }, 15000).unref();
      }
    }
    // OAuth tokens last 30 days, longer than a single Node timer can represent.
    let expiry: ReturnType<typeof setTimeout>;
    function check() {
      if (Date.now() >= expires) {
        s.emit('chat:error', 'Unauthorized');
        s.disconnect(true);
        return;
      }
      expiry = setTimeout(check, Math.min(86400000, expires - Date.now()));
    }
    s.on('disconnect', () => {
      clearTimeout(expiry);
      leave();
    });
    check();
    s.use((_, next) => {
      if (Date.now() >= expires || !events.take(login)) {
        s.disconnect(true);
        return;
      }
      next();
    });
    s.on('join', async (ack) => {
      if (typeof ack !== 'function') return;
      try {
        const campus = await myCampus(login);
        const meState = await store.me(login);
        if (!s.connected) return; // left meanwhile: joining now would keep them online forever
        if (meState.appearOffline) hiddenOnline.add(login);
        else hiddenOnline.delete(login);
        leave();
        joined = campus;
        s.join(channel(campus));
        const users = online.get(campus) ?? new Map();
        online.set(campus, users);
        if (!users.has(login)) users.set(login, new Set());
        users.get(login)!.add(s.id);
        presence(campus);
        ack({ ok: true });
      } catch (e) {
        ack({ error: errorText(e) });
      }
    });
    s.on('message:send', async (data, ack) => {
      if (typeof ack !== 'function') return;
      try {
        const current = joined;
        if (!current || !data) throw new ChatError('Not connected');
        await ensurePhoto(login).catch(() => {});
        const { message, fresh } = await store.save(login, current, data);
        type(current, login, false);
        if (fresh) ns.to(channel(current)).emit('message:new', message);
        ack({ message });
      } catch (e) {
        ack({ error: errorText(e) });
      }
    });
    s.on('message:read', async (id) => {
      const current = joined;
      try {
        if (current && (await store.read(login, current, id)))
          ns.to(audience(login)).emit('read:sync', id);
      } catch (e) {
        s.emit('chat:error', errorText(e));
      }
    });
    s.on('typing:start', async () => {
      const current = joined;
      try {
        if (!current || !typingLimit.take(login)) return;
        const meState = await store.me(login);
        if (meState.mutedUntil || meState.appearOffline) return; // typing would show they're here
        if (s.connected && joined === current) type(current, login, true);
      } catch {
        /* ephemeral */
      }
    });
    s.on('typing:stop', () => {
      if (joined) type(joined, login, false);
    });
  });

  async function handle(req: IncomingMessage, res: ServerResponse, url: URL) {
    const send = (status: number, data: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    };
    const origin = req.headers.origin;
    if (origin && !allowOrigin(origin)) return send(403, { error: 'Forbidden' });
    if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
    const method = req.method;
    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      });
      return res.end();
    }
    const login = auth.verify(req);
    if (!login) return send(401, { error: 'Unauthorized' });
    if (!requests.take(login)) return send(429, { error: 'Slow down' });
    const path = url.pathname.slice('/v1/chat/'.length);
    const sql = store.sql;
    try {
      if (method === 'GET') {
        if (path === 'me') {
          await ensurePhoto(login).catch(() => {});
          return send(200, await store.me(login));
        }
        if (path === 'settings') return send(200, await store.prefs(login));
        if (path === 'unread') {
          const prefs = await store.prefs(login);
          return send(200, { ...prefs, ...(prefs.off ? { lastRead: '0', unread: 0 } : await store.unread(login, await myCampus(login))) });
        }
        if (path === 'messages') return send(200, await store.history(await myCampus(login), url.searchParams));
        if (path === 'online') return send(200, await store.onlineProfiles(visibleOnline(await myCampus(login))));
        if (path === 'mutes' && (await store.me(login)).role !== 'member')
          return send(200, await sql`select login,until_at as "mutedUntil",reason from chat_mutes where until_at>now()`);
        if (login !== OWNER) throw new ChatError('Forbidden', 403);
        if (path === 'admins')
          return send(
            200,
            await sql`select a.login,p.photo from chat_admins a left join chat_profiles p using(login) order by a.login`,
          );
        if (path === 'moderation/logs')
          return send(
            200,
            await sql`select l.*,m.content from chat_moderation_log l left join chat_messages m on m.id=l.message_id order by l.id desc limit 100`,
          );
      }
      if (path === 'me/status' && method === 'PUT') {
        let body;
        try {
          body = JSON.parse((await readBody(req, 2048)).toString() || '{}');
        } catch {
          throw new ChatError('Invalid request');
        }
        if (typeof body?.appearOffline !== 'boolean') throw new ChatError('Invalid status');
        await store.setAppearOffline(login, body.appearOffline);
        if (body.appearOffline) {
          hiddenOnline.add(login);
          for (const r of typing.keys()) type(r, login, false);
        } else hiddenOnline.delete(login);
        for (const [r, users] of online) {
          if (users.has(login)) presence(r);
        }
        ns.to(audience(login)).emit('status:updated', { appearOffline: body.appearOffline });
        return send(200, { appearOffline: body.appearOffline });
      }
      if (path === 'settings' && method === 'PUT') {
        let body;
        try {
          body = JSON.parse((await readBody(req, 2048)).toString() || '{}');
        } catch {
          throw new ChatError('Invalid request');
        }
        return send(200, await store.savePrefs(login, body));
      }
      const own = path.match(/^messages\/(\d+)$/);
      if (own && method === 'DELETE') {
        await store.remove(login, own[1]);
        ns.emit('message:deleted', own[1]);
        return send(200, { ok: true });
      }
      const match = path.match(/^(admins|mutes|users)\/([a-z0-9-]{1,32})$/);
      const hide = path.match(/^messages\/(\d+)\/hide$/);
      let action = '',
        target = match?.[2] ?? hide?.[1] ?? '';
      if (match?.[1] === 'admins' || match?.[1] === 'users') {
        if (login !== OWNER) throw new ChatError('Forbidden', 403);
        if (method === 'PUT' || (method === 'GET' && match[1] === 'users')) {
          const u = await api.get<{ login: string; image?: { versions?: { small?: string } } }>('/v2/users/' + target);
          if (u.login !== target) throw new ChatError('Unknown login');
          if (method === 'GET') return send(200, { login: target, photo: u.image?.versions?.small });
        }
        if (match[1] === 'admins') action = method === 'PUT' ? 'ADMIN_ADDED' : method === 'DELETE' ? 'ADMIN_REMOVED' : '';
      } else if (match?.[1] === 'mutes')
        action = method === 'PUT' ? 'USER_MUTED' : method === 'DELETE' ? 'USER_UNMUTED' : '';
      else if (hide && method === 'POST') action = 'MESSAGE_HIDDEN';
      if (!action) throw new ChatError('Unknown route', 404);
      let body;
      try {
        body = JSON.parse((await readBody(req, 2048)).toString() || '{}');
      } catch {
        throw new ChatError('Invalid request');
      }
      const affected = await store.moderate(
        login,
        action,
        target,
        typeof body?.reason === 'string' ? body.reason.trim() : '',
        body?.minutes,
      );
      if (hide) ns.emit('message:hidden', target);
      else if (action.startsWith('ADMIN_'))
        ns.emit('role:updated', { login: affected, role: method === 'PUT' ? 'admin' : 'member' });
      else {
        for (const campus of typing.keys()) type(campus, affected, false);
        ns.to(audience(affected)).emit('moderation:update', await store.me(affected));
      }
      send(200, { ok: true });
    } catch (e) {
      req.resume();
      if (e instanceof FtApiError && e.status === 404) return send(404, { error: 'Unknown login' });
      send(e instanceof ChatError ? e.status : 503, { error: errorText(e) });
    }
  }
  return { handle, close: () => io.close() };
}
