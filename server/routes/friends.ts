// Your private friends list (one-way: adding someone sends them nothing, and only you see it):
//   GET /v1/me/friends, PUT|DELETE /v1/me/friends/:login  →  { friends: [{ login, addedAt }] }
//   GET /v1/me/friends/stats?week=<ms>  →  the friends panel's stats (friend-stats.ts) and logtime
import type { IncomingMessage, ServerResponse } from 'node:http';
import { guard, type Ctx } from '../http/context.ts';
import { DAY, send } from '../http/respond.ts';

const MAX_FRIENDS = 100;
const FRIENDS_LOGTIME_STALE_MS = 60_000;
const FRIENDS_LOGTIME_RESERVE = 5;

const FRIEND = /^\/v1\/me\/friends\/([a-z0-9-]{1,32})$/i;

/** The paths here that take PUT / DELETE. */
export const isFriendWrite = (path: string) => FRIEND.test(path);

export async function friendRoutes(ctx: Ctx, req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname === '/v1/me/friends/stats') {
    await stats(ctx, req, res, url);
    return true;
  }
  const friendOf = url.pathname.match(FRIEND);
  if (friendOf || url.pathname === '/v1/me/friends') {
    await list(ctx, req, res, friendOf?.[1]);
    return true;
  }
  return false;
}

/** Hours logged since `weekStart` and in total, from [start, end|null] sessions. */
function logtimeHours(sessions: [number, number | null][], weekStart: number) {
  const now = Date.now();
  let total = 0;
  let week = 0;
  // `last`: when they were last logged in at a campus computer (now if still logged in; a session 42
  // never closed counts from its start once it's 2 days old). Absent = never.
  let last: number | undefined;
  for (const [a, b] of sessions) {
    const end = Math.min(b ?? now, now);
    total += Math.max(0, end - a);
    week += Math.max(0, end - Math.max(a, weekStart));
    const seen = b ?? (now - a < 2 * DAY ? now : a);
    if (last === undefined || seen > last) last = seen;
  }
  return { week: week / 3_600_000, total: total / 3_600_000, at: now, last };
}

// Everything the friends panel shows for your whole list in one go (friend-stats.ts), plus logtime
// this week (since `week`: the start of the viewer's Monday, in ms) and all time.
async function stats(ctx: Ctx, req: IncomingMessage, res: ServerResponse, url: URL) {
  const { db, friendStats, logtime, friendsBudget, photos } = ctx;
  req.resume();
  const me = guard(ctx, req, res);
  if (!me) return;
  if (!db) return send(res, 503, { error: 'friends need the database' });
  const week = Number(url.searchParams.get('week'));
  const weekStart = Number.isFinite(week) && week > 0 ? week : Date.now() - 7 * DAY;
  try {
    const list = (await db.getFriends(me)).map((f) => f.login);
    const [stats, hours] = await Promise.all([
      friendStats.get(list),
      // Logtime is kept per student (logtime.ts); someone never synced before can take a while:
      // left out this time rather than holding up the panel.
      Promise.all(
        list.map((l) =>
          Promise.race([logtime.get(l, FRIENDS_LOGTIME_STALE_MS, () => friendsBudget.take(1, FRIENDS_LOGTIME_RESERVE)), new Promise<undefined>((r) => setTimeout(r, 1500))]).then(
            (t): [string, ReturnType<typeof logtimeHours> | undefined] => [l, t ? logtimeHours(t.sessions, weekStart) : undefined],
            (): [string, undefined] => [l, undefined],
          ),
        ),
      ),
    ]);
    // ?photos=proxy (the /friends page): photos as signed links through /photo (see routes/photo.ts).
    const proxy = url.searchParams.get('photos') === 'proxy';
    const friends: Record<string, unknown> = {};
    for (const [l, h] of hours) {
      const s = stats[l];
      friends[l] = s && proxy ? { ...s, image: photos.link(s.image), photo: photos.link(s.photo), hours: h } : { ...s, hours: h };
    }
    return send(res, 200, { friends }, { 'Cache-Control': 'private, no-cache' });
  } catch (e) {
    console.error(e);
    return send(res, 502, { error: '42 API unavailable' });
  }
}

/** `of`: the login in /v1/me/friends/:login; undefined for the list itself. */
async function list(ctx: Ctx, req: IncomingMessage, res: ServerResponse, of: string | undefined) {
  const { db, userPiscines } = ctx;
  req.resume(); // no body on any of these
  const me = guard(ctx, req, res);
  if (!me) return;
  if (!db) return send(res, 503, { error: 'friends need the database' });
  const list = async () => ({ friends: await db.getFriends(me) });
  try {
    if (!of) return send(res, 200, await list(), { 'Cache-Control': 'private, no-cache' });
    if (req.method === 'GET') return send(res, 405, { error: 'method not allowed' });
    const login = of.toLowerCase();
    if (req.method === 'DELETE') {
      await db.removeFriend(me, login);
      return send(res, 200, await list());
    }
    if (login === me) return send(res, 400, { error: "you can't add yourself" });
    // Only real students (cached: 42 is asked once per login, ever).
    if (!(await userPiscines.get(login))) return send(res, 404, { error: 'unknown login' });
    if (!(await db.addFriend(me, login, MAX_FRIENDS))) return send(res, 409, { error: `at most ${MAX_FRIENDS} friends` });
    return send(res, 200, await list());
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'could not update friends' });
  }
}
