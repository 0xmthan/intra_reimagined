// Our own announcements (lib/announcements.ts), published from the extension's admin panel:
//   GET    /v1/announcements              →  { admin, popups, announcements }: the ones running now that are for you,
//                                            and whether you want the important ones as popups (PUT /v1/me/ir)
//   GET    /v1/admin                      →  { campusId, coalitions: [{ name, color, piscine?, members }] | null, announcements }:
//                                            what the panel needs; coalitions null while they're being loaded
//   POST   /v1/admin/images               ←  raw image bytes; → { image: <sha256>, url }
//   POST   /v1/admin/announcements        ←  see parseAnnouncement; → { id }
//   DELETE /v1/admin/announcements/:id    →  { ok: true }
// /v1/admin is for ADMIN_LOGINS only. Who an announcement was sent to is never told to anyone else.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { guard, type Ctx } from '../http/context.ts';
import { send } from '../http/respond.ts';
import { AnnouncementError, isFor, parseAnnouncement, type Announcement } from '../lib/announcements.ts';
import { BannerError, MAX_BYTES, bannerPath, processUpload, readBody, type ImageType } from '../lib/banners.ts';

export const ANNOUNCEMENT_IMAGE_DIR = 'announcement-images';
const RECENT = 50;

export const isAdminWrite = (path: string, method = '') =>
  method === 'POST' ? path === '/v1/admin/images' || path === '/v1/admin/announcements' : method === 'DELETE' && /^\/v1\/admin\/announcements\/\d{1,9}$/.test(path);

const shown = (a: Announcement) => ({
  id: a.id,
  source: a.source,
  sourceName: a.sourceName,
  title: a.title,
  body: a.body,
  image: a.image && a.imageType ? bannerPath(a.image, a.imageType as ImageType, ANNOUNCEMENT_IMAGE_DIR) : null,
  eventId: a.eventId,
  link: a.link,
  buttonText: a.buttonText,
  important: a.important,
  startsAt: a.startsAt.getTime(),
  endsAt: a.endsAt.getTime(),
});

export async function announcementRoutes(ctx: Ctx, req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
  const path = url.pathname;
  const admin = path === '/v1/admin' || path.startsWith('/v1/admin/');
  if (path !== '/v1/announcements' && !admin) return false;
  const me = guard(ctx, req, res);
  if (!me) return true;
  if (admin && !ctx.admins.has(me)) {
    req.resume();
    send(res, 403, { error: 'Only admins can do that.' });
    return true;
  }
  if (!ctx.db) {
    req.resume();
    send(res, 503, { error: 'announcements need the database' });
    return true;
  }
  try {
    if (admin) await panel(ctx, ctx.db, req, res, path, me);
    else await mine(ctx, ctx.db, res, me);
  } catch (e) {
    if (e instanceof AnnouncementError) send(res, 400, { error: e.message });
    else if (e instanceof BannerError) {
      res.on('finish', () => req.socket.destroy()); // the rest of the body may be unread
      send(res, e.status, { error: e.message }, { Connection: 'close' });
    } else {
      console.error(e);
      send(res, 500, { error: "Something went wrong. Try again." });
    }
  }
  return true;
}

/** undefined when 42 can't tell right now. */
const campusOf = async (ctx: Ctx, login: string) => {
  try {
    return (await ctx.userPiscines.get(login))?.campusId ?? undefined;
  } catch (e) {
    console.error(e);
    return undefined;
  }
};

async function mine(ctx: Ctx, db: NonNullable<Ctx['db']>, res: ServerResponse, me: string) {
  const [running, prefs] = await Promise.all([db.getRunningAnnouncements(), db.getIrUser(me)]);
  const campusId = running.some((a) => a.campusId !== null) ? await campusOf(ctx, me) : undefined;
  const coalition =
    campusId !== undefined && running.some((a) => a.audience === 'coalition' && a.campusId === campusId)
      ? (await ctx.campusCoalitions.of(campusId, [me]))?.coalitions[me]?.name
      : undefined;
  const list = running.filter((a) => isFor(a, { login: me, campusId, coalition }));
  send(res, 200, { admin: ctx.admins.has(me), popups: prefs?.announcementPopups ?? true, announcements: list.map(shown) }, { 'Cache-Control': 'private, no-cache' });
}

async function panel(ctx: Ctx, db: NonNullable<Ctx['db']>, req: IncomingMessage, res: ServerResponse, path: string, me: string) {
  if (path === '/v1/admin' && req.method === 'GET') {
    const campusId = await campusOf(ctx, me);
    const [coalitions, recent] = await Promise.all([campusId === undefined ? null : ctx.campusCoalitions.list(campusId), db.getRecentAnnouncements(RECENT)]);
    const announcements = recent.map((a) => ({
      ...shown(a),
      author: a.author,
      audience: a.audience,
      allCampuses: a.campusId === null,
      logins: a.logins,
      coalition: a.coalition,
    }));
    return send(res, 200, { campusId: campusId ?? null, coalitions, announcements }, { 'Cache-Control': 'no-store' });
  }
  if (path === '/v1/admin/images' && req.method === 'POST') {
    const img = processUpload(await readBody(req, MAX_BYTES), { width: 200, height: 100 });
    await db.saveAnnouncementImage(img.hash, img.type, img.data);
    return send(res, 200, { image: img.hash, url: bannerPath(img.hash, img.type, ANNOUNCEMENT_IMAGE_DIR) });
  }
  if (path === '/v1/admin/announcements' && req.method === 'POST') {
    const raw = (await readBody(req, 256 * 1024)).toString('utf8');
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      throw new AnnouncementError('expected JSON');
    }
    const a = parseAnnouncement(body, (await campusOf(ctx, me)) ?? null);
    if (a.image && !(await db.getAnnouncementImage(a.image))) throw new AnnouncementError('The poster is gone. Pick it again.');
    return send(res, 200, { id: await db.addAnnouncement(me, a) });
  }
  const del = path.match(/^\/v1\/admin\/announcements\/(\d{1,9})$/);
  if (del && req.method === 'DELETE') {
    req.resume();
    await db.deleteAnnouncement(Number(del[1]));
    return send(res, 200, { ok: true });
  }
  req.resume();
  return send(res, 404, { error: 'not found' });
}
