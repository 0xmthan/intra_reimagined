// Lists for the viewer's campus, and the extension's contributors:
//   GET /v1/patronages, /v1/shops, /v1/milestones, /v1/milestones/users, /v1/coalitions, /v1/contributors, /v1/titles, /v1/events/search,
//   /v1/events/:id/(users|feedbacks), /v1/titles/:id/holders
import type { IncomingMessage, ServerResponse } from 'node:http';
import { guard, type Ctx } from '../http/context.ts';
import { send } from '../http/respond.ts';
import { FtApiError } from '../lib/ft-api.ts';
import type { MilestoneStudent } from '../db/db.ts';
import { markIrUsers, mergeIrUsers } from '../services/milestones.ts';
import { tournamentView } from '../services/tournament.ts';

export async function campusRoutes(ctx: Ctx, req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
  const route =
    url.pathname === '/v1/patronages' ? patronages
    : url.pathname === '/v1/contributors' ? contributors
    : url.pathname === '/v1/shops' ? shops
    : url.pathname === '/v1/milestones' ? milestones
    : url.pathname === '/v1/milestones/users' ? milestoneUsers
    : url.pathname === '/v1/coalitions' ? coalitions
    : url.pathname === '/v1/titles' ? titles
    : undefined;
  if (route) {
    const me = guard(ctx, req, res);
    if (me) await route(ctx, res, me);
    return true;
  }
  if (url.pathname === '/v1/events/search') {
    const me = guard(ctx, req, res, ctx.searchLimiter);
    if (me) await eventSearch(ctx, res, me, (url.searchParams.get('q') ?? '').slice(0, 100).trim());
    return true;
  }
  const tm = url.pathname.match(/^\/v1\/titles\/(\d{1,9})\/holders$/);
  if (tm) {
    const me = guard(ctx, req, res);
    if (me) await titleHolders(ctx, res, me, Number(tm[1]));
    return true;
  }
  const em = url.pathname.match(/^\/v1\/events\/(\d{1,9})\/(users|feedbacks)$/);
  if (em) {
    const me = guard(ctx, req, res);
    // ?count=<n>: how many subscribers intra shows, so an outdated list is noticed.
    const count = url.searchParams.get('count') ?? '';
    if (me) await event(ctx, res, me, Number(em[1]), em[2] as 'users' | 'feedbacks', /^\d{1,5}$/.test(count) ? Number(count) : undefined);
    return true;
  }
  return false;
}

async function patronages({ userPiscines, family, campusMembers }: Ctx, res: ServerResponse, me: string) {
  try {
    const campusId = (await userPiscines.get(me))?.campusId;
    if (!campusId) return send(res, 404, { error: 'unknown campus' });
    const all = await family.among(await campusMembers.get(campusId));
    return send(res, 200, { campusId, ...all }, { 'Cache-Control': 'private, max-age=600' });
  } catch (e) {
    console.error(e);
    return send(res, 502, { error: '42 API unavailable' });
  }
}

async function contributors({ contributors }: Ctx, res: ServerResponse) {
  const list = await contributors.list();
  // Empty = GitHub hasn't answered yet: don't let the browser keep that.
  return send(res, 200, { contributors: list }, { 'Cache-Control': list.length ? 'private, max-age=3600' : 'no-store' });
}

async function shops({ userPiscines, campusShops }: Ctx, res: ServerResponse, me: string) {
  try {
    const hit = await campusShops.list((await userPiscines.get(me))?.campusId ?? null);
    if (!hit) return send(res, 202, { pending: true }, { 'Retry-After': '30', 'Cache-Control': 'no-store' });
    return send(res, 200, { refreshedAt: new Date(hit.refreshedAt).toISOString(), campuses: hit.campuses }, { 'Cache-Control': 'private, max-age=3600' });
  } catch (e) {
    console.error(e);
    return send(res, 502, { error: '42 API unavailable' });
  }
}

async function milestones({ db, userPiscines, campusMilestones }: Ctx, res: ServerResponse, me: string) {
  try {
    const campusId = (await userPiscines.get(me))?.campusId;
    if (!campusId) return send(res, 404, { error: 'unknown campus' });
    const hit = await campusMilestones.get(campusId);
    // The first load for a campus runs in the background: ask again shortly.
    if (hit.status === 'pending') return send(res, 202, { campusId, pending: true }, { 'Retry-After': '30', 'Cache-Control': 'no-store' });
    // It failed, and won't be tried again before retryAt.
    if (hit.status === 'failed') {
      const wait = Math.max(1, Math.ceil((hit.retryAt - Date.now()) / 1000));
      return send(res, 502, { error: '42 API unavailable' }, { 'Retry-After': String(wait), 'Cache-Control': 'no-store' });
    }
    // Asked each time, not kept with the list: hiding your badge counts right away. Without it, there's just no filter.
    const users = await db?.getIrUsers(hit.students.map((s) => s.login)).catch((e) => void console.error(e));
    const list = users ? markIrUsers(hit.students, users, me) : { students: hit.students };
    return send(res, 200, { campusId, refreshedAt: new Date(hit.refreshedAt).toISOString(), ...list }, { 'Cache-Control': 'private, max-age=600' });
  } catch (e) {
    console.error(e);
    return send(res, 502, { error: '42 API unavailable' });
  }
}

/** Who uses Intra Reimagined at every campus, by milestone. */
async function milestoneUsers({ db, userPiscines, campusMilestones }: Ctx, res: ServerResponse, me: string) {
  try {
    if (!db) return send(res, 502, { error: 'database unavailable' });
    const mine = (await userPiscines.get(me))?.campusId;
    const ids = new Set([...(mine ? [mine] : []), ...(await db.getIrCampuses())]);
    const lists: MilestoneStudent[][] = [];
    let refreshedAt = Date.now(); // the oldest list's
    let partial = false; // a campus's first load isn't done yet
    for (const id of ids) {
      const hit = await campusMilestones.get(id, true);
      if (hit.status === 'pending') partial = true;
      if (hit.status !== 'ready') continue;
      lists.push(hit.students);
      refreshedAt = Math.min(refreshedAt, hit.refreshedAt);
    }
    const users = await db.getIrUsers(lists.flatMap((l) => l.map((s) => s.login)));
    return send(
      res,
      200,
      { refreshedAt: new Date(refreshedAt).toISOString(), ...mergeIrUsers(lists, users, me), partial },
      { 'Cache-Control': partial ? 'no-store' : 'private, max-age=600' },
    );
  } catch (e) {
    console.error(e);
    return send(res, 502, { error: '42 API unavailable' });
  }
}

async function coalitions({ userPiscines, campusTournaments }: Ctx, res: ServerResponse, me: string) {
  try {
    const campusId = (await userPiscines.get(me))?.campusId;
    if (!campusId) return send(res, 404, { error: 'unknown campus' });
    const hit = await campusTournaments.get(campusId);
    if (hit.status === 'none') return send(res, 200, { campusId, none: true }, { 'Cache-Control': 'private, max-age=3600' });
    if (hit.status === 'pending') return send(res, 202, { campusId, pending: true }, { 'Retry-After': '30', 'Cache-Control': 'no-store' });
    if (hit.status === 'failed') {
      const wait = Math.max(1, Math.ceil((hit.retryAt - Date.now()) / 1000));
      return send(res, 502, { error: '42 API unavailable' }, { 'Retry-After': String(wait), 'Cache-Control': 'no-store' });
    }
    return send(res, 200, { campusId, ...tournamentView(hit.tournament, me) }, { 'Cache-Control': 'private, max-age=60' });
  } catch (e) {
    console.error(e);
    return send(res, 502, { error: '42 API unavailable' });
  }
}

async function titles({ userPiscines, campusTitles }: Ctx, res: ServerResponse, me: string) {
  try {
    const campusId = (await userPiscines.get(me))?.campusId;
    if (!campusId) return send(res, 404, { error: 'unknown campus' });
    const r = await campusTitles.get(campusId);
    if (!r) return send(res, 502, { error: 'titles unavailable' }, { 'Cache-Control': 'no-store' });
    return send(res, 200, { campusId, ...r }, { 'Cache-Control': r.progress === undefined ? 'private, max-age=600' : 'no-store' });
  } catch (e) {
    console.error(e);
    return send(res, 502, { error: '42 API unavailable' });
  }
}

async function titleHolders({ userPiscines, titleHolders }: Ctx, res: ServerResponse, me: string, id: number) {
  try {
    const campusId = (await userPiscines.get(me))?.campusId;
    if (!campusId) return send(res, 404, { error: 'unknown campus' });
    return send(res, 200, { campusId, holders: await titleHolders.get(campusId, id) }, { 'Cache-Control': 'private, max-age=600' });
  } catch (e) {
    if (e instanceof FtApiError && e.status === 404) return send(res, 404, { error: 'unknown title' });
    console.error(e);
    return send(res, 502, { error: '42 API unavailable' });
  }
}

async function eventSearch({ userPiscines, campusEvents }: Ctx, res: ServerResponse, me: string, q: string) {
  if (!q) return send(res, 400, { error: 'q is missing' });
  try {
    const campusId = (await userPiscines.get(me))?.campusId;
    if (!campusId) return send(res, 404, { error: 'unknown campus' });
    const found = await campusEvents.search(campusId, q);
    if (found === 'pending') return send(res, 202, { campusId, pending: true }, { 'Retry-After': '5', 'Cache-Control': 'no-store' });
    if (found === 'failed') return send(res, 502, { error: '42 API unavailable' }, { 'Cache-Control': 'no-store' });
    return send(res, 200, { campusId, ...found }, { 'Cache-Control': 'private, max-age=60' });
  } catch (e) {
    console.error(e);
    return send(res, 502, { error: '42 API unavailable' });
  }
}

async function event({ userPiscines, campusEvents, campusCoalitions }: Ctx, res: ServerResponse, me: string, id: number, what: 'users' | 'feedbacks', count?: number) {
  try {
    if (what === 'feedbacks') return send(res, 200, { id, feedbacks: await campusEvents.feedbacks(id) }, { 'Cache-Control': 'private, max-age=300' });
    const users = await campusEvents.users(id, count);
    // Coalitions from the viewer's campus, and others' looked up behind; until all are known (the
    // campus's first load, someone from elsewhere) the answer isn't cached, so the next look gets more.
    // Nor is a list that still doesn't match intra's count.
    const campusId = (await userPiscines.get(me))?.campusId;
    const found = campusId ? await campusCoalitions.of(campusId, users.map((u) => u.login)) : null;
    const coalitions = found?.coalitions;
    return send(
      res,
      200,
      { id, users: users.map((u) => ({ ...u, coalition: coalitions?.[u.login] ?? null })) },
      { 'Cache-Control': found?.complete && (count === undefined || users.length === count) ? 'private, max-age=300' : 'no-store' },
    );
  } catch (e) {
    if (e instanceof FtApiError && e.status === 404) return send(res, 404, { error: 'unknown event' });
    console.error(e);
    return send(res, 502, { error: '42 API unavailable' });
  }
}
