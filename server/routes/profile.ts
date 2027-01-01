// What students add to their profile:
//   GET /v1/users/:login/banner, PUT|DELETE /v1/me/banner  →  { url, position: { x, y, zoom } }: custom banners (lib/banners.ts)
//   PUT /v1/me/banner/position  →  move/zoom the current banner without uploading it again
//   GET /v1/users/:login/pins, PUT /v1/me/pins  →  { pins: ["Bonus Hunter 4", …] }: up to 2 pinned achievements
//   GET /v1/users/:login/ir, PUT /v1/me/ir  →  { user, hidden?, contributor?, theme?, announcementPopups?, ownThemeOnly?, intraCoalitions? }: the badge, their theme (unless you only want yours), your settings
//   GET /v1/users/:login/avatar, PUT|DELETE /v1/me/avatar  →  { url: "/avatars/<sha256>.<ext>" | null }: custom profile photo
//   GET /v1/users/:login/status, PUT|DELETE /v1/me/status  →  { status: { emoji, text, expiresAt } | null } (lib/status.ts)
//   GET /v1/users/:login/profile?fields=banner,avatar,status,pins,ir,titles,piscine  →  several of the above in one
//     request: { banner: <as /banner>, avatar: <as /avatar>, … }, only the fields asked for. Never waits on 42: a field
//     that isn't known yet (titles, piscine) is left out, and the extension asks its own route for it.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { guard, type Ctx } from '../http/context.ts';
import { send } from '../http/respond.ts';
import { BannerError, DEFAULT_POSITION, MAX_BYTES, MIME, bannerPath, dimensions, parsePosition, processUpload, readBody, sniff, type ImageType } from '../lib/banners.ts';
import { StatusError, parseStatus } from '../lib/status.ts';

// Profile photos: smaller files than banners, and roughly square (they're shown in a circle).
const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
const AVATAR_MIN_SIDE = 128;
const AVATAR_MAX_RATIO = 2;

// Theme choices the extension offers (src/theme/theme.ts MODES / ACCENTS).
const MODES = ['dark', 'light'];
const ACCENTS = ['default', 'green', 'coalition'];

/** The paths here that take PUT / DELETE. */
export const isProfileWrite = (path: string) =>
  path === '/v1/me/banner' || path === '/v1/me/banner/position' || path === '/v1/me/avatar' || path === '/v1/me/pins' || path === '/v1/me/ir' || path === '/v1/me/status';

export async function profileRoutes(ctx: Ctx, req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
  const pm = url.pathname.match(/^\/v1\/users\/([a-z0-9-]{1,32})\/profile$/i);
  if (pm) {
    await profile(ctx, req, res, url, pm[1].toLowerCase());
    return true;
  }
  const bm = url.pathname.match(/^\/v1\/users\/([a-z0-9-]{1,32})\/banner$/i);
  if (bm || url.pathname === '/v1/me/banner') {
    await banner(ctx, req, res, url, bm?.[1]);
    return true;
  }
  if (url.pathname === '/v1/me/banner/position') {
    await bannerPosition(ctx, req, res);
    return true;
  }
  const am = url.pathname.match(/^\/v1\/users\/([a-z0-9-]{1,32})\/avatar$/i);
  if (am || url.pathname === '/v1/me/avatar') {
    await avatar(ctx, req, res, am?.[1]);
    return true;
  }
  const pinsOf = url.pathname.match(/^\/v1\/users\/([a-z0-9-]{1,32})\/pins$/i);
  if (pinsOf || url.pathname === '/v1/me/pins') {
    await pins(ctx, req, res, pinsOf?.[1]);
    return true;
  }
  const statusOf = url.pathname.match(/^\/v1\/users\/([a-z0-9-]{1,32})\/status$/i);
  if (statusOf || url.pathname === '/v1/me/status') {
    await status(ctx, req, res, statusOf?.[1]);
    return true;
  }
  const irOf = url.pathname.match(/^\/v1\/users\/([a-z0-9-]{1,32})\/ir$/i);
  if (irOf || url.pathname === '/v1/me/ir') {
    await ir(ctx, req, res, irOf?.[1]);
    return true;
  }
  return false;
}

/** A body that failed BannerError's checks may be unread (too big): answer, then drop the connection instead of draining it. */
function rejectBody(req: IncomingMessage, res: ServerResponse, e: BannerError) {
  res.on('finish', () => req.socket.destroy());
  return send(res, e.status, { error: e.message }, { Connection: 'close' });
}

// ---------- what each GET answers, shared by its own route and /profile ----------

type DbOf = NonNullable<Ctx['db']>;

async function bannerOf(db: DbOf, login: string) {
  const b = await db.getBannerOf(login);
  const path = b && b.type in MIME ? bannerPath(b.hash, b.type as ImageType) : null;
  const position = b && path ? (parsePosition(b.x, b.y, b.zoom) ?? DEFAULT_POSITION) : null;
  return { url: path, position };
}

async function avatarOf(db: DbOf, login: string) {
  const a = await db.getAvatarOf(login);
  return { url: a && a.type in MIME ? bannerPath(a.hash, a.type as ImageType, 'avatars') : null };
}

const pinsOf = async (db: DbOf, login: string) => ({ pins: await db.getPins(login) });
const statusOf = async (db: DbOf, login: string) => ({ status: (await db.getStatus(login)) ?? null });

/** The badge and theme; you (`me`) also get your own settings. */
async function irOf({ contributors }: Ctx, db: DbOf, login: string, me: string) {
  const [row, viewer] = await Promise.all([db.getIrUser(login), login === me ? undefined : db.getIrUser(me)]);
  // Someone who hid it still sees their own state (for the settings toggle).
  const theme = row && { mode: row.mode ?? 'dark', accent: row.accent ?? 'default' };
  const contributor = (await contributors.has(login)) || undefined;
  return login === me
    ? { user: true, hidden: row?.hidden ?? false, announcementPopups: row?.announcementPopups ?? true, ownThemeOnly: row?.ownThemeOnly ?? false, intraCoalitions: row?.intraCoalitions ?? false, contributor, theme: { ...(theme ?? { mode: 'dark', accent: 'default' }), share: row?.shareTheme ?? true, saved: !!row?.mode || !!row?.accent } }
    : { user: !!row && !row.hidden, contributor: row && !row.hidden ? contributor : undefined, theme: !viewer?.ownThemeOnly && row?.shareTheme && (row.mode || row.accent) ? theme : undefined };
}

/** The fields /profile can answer, each without waiting on 42 (undefined = not known yet: ask its own route). */
const PARTS = {
  banner: (ctx: Ctx, db: DbOf, login: string) => bannerOf(db, login),
  avatar: (ctx: Ctx, db: DbOf, login: string) => avatarOf(db, login),
  status: (ctx: Ctx, db: DbOf, login: string) => statusOf(db, login),
  pins: (ctx: Ctx, db: DbOf, login: string) => pinsOf(db, login),
  ir: (ctx: Ctx, db: DbOf, login: string, me: string) => irOf(ctx, db, login, me),
  titles: async (ctx: Ctx, db: DbOf, login: string) => {
    const titles = await ctx.userTitles.peek(login);
    return titles ? { login, titles } : undefined;
  },
  piscine: async (ctx: Ctx, db: DbOf, login: string) => (await ctx.userPiscines.peek(login)) ?? undefined,
} satisfies Record<string, (ctx: Ctx, db: DbOf, login: string, me: string) => Promise<unknown>>;
type Part = keyof typeof PARTS;
const isPart = (f: string): f is Part => Object.hasOwn(PARTS, f);

/** GET /v1/users/:login/profile?fields=…: the fields asked for, all at once; a failing or unknown one is left out. */
async function profile(ctx: Ctx, req: IncomingMessage, res: ServerResponse, url: URL, login: string) {
  const me = guard(ctx, req, res);
  if (!me) return;
  if (!ctx.db) return send(res, 503, { error: 'profiles need the database' });
  const fields = [...new Set((url.searchParams.get('fields') ?? '').split(','))].filter(isPart);
  if (!fields.length) return send(res, 400, { error: `fields: some of ${Object.keys(PARTS).join(', ')}` });
  const db = ctx.db;
  const parts = await Promise.all(
    fields.map((f) =>
      PARTS[f](ctx, db, login, me).then(
        (v) => [f, v] as const,
        (e) => (console.error('profile part', f, login, e), [f, undefined] as const),
      ),
    ),
  );
  const body = Object.fromEntries(parts.filter(([, v]) => v !== undefined));
  // no-cache: banners and statuses must show right away; Vary: `ir` depends on who's asking.
  return send(res, 200, body, { 'Cache-Control': 'private, no-cache', Vary: 'Origin, Authorization' });
}

/** `of`: the login in /v1/users/:login/banner; undefined for /v1/me/banner. */
async function banner(ctx: Ctx, req: IncomingMessage, res: ServerResponse, url: URL, of: string | undefined) {
  const { db, uploadLimiter } = ctx;
  const me = guard(ctx, req, res);
  if (!me) return;
  if (!db) {
    req.resume();
    return send(res, 503, { error: 'banners need the database' });
  }
  try {
    // no-cache: a changed banner must show right away (the image itself is cached forever by hash).
    if (of) return send(res, 200, await bannerOf(db, of.toLowerCase()), { 'Cache-Control': 'private, no-cache' });
    if (req.method === 'GET') return send(res, 405, { error: 'method not allowed' });
    if (!uploadLimiter.take(me)) {
      req.resume();
      return send(res, 429, { error: 'Too many banner changes; try again in an hour.' }, { 'Retry-After': '3600' });
    }
    if (req.method === 'DELETE') {
      await db.deleteBanner(me);
      return send(res, 200, { url: null });
    }
    // Optional ?x=&y=&zoom= with the upload: where it sits in the header (centered otherwise).
    const q = url.searchParams;
    const position = q.has('x') ? parsePosition(q.get('x'), q.get('y'), q.get('zoom')) : DEFAULT_POSITION;
    if (!position) {
      req.resume();
      return send(res, 400, { error: 'position: x and y 0–100, zoom 1–4' });
    }
    const img = processUpload(await readBody(req, MAX_BYTES));
    await db.saveBanner(me, img.hash, img.type, img.data, position);
    return send(res, 200, { url: bannerPath(img.hash, img.type), position });
  } catch (e) {
    if (e instanceof BannerError) return rejectBody(req, res, e);
    console.error(e);
    return send(res, 500, { error: 'could not save the banner' });
  }
}

/** PUT /v1/me/banner/position { x, y, zoom }: repositions the current banner (no upload, so not on the upload limit). */
async function bannerPosition(ctx: Ctx, req: IncomingMessage, res: ServerResponse) {
  const { db, statusLimiter } = ctx;
  const me = guard(ctx, req, res);
  if (!me) return;
  if (!db || req.method !== 'PUT') {
    req.resume();
    return db ? send(res, 405, { error: 'method not allowed' }) : send(res, 503, { error: 'banners need the database' });
  }
  // Shares the small-edits limit with statuses (30 per 10 minutes).
  if (!statusLimiter.take(me)) {
    req.resume();
    return send(res, 429, { error: 'Too many changes; try again in a few minutes.' }, { 'Retry-After': '600' });
  }
  try {
    let body: { x?: unknown; y?: unknown; zoom?: unknown };
    try {
      body = JSON.parse((await readBody(req, 256)).toString('utf8')) ?? {};
    } catch (e) {
      if (e instanceof BannerError) throw e;
      return send(res, 400, { error: 'expected JSON' });
    }
    const position = parsePosition(body.x, body.y, body.zoom);
    if (!position) return send(res, 400, { error: 'position: x and y 0–100, zoom 1–4' });
    if (!(await db.moveBanner(me, position))) return send(res, 404, { error: 'No custom banner to move.' });
    return send(res, 200, { position });
  } catch (e) {
    if (e instanceof BannerError) return rejectBody(req, res, e);
    console.error(e);
    return send(res, 500, { error: 'could not move the banner' });
  }
}

/** `of`: the login in /v1/users/:login/avatar; undefined for /v1/me/avatar. Same checks as banners. */
async function avatar(ctx: Ctx, req: IncomingMessage, res: ServerResponse, of: string | undefined) {
  const { db, uploadLimiter } = ctx;
  const me = guard(ctx, req, res);
  if (!me) return;
  if (!db) {
    req.resume();
    return send(res, 503, { error: 'profile photos need the database' });
  }
  try {
    if (of) return send(res, 200, await avatarOf(db, of.toLowerCase()), { 'Cache-Control': 'private, no-cache' });
    if (req.method === 'GET') return send(res, 405, { error: 'method not allowed' });
    if (!uploadLimiter.take(me)) {
      req.resume();
      return send(res, 429, { error: 'Too many photo changes; try again in an hour.' }, { 'Retry-After': '3600' });
    }
    if (req.method === 'DELETE') {
      req.resume();
      await db.deleteAvatar(me);
      return send(res, 200, { url: null });
    }
    const raw = await readBody(req, AVATAR_MAX_BYTES);
    const type = sniff(raw);
    if (type) {
      const { width, height } = dimensions(type, raw);
      if (width && height && Math.max(width, height) / Math.min(width, height) > AVATAR_MAX_RATIO)
        throw new BannerError(422, `Too narrow: ${width}×${height}. Use a roughly square image.`);
    }
    const img = processUpload(raw, { width: AVATAR_MIN_SIDE, height: AVATAR_MIN_SIDE });
    await db.saveAvatar(me, img.hash, img.type, img.data);
    return send(res, 200, { url: bannerPath(img.hash, img.type, 'avatars') });
  } catch (e) {
    if (e instanceof BannerError) return rejectBody(req, res, e);
    console.error(e);
    return send(res, 500, { error: 'could not save the photo' });
  }
}

async function pins(ctx: Ctx, req: IncomingMessage, res: ServerResponse, of: string | undefined) {
  const { db } = ctx;
  const me = guard(ctx, req, res);
  if (!me) return;
  if (!db) {
    req.resume();
    return send(res, 503, { error: 'pins need the database' });
  }
  try {
    if (of) return send(res, 200, await pinsOf(db, of.toLowerCase()), { 'Cache-Control': 'private, no-cache' });
    if (req.method !== 'PUT') {
      req.resume();
      return send(res, 405, { error: 'method not allowed' });
    }
    let body: unknown;
    try {
      body = JSON.parse((await readBody(req, 2048)).toString('utf8'));
    } catch (e) {
      if (e instanceof BannerError) throw e; // too big: answered 413 below, and the connection closed
      return send(res, 400, { error: 'expected JSON' });
    }
    const pins = (body as { pins?: unknown })?.pins;
    // Names of achievements, as intra shows them: short plain text, at most two, no duplicates.
    if (!Array.isArray(pins) || pins.length > 2 || !pins.every((p) => typeof p === 'string' && p.trim() && p.length <= 100 && !/[<>]/.test(p))) {
      return send(res, 400, { error: 'pins: up to 2 achievement names' });
    }
    const clean = [...new Set(pins.map((p: string) => p.trim()))];
    await db.savePins(me, clean);
    return send(res, 200, { pins: clean });
  } catch (e) {
    if (e instanceof BannerError) return rejectBody(req, res, e);
    console.error(e);
    return send(res, 500, { error: 'could not save pins' });
  }
}

async function ir(ctx: Ctx, req: IncomingMessage, res: ServerResponse, of: string | undefined) {
  const { db } = ctx;
  const me = guard(ctx, req, res);
  if (!me) return;
  if (!db) {
    req.resume();
    return send(res, 503, { error: 'the badge needs the database' });
  }
  try {
    if (of) return send(res, 200, await irOf(ctx, db, of.toLowerCase(), me), { 'Cache-Control': 'private, max-age=600' });
    if (req.method !== 'PUT') {
      req.resume();
      return send(res, 405, { error: 'method not allowed' });
    }
    let body: unknown;
    try {
      body = JSON.parse((await readBody(req, 256)).toString('utf8'));
    } catch (e) {
      if (e instanceof BannerError) throw e; // too big: answered 413 below, and the connection closed
      return send(res, 400, { error: 'expected JSON' });
    }
    const b = (body ?? {}) as { hidden?: unknown; mode?: unknown; accent?: unknown; shareTheme?: unknown; announcementPopups?: unknown; ownThemeOnly?: unknown; intraCoalitions?: unknown };
    if (b.hidden !== undefined && typeof b.hidden !== 'boolean') return send(res, 400, { error: 'hidden: true or false' });
    if (b.mode !== undefined && !MODES.includes(b.mode as string)) return send(res, 400, { error: `mode: ${MODES.join(' or ')}` });
    if (b.accent !== undefined && !ACCENTS.includes(b.accent as string)) return send(res, 400, { error: `accent: ${ACCENTS.join(' or ')}` });
    if (b.shareTheme !== undefined && typeof b.shareTheme !== 'boolean') return send(res, 400, { error: 'shareTheme: true or false' });
    if (b.announcementPopups !== undefined && typeof b.announcementPopups !== 'boolean') return send(res, 400, { error: 'announcementPopups: true or false' });
    if (b.ownThemeOnly !== undefined && typeof b.ownThemeOnly !== 'boolean') return send(res, 400, { error: 'ownThemeOnly: true or false' });
    if (b.intraCoalitions !== undefined && typeof b.intraCoalitions !== 'boolean') return send(res, 400, { error: 'intraCoalitions: true or false' });
    if (b.hidden === undefined && b.mode === undefined && b.accent === undefined && b.shareTheme === undefined && b.announcementPopups === undefined && b.ownThemeOnly === undefined && b.intraCoalitions === undefined)
      return send(res, 400, { error: 'nothing to save' });
    if (typeof b.hidden === 'boolean') await db.setIrHidden(me, b.hidden);
    if (typeof b.announcementPopups === 'boolean') await db.setAnnouncementPopups(me, b.announcementPopups);
    if (typeof b.ownThemeOnly === 'boolean') await db.setOwnThemeOnly(me, b.ownThemeOnly);
    if (typeof b.intraCoalitions === 'boolean') await db.setIntraCoalitions(me, b.intraCoalitions);
    if (b.mode !== undefined || b.accent !== undefined || b.shareTheme !== undefined)
      await db.setIrTheme(me, { mode: b.mode as string | undefined, accent: b.accent as string | undefined, shareTheme: b.shareTheme as boolean | undefined });
    return send(res, 200, { user: true });
  } catch (e) {
    if (e instanceof BannerError) return rejectBody(req, res, e);
    console.error(e);
    return send(res, 500, { error: 'could not save' });
  }
}

async function status(ctx: Ctx, req: IncomingMessage, res: ServerResponse, of: string | undefined) {
  const { db, statusLimiter } = ctx;
  const me = guard(ctx, req, res);
  if (!me) return;
  if (!db) {
    req.resume();
    return send(res, 503, { error: 'statuses need the database' });
  }
  try {
    // no-cache: a status someone just changed must show right away.
    if (of) return send(res, 200, await statusOf(db, of.toLowerCase()), { 'Cache-Control': 'private, no-cache' });
    if (req.method === 'GET') return send(res, 200, await statusOf(db, me), { 'Cache-Control': 'private, no-cache' });
    if (!statusLimiter.take(me)) {
      req.resume();
      return send(res, 429, { error: 'Too many status changes; try again in a few minutes.' }, { 'Retry-After': '600' });
    }
    if (req.method === 'DELETE') {
      req.resume();
      await db.deleteStatus(me);
      return send(res, 200, { status: null });
    }
    let body: unknown;
    try {
      body = JSON.parse((await readBody(req, 1024)).toString('utf8'));
    } catch (e) {
      if (e instanceof BannerError) throw e;
      return send(res, 400, { error: 'expected JSON' });
    }
    const s = parseStatus(body);
    await db.saveStatus(me, s);
    return send(res, 200, { status: s });
  } catch (e) {
    if (e instanceof StatusError) return send(res, 400, { error: e.message });
    if (e instanceof BannerError) return rejectBody(req, res, e);
    console.error(e);
    return send(res, 500, { error: 'could not save the status' });
  }
}
