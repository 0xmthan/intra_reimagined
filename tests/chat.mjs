// Use a disposable PostgreSQL instance. Each run gets an isolated schema.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { io } from 'socket.io-client';
import { Db } from '../server/db/db.ts';
import { Auth } from '../server/http/auth.ts';
import { cors } from '../server/http/respond.ts';
import { chat } from '../server/chat/index.ts';

test('permits private-network preflights only for allowed origins and local addresses', () => {
  const allowedOrigin = 'https://profile.intra.42.fr';
  const headersFor = (host, origin = allowedOrigin) => {
    const headers = new Map();
    cors(
      { headers: { host, origin, 'access-control-request-private-network': 'true' } },
      { setHeader: (name, value) => headers.set(name, value) },
      [allowedOrigin],
    );
    return headers;
  };

  for (const host of ['127.0.0.1:8787', 'localhost:8787', '[::1]:8787', '10.12.4.1:8787', '172.16.1.2', '172.31.1.2', '192.168.1.2'])
    assert.equal(headersFor(host).get('Access-Control-Allow-Private-Network'), 'true', host);
  for (const host of ['8.8.8.8:8787', '172.32.1.2', '192.167.1.2'])
    assert.equal(headersFor(host).has('Access-Control-Allow-Private-Network'), false, host);
  assert.equal(headersFor('10.12.4.1:8787', 'https://example.com').has('Access-Control-Allow-Private-Network'), false);
});

test(
  'chat with a real database and live clients',
  { skip: !process.env.CHAT_TEST_DATABASE_URL, timeout: 90000 },
  async (t) => {
    const db = new Db(process.env.CHAT_TEST_DATABASE_URL);
    const sql = db.chat.sql;
    const schema = 'test_' + crypto.randomUUID().replaceAll('-', '');
    await sql`create schema ${sql(schema)}`;
    const url = new URL(process.env.CHAT_TEST_DATABASE_URL);
    url.searchParams.set('search_path', schema);
    const store = new Db(url.href).chat;
    const server = createServer((req, res) => service.handle(req, res, new URL(req.url, 'http://localhost')));
    const auth = new Auth('test', 'test', crypto.randomUUID(), 'https://localhost');
    const service = chat(server, store, auth, { get: async (path) => ({ login: path.split('/').pop() }) }, () => 'local');
    const clients = [];
    t.after(async () => {
      clients.forEach((c) => c.disconnect());
      await service.close();
      await store.sql.end();
      await sql`drop schema ${sql(schema)} cascade`;
      await db.close();
    });
    assert.equal((await store.sql`select current_schema() as schema`)[0].schema, schema);
    await store.init();
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;
    const origin = 'https://profile.intra.42.fr';
    const request = async (user, path, method = 'GET', body) =>
      fetch(base + '/v1/chat/' + path, {
        method,
        headers: { origin, Authorization: 'Bearer ' + auth.issue(user) },
        body: JSON.stringify(body),
      });
    const connect = async (login, valid = true) => {
      const socket = io(base + '/chat', {
        extraHeaders: { origin },
        auth: { token: valid ? auth.issue(login) : 'invalid' },
        transports: ['websocket'],
        forceNew: true,
        reconnection: false,
      });
      clients.push(socket);
      await once(socket, valid ? 'connect' : 'connect_error');
      if (valid) assert.ok((await socket.timeout(5000).emitWithAck('room:join', 'general')).ok);
      return socket;
    };
    assert.equal((await fetch(base + '/v1/chat/me')).status, 401);
    assert.equal((await fetch(base + '/v1/chat/me', { headers: { origin: 'https://intra.42.fr.invalid' } })).status, 403);
    await connect('fake', false);
    const owner = 'mtaheri',
      admin = 'ahmbasar',
      user = 'student';
    const a = await connect(admin),
      b = await connect(user);
    const presence = once(a, 'room:presence');
    const duplicate = await connect(user);
    assert.equal((await presence)[0], 2);
    duplicate.disconnect();
    assert.ok((await b.timeout(5000).emitWithAck('room:join', 'missing')).error);
    assert.equal((await store.me(owner)).role, 'owner');
    assert.equal((await store.me(admin)).role, 'admin');
    const send = (socket, data) =>
      socket.timeout(5000).emitWithAck('message:send', { room: 'general', clientMessageId: crypto.randomUUID(), ...data });
    const data = { content: '<b>plain text</b>', login: owner, clientMessageId: crypto.randomUUID() };
    const arrived = once(a, 'message:new');
    const { message } = await send(b, data);
    assert.ok(message);
    assert.equal((await arrived)[0].login, user);
    assert.equal((await send(b, data)).message.id, message.id);
    assert.equal((await store.rooms(admin))[0].unread, 1);
    const sync = once(a, 'read:sync');
    a.emit('message:read', message.id);
    await sync;
    assert.equal((await store.rooms(admin))[0].unread, 0);
    const reply = await send(a, { content: 'reply', replyToId: message.id });
    assert.equal(reply.message.replyTo.content, data.content);
    assert.equal((await request(user, 'messages/' + message.id + '/hide', 'POST', { reason: 'test' })).status, 403);
    assert.equal((await request(admin, 'messages/' + message.id + '/hide', 'POST', { reason: 'test' })).status, 200);
    const history = await (await request(user, 'rooms/general/messages')).json();
    assert.equal(history.length, 2);
    assert.equal(history[0].content, null);
    assert.equal(history[1].replyTo.content, null);
    assert.equal((await request(admin, 'mutes/' + owner, 'PUT', { reason: 'test', minutes: 5 })).status, 403);
    assert.equal((await request(admin, 'mutes/' + user, 'PUT', { reason: 'test', minutes: 5 })).status, 200);
    assert.equal((await send(b, { content: 'blocked' })).error, 'Muted');
    assert.equal((await request(admin, 'mutes/' + user, 'DELETE')).status, 200);
    // Online users list and persistent appear-offline status
    const initialOnline = await (await request(admin, 'rooms/general/online')).json();
    assert.deepEqual(
      initialOnline.map((u) => u.login).sort(),
      [admin, user].sort(),
    );
    const hidePresence = once(a, 'room:presence');
    const setOffRes = await request(user, 'me/status', 'PUT', { appearOffline: true });
    assert.equal(setOffRes.status, 200);
    assert.deepEqual(await setOffRes.json(), { appearOffline: true });
    assert.equal((await hidePresence)[0], 1);
    const afterHideOnline = await (await request(admin, 'rooms/general/online')).json();
    assert.deepEqual(
      afterHideOnline.map((u) => u.login),
      [admin],
    );
    assert.equal((await (await request(user, 'me')).json()).appearOffline, true);
    const stealth = await send(b, { content: 'stealth message' });
    assert.ok(stealth.message);
    const showPresence = once(a, 'room:presence');
    const setOnRes = await request(user, 'me/status', 'PUT', { appearOffline: false });
    assert.equal(setOnRes.status, 200);
    assert.deepEqual(await setOnRes.json(), { appearOffline: false });
    assert.equal((await showPresence)[0], 2);
    const afterShowOnline = await (await request(admin, 'rooms/general/online')).json();
    assert.deepEqual(
      afterShowOnline.map((u) => u.login).sort(),
      [admin, user].sort(),
    );
    assert.equal((await request(user, 'me/status', 'PUT', { appearOffline: 'yes' })).status, 400);
    // Room settings: default 30/min, member forbidden, admin/owner can configure + bypass lock/rate limit
    const initialRooms = await (await request(user, 'rooms')).json();
    assert.equal(initialRooms[0].messagesPerMinute, 30);
    assert.equal(initialRooms[0].locked, false);
    assert.equal((await request(user, 'rooms/general/settings', 'PUT', { locked: true })).status, 403);
    const roomUpdated = once(b, 'room:updated');
    const setRateRes = await request(admin, 'rooms/general/settings', 'PUT', {
      name: 'general',
      topic: 'Campus chat',
      messagesPerMinute: 2,
      locked: false,
    });
    assert.equal(setRateRes.status, 200);
    const updatedRoom = await roomUpdated;
    assert.deepEqual(updatedRoom[0], {
      slug: 'general',
      name: 'general',
      topic: 'Campus chat',
      locked: false,
      messagesPerMinute: 2,
    });
    const rlClient = await connect('ratemember');
    const rl1 = await send(rlClient, { content: 'rl-1' });
    const rl2 = await send(rlClient, { content: 'rl-2' });
    assert.ok(rl1.message);
    assert.ok(rl2.message);
    const rlBlocked = await send(rlClient, { content: 'rl-3' });
    assert.match(rlBlocked.error, /^Rate limit:/);
    // Admin bypasses the per-room rate limit
    const ab1 = await send(a, { content: 'admin-bypass-1' });
    const ab2 = await send(a, { content: 'admin-bypass-2' });
    const ab3 = await send(a, { content: 'admin-bypass-3' });
    assert.ok(ab1.message);
    assert.ok(ab2.message);
    assert.ok(ab3.message);
    // Locking disables sending for members only
    const lockEvent = once(rlClient, 'room:updated');
    assert.equal((await request(admin, 'rooms/general/settings', 'PUT', { locked: true })).status, 200);
    assert.equal((await lockEvent)[0].locked, true);
    assert.equal(
      (await send(rlClient, { content: 'locked-out' })).error,
      'Sending messages is disabled in this channel',
    );
    const al = await send(a, { content: 'admin-while-locked' });
    assert.ok(al.message);
    const roomTestIds = [rl1.message.id, rl2.message.id, ab1.message.id, ab2.message.id, ab3.message.id, al.message.id];
    // Unlock and restore defaults
    assert.equal(
      (await request(admin, 'rooms/general/settings', 'PUT', { locked: false, messagesPerMinute: 30, topic: '' })).status,
      200,
    );
    const logs = await (await request(owner, 'moderation/logs')).json();
    assert.ok(logs.some((l) => l.action === 'ROOM_UPDATED' && l.target === 'general'));
    assert.equal((await request(admin, 'admins/' + user, 'PUT')).status, 403);
    assert.equal((await request(owner, 'admins/' + user, 'PUT')).status, 200);
    assert.equal((await request(admin, 'mutes/' + user, 'PUT', { reason: 'test', minutes: 5 })).status, 403);
    assert.equal((await request(owner, 'admins/' + admin, 'DELETE')).status, 200);
    await store.init();
    assert.equal((await store.me(admin)).role, 'member');
    assert.equal((await request(admin, 'messages/' + reply.message.id + '/hide', 'POST', { reason: 'test' })).status, 403);
    assert.equal((await request(owner, 'admins/' + owner, 'DELETE')).status, 403);
    assert.equal((await request(owner, 'moderation/logs')).status, 200);
    assert.ok((await send(a, { content: ' ' })).error);
    assert.ok((await send(a, { content: 'x'.repeat(2001) })).error);
    b.disconnect();
    const missed = await send(a, { content: 'while disconnected' });
    await connect(user);
    const after = await (await request(user, 'rooms/general/messages?after=' + reply.message.id)).json();
    assert.deepEqual(
      after.map((m) => m.id),
      [stealth.message.id, ...roomTestIds, missed.message.id],
    );
    const around = await (await request(user, 'rooms/general/messages?around=' + reply.message.id)).json();
    assert.deepEqual(
      around.map((m) => m.id),
      [message.id, reply.message.id, stealth.message.id, ...roomTestIds, missed.message.id],
    );
    assert.equal((await request(user, 'rooms/general/messages?before=invalid')).status, 400);
    assert.equal((await request(user, 'rooms/general/messages?limit=51')).status, 400);
    assert.equal((await request(user, 'moderation/logs')).status, 403);
    if (process.env.CHAT_LOAD) {
      const peers = [];
      for (let i = 0; i < 25; i++)
        peers.push(...(await Promise.all(Array.from({ length: 20 }, (_, j) => connect('student-' + (i * 20 + j))))));
      const times = [];
      for (let i = 0; i < 100; i++) {
        const start = performance.now();
        const received = once(peers[499], 'message:new');
        await send(peers[i], { content: 'load ' + i });
        await received;
        times.push(performance.now() - start);
        await new Promise((resolve) => setTimeout(resolve, Math.max(0, 50 - times.at(-1))));
      }
      console.log('502 sockets, 100 messages, p95 ms', times.sort((a, b) => a - b)[94]);
    }
  },
);
