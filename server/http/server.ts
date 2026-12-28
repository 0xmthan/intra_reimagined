// The request handler: CORS, which methods each path takes, then each group of routes in turn.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { guard, type Ctx } from './context.ts';
import { clientIp, cors, send } from './respond.ts';
import { REPO, redirect, serveRelease } from '../web/releases.ts';
import { serveFriendsPage } from '../web/friends-page.ts';
import { serveLegal } from '../web/legal.ts';
import { isCommentRoute } from '../routes/comments.ts';
import { imageRoutes } from '../routes/images.ts';
import { isProfileWrite, profileRoutes } from '../routes/profile.ts';
import { friendRoutes, isFriendWrite } from '../routes/friends.ts';
import { campusRoutes } from '../routes/campus.ts';
import { userRoutes } from '../routes/users.ts';
import { isTermsWrite, termsRoutes } from '../routes/terms.ts';
import { announcementRoutes, isAdminWrite } from '../routes/announcements.ts';

/** What the extension and browsers load from us, not pages people visit: a wrong one stays a 404. */
const NOT_A_PAGE = /^\/(v1|auth|photo|banners|avatars|announcement-images|comment-images|xpi|chrome|firefox)(\/|$)|\.\w+$/;

export function createHandler(ctx: Ctx, allowedOrigins: string[]) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    cors(req, res, allowedOrigins);
    const url = new URL(req.url ?? '/', 'http://localhost');

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Max-Age': '86400',
      });
      return res.end();
    }
    // Only the banner, pins, badge, status, friends, terms, comment and admin routes take writes; everything else is read-only.
    const write = req.method === 'PUT' || req.method === 'DELETE';
    const commentRoute = isCommentRoute(url.pathname);
    if (
      req.method !== 'GET' &&
      !(commentRoute && (write || req.method === 'POST')) &&
      !isAdminWrite(url.pathname, req.method) &&
      !isTermsWrite(url.pathname, req.method) &&
      !(write && (isProfileWrite(url.pathname) || isFriendWrite(url.pathname)))
    ) {
      req.resume();
      return send(res, 405, { error: 'method not allowed' });
    }
    if (serveRelease(url.pathname, req, res)) return;
    if (serveFriendsPage(url.pathname, res)) return;
    if (serveLegal(url.pathname, res)) return;
    if (url.pathname === '/health') {
      try {
        await ctx.db?.ping();
        return send(res, 200, { ok: true });
      } catch {
        return send(res, 503, { ok: false, error: 'database unreachable' });
      }
    }

    if (url.pathname.startsWith('/auth/')) {
      if (!ctx.authLimiter.take(clientIp(req))) return send(res, 429, { error: 'too many requests' }, { 'Retry-After': '60' });
      if (await ctx.auth.handle(url, res)) return;
    }

    if (url.pathname === '/photo') {
      if (!ctx.imageLimiter.take(clientIp(req))) return send(res, 429, { error: 'too many requests' }, { 'Retry-After': '60' });
      return ctx.photos.serve(url, res);
    }

    if (await imageRoutes(ctx, req, res, url)) return;

    if (commentRoute) {
      const me = guard(ctx, req, res);
      if (!me) return;
      if (!ctx.comments) {
        req.resume();
        return send(res, 503, { error: 'comments need the database' });
      }
      return ctx.comments.handle(req, res, url.pathname, me);
    }

    if (await termsRoutes(ctx, req, res, url)) return;
    if (await announcementRoutes(ctx, req, res, url)) return;
    if (await profileRoutes(ctx, req, res, url)) return;
    if (await friendRoutes(ctx, req, res, url)) return;
    if (await campusRoutes(ctx, req, res, url)) return;
    if (await userRoutes(ctx, req, res, url)) return;
    if (req.method === 'GET' && !NOT_A_PAGE.test(url.pathname)) return redirect(res, REPO);
    send(res, 404, { error: 'not found' });
  };
}
