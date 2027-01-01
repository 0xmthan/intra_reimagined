// Intra Reimagined API: a small, dependency-free server between the extension and 42's API.
// The extension never sees the 42 app secret; it only gets the few fields it shows.
//
//   GET /v1/users/:login/piscine      →  { login, month: "november", year: "2025" }
//   GET /v1/users/:login/card         →  { login, name, image, location, groups, level }: the hover card, when intra refuses it (cards.ts)
//   GET /v1/users/:login/titles       →  { login, titles: [{ id, name: "%login, …", selected }] } (titles.ts)
//   GET /v1/titles                    →  { campusId, titles: [{ id, name, count }], progress? }: every title at the viewer's campus;
//                                     progress (0–99) while they're being gathered (campus-titles.ts)
//   GET /v1/titles/:id/holders        →  { campusId, holders: [{ login, name, image }] }: who has it at the viewer's campus
//   GET /v1/users/:login/evaluations  →  { login, total, failed, outstanding, refreshedAt,
//                                         together?: { with, youEvaluatedThem, theyEvaluatedYou,
//                                           evals: [{ project, slug, at, you, team, scaleTeam }] } }:
//                                         together = you (the signed-in viewer) and them, on someone else's profile
//   GET /v1/users/:login/logtime      →  { login, sessions: [[startMs, endMs|null], …], syncedAt }: all-time logtime (logtime.ts),
//                                     for extensions up to 1.0.4
//   GET /v1/users/:login/logtime/days →  { login, timeZone, today, days: { "2026-12-21": seconds, … }, syncedAt }: the same per day,
//                                     in their campus's time zone; days without logtime are left out
//   GET /v1/users/:login/events       →  { campusId, events: [{ id, name, kind, location, begin, end, subscribers, max }] }: every event at your campus;
//                                     for someone else, only the ones they subscribed to (events.ts)
//   GET /v1/events/search?q=<words>   →  { campusId, total, events: [{ …as above, nameHits: [[start, end], …], snippet: { text, hits } | null }] }:
//                                     the viewer's campus's events, past ones too, by name then description, best 50 first
//                                     (lib/event-search.ts); 202 { pending: true } while a campus's first load runs
//   GET /v1/events/:id/users          →  { id, users: [{ login, name, image, coalition: { name, color, piscine? } | null }] }:
//                                     who's subscribed to an event, with their coalition (coalitions.ts);
//                                     ?count=<intra's count> refetches a cached list that doesn't match
//   GET /v1/events/:id/feedbacks      →  { id, feedbacks: [{ login, rating, comment, at, details: { kind: 0–4 } }] }: its feedback
//   GET /v1/users/:login/outstanding  →  { login, projects: { "<slug>": n }, givers: { "<slug>": [login…] }, refreshedAt }:
//                                         outstanding flags they got, and who gave them (newest first)
//   GET /v1/users/:login/family       →  patronage family tree: ancestors and descendants (family.ts)
//   GET /v1/patronages                →  every patronage family at the viewer's campus (family.ts)
//   GET /v1/milestones                →  { campusId, refreshedAt, students: [{ login, image, milestone, transcended, piscine, alumni, alumnizedAt, curriculum, kickoff, pool, level, ir? }], anon?, irTotal? }:
//                                     the viewer's campus's active (not blackholed) students by milestone (milestones.ts);
//                                     202 { campusId, pending: true } while a campus's first load runs (Retry-After: 30);
//                                     502 with Retry-After if it failed (tried again after 5 minutes)
//   GET /v1/milestones/users          →  { refreshedAt, students, anon, irTotal, partial }: the same, but only who uses the extension, at
//                                     every campus; partial: some campus's first load isn't done yet
//   GET /v1/coalitions                →  { campusId, blocId, start, refreshedAt, coalitions: [{ id, name, slug, color, image, cover, score, members, master }],
//                                     people: [{ login, name, image, photo?, coalition }], reasons, points: [[person, coalition, value, kind, reason, at]] }:
//                                     the running coalition tournament at the viewer's campus, every point of it, newest first (tournament.ts);
//                                     202 and 502 as for milestones; { campusId, none: true } if the campus has no coalitions
//   GET /v1/shops                     →  { refreshedAt, campuses: [{ id, name, country, products: [{ id, name, description, price, image }] }] }:
//                                     every other campus's shop, by campus id (products.ts); 202 { pending: true } before the first pass
//   GET /v1/piscines/:campusId/:year/:month  →  { campusId, year, month, students: [{ login, name, image, active }] }
//   GET /health                       →  { ok: true }
//   GET /auth/start, /auth/callback   →  login with 42 (auth.ts); every /v1 route needs its Bearer token
//   GET /v1/users/:login/banner, PUT|DELETE /v1/me/banner, GET /banners/<hash>.<ext>  →  custom banners (lib/banners.ts)
//   PUT /v1/me/banner/position  →  { x, y, zoom }: where the banner sits in the header (Twitter-style crop)
//   GET /v1/users/:login/avatar, PUT|DELETE /v1/me/avatar, GET /avatars/<hash>.<ext>  →  custom profile photos
//   GET /v1/users/:login/pins, PUT /v1/me/pins  →  { pins: ["Bonus Hunter 4", …] }: up to 2 pinned achievements
//   GET /v1/users/:login/status, PUT|DELETE /v1/me/status  →  { status: { emoji, text, expiresAt } | null }:
//                                     a short status shown above their photo (lib/status.ts)
//   GET /v1/users/:login/ir, PUT /v1/me/ir  →  { user, hidden?, contributor?, theme?, announcementPopups?, ownThemeOnly?, intraCoalitions? }: are they an Intra Reimagined
//     user (badge; gold if they're a contributor), and their theme (yours always; someone else's only if they share it)
//   GET /v1/contributors              →  { contributors: [{ github, avatar, commits, intra? }] }: who built the
//                                     extension, from GitHub + contributors.json (contributors.ts)
//   GET /v1/me/friends, PUT|DELETE /v1/me/friends/:login  →  { friends: [{ login, addedAt }] }: your private
//                                     friends list (one-way: adding someone sends them nothing, and only you see it)
//   GET /v1/me/friends/stats?week=<ms>  →  { friends: { login: { name, image, photo, seat, level, wallet,
//                                     evalPoints, at, hours?: { week, total, at, last? } } } }: the friends panel's stats
//                                     (last: ms when last logged in on campus)
//   GET|POST /v1/projects/:slug/comments, PUT|DELETE /v1/comments/:id[/helpful], POST /v1/comment-images,
//     GET /comment-images/<hash>.<ext>  →  student comments under project pages (comments.ts)
//   GET /v1/announcements, GET /v1/admin, POST /v1/admin/(images|announcements), DELETE /v1/admin/announcements/:id,
//     GET /announcement-images/<hash>.<ext>  →  our own announcements and the admin panel (announcements.ts)
//   GET any other page                →  our GitHub page
//   GET /install                      →  the browser's store page, or our install page until there is one (releases.ts)
//   GET /versions.json                →  the newest and the oldest allowed version for each browser (releases.ts)
//   GET /updates.json, /xpi/<file>, /chrome/<file>  →  extension installs and updates (releases.ts)
//   GET, PUT /v1/me/terms              →  whether you agreed to the current terms, and agreeing (terms.ts)
//   GET /privacy, /terms              →  the legal pages (legal.ts)
//   GET /friends                      →  your friends list on the web, for phones (friends-page.ts)
//
// Piscines never change: memory → Postgres (DATABASE_URL, optional) → 42 API, saved on the way back.
//
// Layout: index.ts starts everything; http/ handles requests (server.ts dispatches to routes/);
// routes/ answers them; services/ fetch and keep 42 data; db/ is the Postgres store; lib/ has
// shared helpers; web/ serves pages and extension downloads.
// Run: node index.ts (Node 23.6+ runs TypeScript directly), or docker compose up. Config: .env.example.
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { FtApi } from './lib/ft-api.ts';
import { Budget, RateLimiter } from './lib/rate-limit.ts';
import { Db } from './db/db.ts';
import { Auth } from './http/auth.ts';
import { signedInWith, type Ctx } from './http/context.ts';
import { chat } from './chat/index.ts';
import { clientIp, send } from './http/respond.ts';
import { createHandler } from './http/server.ts';
import { UserPiscines } from './services/user-piscines.ts';
import { EvalService } from './services/evals.ts';
import { LogtimeService } from './services/logtime.ts';
import { FriendStatsService } from './services/friend-stats.ts';
import { PiscineService } from './services/piscines.ts';
import { FamilyService } from './services/family.ts';
import { OutstandingService } from './services/outstanding.ts';
import { CampusMembers } from './services/campus.ts';
import { CampusZones } from './services/campus-zones.ts';
import { UserCards } from './services/cards.ts';
import { CampusTitles } from './services/campus-titles.ts';
import { TitleHolders, UserTitles } from './services/titles.ts';
import { CampusMilestones } from './services/milestones.ts';
import { CampusTournaments } from './services/tournament.ts';
import { CampusEvents } from './services/events.ts';
import { Contributors } from './services/contributors.ts';
import { CampusCoalitions } from './services/coalitions.ts';
import { CampusShops } from './services/products.ts';
import { CommentService } from './routes/comments.ts';
import { PhotoProxy } from './routes/photo.ts';

const envFile = new URL('.env', import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);

const { FT_UID, FT_SECRET } = process.env;
if (!FT_UID || !FT_SECRET) {
  console.error('Missing FT_UID / FT_SECRET (create an app at https://profile.intra.42.fr/oauth/applications/new).');
  process.exit(1);
}
const { AUTH_SECRET, PUBLIC_URL } = process.env;
if (!AUTH_SECRET || AUTH_SECRET.length < 32 || !PUBLIC_URL) {
  console.error('Missing AUTH_SECRET (32+ random chars, e.g. `openssl rand -hex 32`) / PUBLIC_URL (e.g. https://intra.mthan.dev).');
  process.exit(1);
}
const PORT = Number(process.env.PORT) || 8787;
const HOST = process.env.HOST || '127.0.0.1';
// Content scripts fetch with the intra page's origin, so these are the origins CORS has to allow.
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || 'https://profile.intra.42.fr,https://projects.intra.42.fr,https://meta.intra.42.fr,https://shop.intra.42.fr')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const api = new FtApi(FT_UID, FT_SECRET);
// Where our extension gets renewed logins (identity.getRedirectURL()): Firefox's comes from the add-on id
// (its SHA-1), Chrome's from the id the Web Store gives it (CHROME_EXTENSION_ID, once there is one).
const extensions = ['https://aaf12a65900c52fda77358dbf96853232fa6a9da.extensions.allizom.org/'];
if (/^[a-p]{32}$/.test(process.env.CHROME_EXTENSION_ID ?? '')) extensions.push(`https://${process.env.CHROME_EXTENSION_ID}.chromiumapp.org/`);
const auth = new Auth(FT_UID, FT_SECRET, AUTH_SECRET, PUBLIC_URL, extensions);

const db = process.env.DATABASE_URL ? new Db(process.env.DATABASE_URL) : undefined;
if (db) await db.init();
else console.warn('No DATABASE_URL: data is only cached in memory.');
if (db) {
  const sweep = () => db.dropForgottenCommentImages().catch((e) => console.error('comment images not cleaned up', e));
  void sweep();
  setInterval(sweep, 86_400_000).unref();
}
const evals = new EvalService(api, db);
const campusShops = new CampusShops(api, db);
campusShops.start();
// ADMIN_LOGINS (comma-separated) get the admin panel (announcements) and can delete anyone's comment.
const admins = (process.env.ADMIN_LOGINS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
// The friends panel's share of 42's 2 requests/s (stats and logtime refreshes): about half, so
// profiles, events and the rest always have room. Logtime leaves a reserve for seats.
const friendsBudget = new Budget(1, 20);

// Also used by campusTitles.
const userTitles = new UserTitles(api, db);
const titleHolders = new TitleHolders(api, db);
const campusMilestones = new CampusMilestones(api, db);

const ctx: Ctx = {
  api,
  db,
  auth,
  admins: new Set(admins),
  limiter: new RateLimiter(60, 60_000),
  authLimiter: new RateLimiter(20, 60_000),
  searchLimiter: new RateLimiter(120, 60_000),
  uploadLimiter: new RateLimiter(10, 3_600_000),
  statusLimiter: new RateLimiter(30, 600_000),
  imageLimiter: new RateLimiter(300, 60_000),
  friendsBudget,
  userPiscines: new UserPiscines(api, db),
  piscines: new PiscineService(api, db),
  evals,
  logtime: new LogtimeService(api, db),
  friendStats: new FriendStatsService(api, friendsBudget),
  outstanding: new OutstandingService(api, db),
  family: new FamilyService(api, db),
  campusMembers: new CampusMembers(api, db),
  campusZones: new CampusZones(api, db),
  userCards: new UserCards(api),
  userTitles,
  titleHolders,
  campusTitles: new CampusTitles(db, campusMilestones, userTitles, titleHolders),
  campusMilestones,
  campusTournaments: new CampusTournaments(api, db),
  campusEvents: new CampusEvents(api, db),
  contributors: new Contributors(),
  campusCoalitions: new CampusCoalitions(api, db),
  campusShops,
  comments: db ? new CommentService(api, db, evals, admins, send) : undefined,
  photos: new PhotoProxy(api, AUTH_SECRET),
  signedIn: signedInWith(auth, db),
};

let chats: ReturnType<typeof chat> | undefined;
const handler = createHandler(ctx, ALLOWED_ORIGINS);
const server = createServer((req, res) => {
  if (req.url?.startsWith('/v1/chat/')) {
    if (!chats) return send(res, 404, { error: 'Chat disabled' });
    return chats.handle(req, res, new URL(req.url, 'http://localhost'));
  }
  return handler(req, res);
});
if (db && process.env.CHAT_ENABLED !== 'false') {
  await db.chat.init();
  auth.onProfile = (login, photo) => {
    db.chat.sql`insert into chat_profiles values (${login}, ${photo}) on conflict(login) do update set photo=excluded.photo`.catch(() => console.warn('Chat avatar unavailable'));
  };
  chats = chat(server, db.chat, auth, api, clientIp, async (login) => (await ctx.userPiscines.get(login))?.campusId);
}
server.listen(PORT, HOST, () => console.log(`Intra Reimagined API on http://${HOST}:${PORT}`));

// docker stop sends SIGTERM: finish in-flight requests, close the pool, exit.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    void chats?.close();
    server.close(() => db?.close().finally(() => process.exit(0)));
    setTimeout(() => process.exit(0), 8000).unref();
  });
}
