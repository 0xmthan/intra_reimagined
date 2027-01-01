// Everything the routes share: the store, the 42 API, rate limiters and services (built in index.ts).
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Auth } from './auth.ts';
import type { Db } from '../db/db.ts';
import type { FtApi } from '../lib/ft-api.ts';
import type { Budget, RateLimiter } from '../lib/rate-limit.ts';
import { TtlCache } from '../lib/cache.ts';
import type { UserPiscines } from '../services/user-piscines.ts';
import type { PiscineService } from '../services/piscines.ts';
import type { EvalService } from '../services/evals.ts';
import type { LogtimeService } from '../services/logtime.ts';
import type { FriendStatsService } from '../services/friend-stats.ts';
import type { OutstandingService } from '../services/outstanding.ts';
import type { FamilyService } from '../services/family.ts';
import type { CampusMembers } from '../services/campus.ts';
import type { CampusZones } from '../services/campus-zones.ts';
import type { UserCards } from '../services/cards.ts';
import type { TitleHolders, UserTitles } from '../services/titles.ts';
import type { CampusMilestones } from '../services/milestones.ts';
import type { CampusTournaments } from '../services/tournament.ts';
import type { CampusEvents } from '../services/events.ts';
import type { Contributors } from '../services/contributors.ts';
import type { CampusCoalitions } from '../services/coalitions.ts';
import type { CampusTitles } from '../services/campus-titles.ts';
import type { CampusShops } from '../services/products.ts';
import type { CommentService } from '../routes/comments.ts';
import type { PhotoProxy } from '../routes/photo.ts';
import { DAY, send } from './respond.ts';

export interface Ctx {
  api: FtApi;
  db: Db | undefined;
  auth: Auth;
  /** ADMIN_LOGINS: they publish announcements and can delete anyone's comment. */
  admins: ReadonlySet<string>;
  /** per signed-in login: 60 requests / minute */
  limiter: RateLimiter;
  /** per client IP, for the login routes */
  authLimiter: RateLimiter;
  /** per login: event searches (one per pause in typing, so apart from `limiter`) */
  searchLimiter: RateLimiter;
  /** per login: banner changes per hour */
  uploadLimiter: RateLimiter;
  /** per login: status changes (set or clear) */
  statusLimiter: RateLimiter;
  /** per client IP, for /banners/ images */
  imageLimiter: RateLimiter;
  /** The friends panel's share of 42's requests (see index.ts). */
  friendsBudget: Budget;
  userPiscines: UserPiscines;
  piscines: PiscineService;
  evals: EvalService;
  logtime: LogtimeService;
  friendStats: FriendStatsService;
  outstanding: OutstandingService;
  family: FamilyService;
  campusMembers: CampusMembers;
  campusZones: CampusZones;
  userCards: UserCards;
  userTitles: UserTitles;
  titleHolders: TitleHolders;
  campusTitles: CampusTitles;
  campusMilestones: CampusMilestones;
  campusTournaments: CampusTournaments;
  campusEvents: CampusEvents;
  contributors: Contributors;
  campusCoalitions: CampusCoalitions;
  campusShops: CampusShops;
  comments: CommentService | undefined;
  photos: PhotoProxy;
  signedIn(req: IncomingMessage): string | undefined;
}

/** The request's login, remembered for the badge as an Intra Reimagined user (at most hourly per login). */
export function signedInWith(auth: Auth, db: Db | undefined) {
  const seen = new TtlCache<true>(10_000);
  return (req: IncomingMessage): string | undefined => {
    const me = auth.verify(req);
    // Asking about the terms isn't using the extension yet: nothing is kept until they're accepted.
    if (me && db && !req.url?.startsWith('/v1/me/terms') && !seen.get(me)) {
      seen.set(me, true, DAY / 24);
      db.touchIrUser(me).catch((e) => console.error(e));
    }
    return me;
  };
}

/** The signed-in login under the rate limit (`limiter` unless another is given); otherwise answers 401 / 429 (leaving any body unread) and returns undefined. */
export function guard(ctx: Ctx, req: IncomingMessage, res: ServerResponse, limiter = ctx.limiter): string | undefined {
  const me = ctx.signedIn(req);
  if (!me) {
    req.resume();
    send(res, 401, { error: 'login with 42 required' });
    return undefined;
  }
  if (!limiter.take(me)) {
    req.resume();
    send(res, 429, { error: 'too many requests' }, { 'Retry-After': '60' });
    return undefined;
  }
  return me;
}
