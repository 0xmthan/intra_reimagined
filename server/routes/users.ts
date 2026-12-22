// One student's data, and piscine lists:
//   GET /v1/users/:login/(piscine|card|titles|evaluations|family|outstanding|logtime|logtime/days|events)
//   GET /v1/piscines/:campusId/:year/:month
import type { IncomingMessage, ServerResponse } from 'node:http';
import { guard, type Ctx } from '../http/context.ts';
import { send } from '../http/respond.ts';
import { FtApiError } from '../lib/ft-api.ts';
import { isStale } from '../services/logtime.ts';
import { MONTHS } from '../services/piscines.ts';

export async function userRoutes(ctx: Ctx, req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
  const pm = url.pathname.match(/^\/v1\/piscines\/(\d{1,6})\/(\d{4})\/([a-z]+)$/);
  const m = url.pathname.match(/^\/v1\/users\/([a-z0-9-]{1,32})\/(piscine|card|titles|evaluations|family|outstanding|logtime|logtime\/days|events)$/i);
  // 42's first piscines were in 2013; nothing can be after next year (so made-up lists aren't fetched or stored).
  const validPiscine = pm && MONTHS.includes(pm[3]) && Number(pm[2]) >= 2013 && Number(pm[2]) <= new Date().getFullYear() + 1;
  if (!m && !validPiscine) return false;

  const me = guard(ctx, req, res);
  if (!me) return true;
  if (pm) await piscineList(ctx, res, pm);
  else if (m) await user(ctx, res, me, m[1].toLowerCase(), m[2].toLowerCase());
  return true;
}

async function piscineList({ piscines }: Ctx, res: ServerResponse, pm: RegExpMatchArray) {
  try {
    const list = await piscines.get(Number(pm[1]), pm[2], pm[3]);
    return send(res, 200, list, { 'Cache-Control': 'private, max-age=3600' });
  } catch (e) {
    console.error(e);
    return send(res, 502, { error: '42 API unavailable' });
  }
}

/** `me`: the signed-in viewer (their evaluations with `login` come along; never anyone else's). */
async function user(ctx: Ctx, res: ServerResponse, me: string, login: string, what: string) {
  const { family, logtime, campusZones, userPiscines, campusEvents, outstanding, userCards, userTitles, evals } = ctx;
  try {
    if (what === 'family') return send(res, 200, await family.get(login), { 'Cache-Control': 'private, max-age=600' });
    if (what === 'logtime' || what === 'logtime/days') {
      let l;
      if (what === 'logtime') l = await logtime.get(login);
      else {
        const student = await userPiscines.get(login);
        if (!student) return send(res, 404, { error: 'unknown login' });
        l = await logtime.days(login, await campusZones.get(student.campusId));
      }
      // An outdated copy is being refreshed right now: the next load must ask again, not reuse it.
      return send(res, 200, l, { 'Cache-Control': isStale(l.syncedAt) ? 'private, no-cache' : 'private, max-age=300' });
    }
    if (what === 'events') {
      const campusId = (await userPiscines.get(login))?.campusId;
      if (!campusId) return send(res, 404, { error: 'unknown campus' });
      return send(res, 200, { campusId, events: await (login === me.toLowerCase() ? campusEvents.get(campusId) : campusEvents.subscribed(login)) }, { 'Cache-Control': 'private, max-age=600' });
    }
    if (what === 'outstanding') return send(res, 200, await outstanding.get(login), { 'Cache-Control': 'private, max-age=600' });
    if (what === 'card') {
      const card = await userCards.get(login);
      return card ? send(res, 200, card, { 'Cache-Control': 'private, max-age=300' }) : send(res, 404, { error: 'unknown login' });
    }
    if (what === 'titles') {
      const titles = await userTitles.get(login);
      return titles ? send(res, 200, { login, titles }, { 'Cache-Control': 'private, max-age=600' }) : send(res, 404, { error: 'unknown login' });
    }
    if (what === 'piscine') {
      const piscine = await userPiscines.get(login);
      if (!piscine) return send(res, 404, { error: 'unknown login' });
      // Let the browser cache it too: a piscine date doesn't change.
      return send(res, 200, piscine, { 'Cache-Control': 'private, max-age=86400' });
    }
    const { partners: _, partnerEvals: __, ...stats } = await evals.get(login); // the partner tables stay on the server
    const together = me !== login ? await evals.together(login, me) : undefined;
    // `together` depends on who's asking: another account in the same browser mustn't get this copy.
    send(res, 200, { ...stats, together }, { 'Cache-Control': 'private, max-age=600', Vary: 'Origin, Authorization' });
  } catch (e) {
    if (e instanceof FtApiError && e.status === 404) return send(res, 404, { error: 'unknown login' });
    console.error(e);
    send(res, 502, { error: '42 API unavailable' });
  }
}
