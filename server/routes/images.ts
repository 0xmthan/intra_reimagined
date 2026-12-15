// Public images, by content hash: custom banners (/banners/), profile photos (/avatars/), comment images (/comment-images/)
// and announcement posters (/announcement-images/).
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Ctx } from '../http/context.ts';
import { clientIp, send } from '../http/respond.ts';
import { MIME, serveBanner, type ImageType } from '../lib/banners.ts';
import { IMAGE_DIR } from './comments.ts';
import { ANNOUNCEMENT_IMAGE_DIR } from './announcements.ts';

export async function imageRoutes(ctx: Ctx, req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
  if (url.pathname.startsWith('/banners/')) {
    await banners(ctx, req, res, url);
    return true;
  }
  if (url.pathname.startsWith('/avatars/')) {
    await avatars(ctx, req, res, url);
    return true;
  }
  if (url.pathname.startsWith(`/${ANNOUNCEMENT_IMAGE_DIR}/`)) {
    await posters(ctx, req, res, url);
    return true;
  }
  if (url.pathname.startsWith(`/${IMAGE_DIR}/`)) {
    await commentImages(ctx, req, res, url);
    return true;
  }
  return false;
}

async function banners({ db, imageLimiter }: Ctx, req: IncomingMessage, res: ServerResponse, url: URL) {
  if (!imageLimiter.take(clientIp(req))) return send(res, 429, { error: 'too many requests' }, { 'Retry-After': '60' });
  const load = async (hash: string) => {
    const row = await db?.getBannerData(hash);
    return row && row.type in MIME ? { type: row.type as ImageType, data: row.data } : undefined;
  };
  try {
    if (await serveBanner(url.pathname, res, load)) return;
  } catch (e) {
    console.error(e);
    return send(res, 503, { error: 'unavailable' });
  }
  return send(res, 404, { error: 'not found' });
}

async function avatars({ db, imageLimiter }: Ctx, req: IncomingMessage, res: ServerResponse, url: URL) {
  if (!imageLimiter.take(clientIp(req))) return send(res, 429, { error: 'too many requests' }, { 'Retry-After': '60' });
  const load = async (hash: string) => {
    const row = await db?.getAvatarData(hash);
    return row && row.type in MIME ? { type: row.type as ImageType, data: row.data } : undefined;
  };
  try {
    if (await serveBanner(url.pathname, res, load, 'avatars')) return;
  } catch (e) {
    console.error(e);
    return send(res, 503, { error: 'unavailable' });
  }
  return send(res, 404, { error: 'not found' });
}

async function posters({ db, imageLimiter }: Ctx, req: IncomingMessage, res: ServerResponse, url: URL) {
  if (!imageLimiter.take(clientIp(req))) return send(res, 429, { error: 'too many requests' }, { 'Retry-After': '60' });
  const load = async (hash: string) => {
    const row = await db?.getAnnouncementImage(hash);
    return row && row.type in MIME ? { type: row.type as ImageType, data: row.data } : undefined;
  };
  try {
    if (await serveBanner(url.pathname, res, load, ANNOUNCEMENT_IMAGE_DIR)) return;
  } catch (e) {
    console.error(e);
    return send(res, 503, { error: 'unavailable' });
  }
  return send(res, 404, { error: 'not found' });
}

async function commentImages({ comments, imageLimiter }: Ctx, req: IncomingMessage, res: ServerResponse, url: URL) {
  if (!imageLimiter.take(clientIp(req))) return send(res, 429, { error: 'too many requests' }, { 'Retry-After': '60' });
  try {
    if (comments && (await comments.serveImage(url.pathname, res))) return;
  } catch (e) {
    console.error(e);
    return send(res, 503, { error: 'unavailable' });
  }
  return send(res, 404, { error: 'not found' });
}
