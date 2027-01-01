// Postgres store for data that never changes (a student's piscine), so each login hits the
// 42 API once, ever, even across restarts. Row types: types.ts; tables: schema.ts.
import postgres from 'postgres';
import { createSchema } from './schema.ts';
import type { Coalition } from '../services/coalitions.ts';
import type { StoredEvent } from '../services/events.ts';
import type { CampusShop } from '../services/products.ts';
import type { Outstanding } from '../services/outstanding.ts';
import type { TitleHolder, UserTitle } from '../services/titles.ts';
import type { Status } from '../lib/status.ts';
import type { BannerPosition } from '../lib/banners.ts';
import type { Announcement, AnnouncementInput } from '../lib/announcements.ts';
import { ChatStore } from '../chat/store.ts';
import type { EvalStats, IrUser, MilestoneStudent, Patronage, Piscine, PiscineList, ProjectComment, ProjectName, Session, Standing, Tournament } from './types.ts';

export type * from './types.ts';

export class Db {
  readonly chat: ChatStore;
  readonly #sql: postgres.Sql;

  constructor(url: string) {
    this.#sql = postgres(url, { max: 5, onnotice: () => {} });
    this.chat = new ChatStore(this.#sql);
  }

  async init() {
    await createSchema(this.#sql);
  }

  /** When `login`'s full history was last synced; undefined = never fetched. */
  async getLogtimeSync(login: string): Promise<Date | undefined> {
    const [row] = await this.#sql<{ syncedAt: Date }[]>`select synced_at as "syncedAt" from logtime_sync where login = ${login}`;
    return row?.syncedAt;
  }

  async getLocations(login: string): Promise<Session[]> {
    return this.#sql<Session[]>`
      select id::float8 as id, begin_at as "beginAt", end_at as "endAt" from locations where login = ${login} order by begin_at`;
  }

  /** Adds new sessions and updates ones that closed since, then marks `login` synced. */
  async saveLocations(login: string, rows: Session[]) {
    await this.#sql.begin(async (tx) => {
      for (let i = 0; i < rows.length; i += 1000) {
        const chunk = rows.slice(i, i + 1000).map((r) => ({ id: r.id, login, begin_at: r.beginAt, end_at: r.endAt }));
        await tx`
          insert into locations ${tx(chunk)}
          on conflict (id) do update set begin_at = excluded.begin_at, end_at = excluded.end_at`;
      }
      await tx`
        insert into logtime_sync (login) values (${login})
        on conflict (login) do update set synced_at = now()`;
    });
  }

  async getCampusZone(campusId: number): Promise<string | undefined> {
    const [row] = await this.#sql<{ zone: string }[]>`select time_zone as zone from campus_zones where campus_id = ${campusId}`;
    return row?.zone;
  }

  async saveCampusZone(campusId: number, zone: string) {
    await this.#sql`
      insert into campus_zones (campus_id, time_zone) values (${campusId}, ${zone})
      on conflict (campus_id) do update set time_zone = excluded.time_zone`;
  }

  /** `owner`'s friends, oldest first. */
  async getFriends(owner: string): Promise<{ login: string; addedAt: Date }[]> {
    return this.#sql<{ login: string; addedAt: Date }[]>`
      select friend as login, added_at as "addedAt" from friends where owner = ${owner} order by added_at, friend`;
  }

  /** Adds `friend` unless `owner` already has `max` friends; false = the list is full. */
  async addFriend(owner: string, friend: string, max: number): Promise<boolean> {
    const rows = await this.#sql`
      insert into friends (owner, friend)
      select ${owner}::text, ${friend}::text where (select count(*) from friends where owner = ${owner}) < ${max}::int
      on conflict (owner, friend) do nothing
      returning 1`;
    if (rows.length) return true;
    const [had] = await this.#sql`select 1 from friends where owner = ${owner} and friend = ${friend}`;
    return !!had; // already on the list counts as added
  }

  async removeFriend(owner: string, friend: string) {
    await this.#sql`delete from friends where owner = ${owner} and friend = ${friend}`;
  }

  async getCampusMembers(campusId: number): Promise<{ logins: string[]; refreshedAt: Date } | undefined> {
    const [row] = await this.#sql<{ logins: string[]; refreshedAt: Date }[]>`
      select logins, refreshed_at as "refreshedAt" from campus_members where campus_id = ${campusId}`;
    return row;
  }

  async saveCampusMembers(campusId: number, logins: string[]) {
    await this.#sql`
      insert into campus_members (campus_id, logins) values (${campusId}, ${this.#sql.json(logins)})
      on conflict (campus_id) do update set logins = excluded.logins, refreshed_at = now()`;
  }

  async getPatronages(): Promise<Patronage[]> {
    return this.#sql<Patronage[]>`
      select id, child, patron, child_image as "childImage", patron_image as "patronImage", ongoing,
        created_at as "createdAt", updated_at as "updatedAt" from patronages`;
  }

  async upsertPatronages(rows: Patronage[], sql: postgres.Sql | postgres.TransactionSql = this.#sql) {
    for (let i = 0; i < rows.length; i += 1000) {
      const chunk = rows.slice(i, i + 1000).map((r) => ({
        id: r.id,
        child: r.child,
        patron: r.patron,
        child_image: r.childImage,
        patron_image: r.patronImage,
        ongoing: r.ongoing,
        created_at: r.createdAt,
        updated_at: r.updatedAt,
      }));
      await sql`
        insert into patronages ${sql(chunk)}
        on conflict (id) do update set child = excluded.child, patron = excluded.patron,
          child_image = excluded.child_image, patron_image = excluded.patron_image, ongoing = excluded.ongoing,
          created_at = excluded.created_at, updated_at = excluded.updated_at`;
    }
  }

  /** Swaps in a complete list (rows gone from 42 go here too), in one transaction. */
  async replacePatronages(rows: Patronage[]) {
    await this.#sql.begin(async (tx) => {
      await tx`delete from patronages`;
      await this.upsertPatronages(rows, tx);
    });
  }

  async getBannerOf(login: string): Promise<({ hash: string; type: string } & BannerPosition) | undefined> {
    const [row] = await this.#sql<({ hash: string; type: string } & BannerPosition)[]>`
      select hash, type, pos_x as x, pos_y as y, zoom from banners where login = ${login}`;
    return row;
  }

  async getBannerData(hash: string): Promise<{ type: string; data: Buffer } | undefined> {
    const [row] = await this.#sql<{ type: string; data: Buffer }[]>`select type, data from banners where hash = ${hash} limit 1`;
    return row;
  }

  async saveBanner(login: string, hash: string, type: string, data: Buffer, pos: BannerPosition) {
    await this.#sql`
      insert into banners (login, hash, type, data, pos_x, pos_y, zoom) values (${login}, ${hash}, ${type}, ${data}, ${pos.x}, ${pos.y}, ${pos.zoom})
      on conflict (login) do update set hash = excluded.hash, type = excluded.type, data = excluded.data,
        pos_x = excluded.pos_x, pos_y = excluded.pos_y, zoom = excluded.zoom, updated_at = now()`;
  }

  /** Moves the current banner; false when there is none. */
  async moveBanner(login: string, pos: BannerPosition): Promise<boolean> {
    const rows = await this.#sql`
      update banners set pos_x = ${pos.x}, pos_y = ${pos.y}, zoom = ${pos.zoom}, updated_at = now() where login = ${login} returning 1`;
    return rows.length > 0;
  }

  async deleteBanner(login: string) {
    await this.#sql`delete from banners where login = ${login}`;
  }

  async getAvatarOf(login: string): Promise<{ hash: string; type: string } | undefined> {
    const [row] = await this.#sql<{ hash: string; type: string }[]>`select hash, type from avatars where login = ${login}`;
    return row;
  }

  async getAvatarData(hash: string): Promise<{ type: string; data: Buffer } | undefined> {
    const [row] = await this.#sql<{ type: string; data: Buffer }[]>`select type, data from avatars where hash = ${hash} limit 1`;
    return row;
  }

  async saveAvatar(login: string, hash: string, type: string, data: Buffer) {
    await this.#sql`
      insert into avatars (login, hash, type, data) values (${login}, ${hash}, ${type}, ${data})
      on conflict (login) do update set hash = excluded.hash, type = excluded.type, data = excluded.data, updated_at = now()`;
  }

  async deleteAvatar(login: string) {
    await this.#sql`delete from avatars where login = ${login}`;
  }

  async getOutstanding(login: string): Promise<Outstanding | undefined> {
    const [row] = await this.#sql<(Omit<Outstanding, 'givers'> & { givers: Outstanding['givers'] | null })[]>`
      select login, projects, givers, refreshed_at as "refreshedAt" from outstanding where login = ${login}`;
    return row && { ...row, givers: row.givers ?? undefined };
  }

  async saveOutstanding(login: string, projects: Record<string, number>, givers: Record<string, string[]>) {
    await this.#sql`
      insert into outstanding (login, projects, givers) values (${login}, ${this.#sql.json(projects)}, ${this.#sql.json(givers)})
      on conflict (login) do update set projects = excluded.projects, givers = excluded.givers, refreshed_at = now()`;
  }

  async getPins(login: string): Promise<string[]> {
    const [row] = await this.#sql<{ names: string[] }[]>`select names from achievement_pins where login = ${login}`;
    return row?.names ?? [];
  }

  async savePins(login: string, names: string[]) {
    if (!names.length) {
      await this.#sql`delete from achievement_pins where login = ${login}`;
      return;
    }
    await this.#sql`
      insert into achievement_pins (login, names) values (${login}, ${this.#sql.json(names)})
      on conflict (login) do update set names = excluded.names, updated_at = now()`;
  }

  /** `login`'s status, unless they have none or it has expired. */
  async getStatus(login: string): Promise<Status | undefined> {
    const [row] = await this.#sql<{ emoji: string | null; body: string | null; expiresAt: Date | null }[]>`
      select emoji, body, expires_at as "expiresAt" from statuses
      where login = ${login} and (expires_at is null or expires_at > now())`;
    return row && { emoji: row.emoji, text: row.body, expiresAt: row.expiresAt?.getTime() ?? null };
  }

  async saveStatus(login: string, s: Status) {
    await this.#sql`
      insert into statuses (login, emoji, body, expires_at)
      values (${login}, ${s.emoji}, ${s.text}, ${s.expiresAt === null ? null : new Date(s.expiresAt)})
      on conflict (login) do update set emoji = excluded.emoji, body = excluded.body,
        expires_at = excluded.expires_at, updated_at = now()`;
  }

  async deleteStatus(login: string) {
    await this.#sql`delete from statuses where login = ${login}`;
  }

  /** Records that `login` used the extension just now. */
  async touchIrUser(login: string) {
    await this.#sql`
      insert into ir_users (login) values (${login})
      on conflict (login) do update set last_seen = now()`;
  }

  /** The version of the terms they last agreed to. */
  async getTermsVersion(login: string): Promise<string | null> {
    const [row] = await this.#sql<{ version: string | null }[]>`select terms_version as version from ir_users where login = ${login}`;
    return row?.version ?? null;
  }

  async agreeToTerms(login: string, version: string) {
    await this.#sql`
      insert into ir_users (login, terms_version, terms_at) values (${login}, ${version}, now())
      on conflict (login) do update set terms_version = excluded.terms_version, terms_at = excluded.terms_at, last_seen = now()`;
  }

  /** undefined if they never signed in to the extension. */
  async getIrUser(login: string): Promise<IrUser | undefined> {
    const [row] = await this.#sql<IrUser[]>`
      select hidden, mode, accent, share_theme as "shareTheme", announcement_popups as "announcementPopups", own_theme_only as "ownThemeOnly", intra_coalitions as "intraCoalitions" from ir_users where login = ${login}`;
    return row;
  }

  /** Which of `logins` use the extension: login → whether they hide it. */
  async getIrUsers(logins: string[]): Promise<Map<string, boolean>> {
    const rows = await this.#sql<{ login: string; hidden: boolean }[]>`
      select login, hidden from ir_users where login = any(${logins})`;
    return new Map(rows.map((r) => [r.login, r.hidden]));
  }

  /** The campuses of everyone who uses the extension, as far as we know them. */
  async getIrCampuses(): Promise<number[]> {
    const rows = await this.#sql<{ campusId: number }[]>`
      select distinct p.campus_id as "campusId" from ir_users u join piscines p on p.login = u.login
      where p.campus_id is not null order by 1`;
    return rows.map((r) => r.campusId);
  }

  /** Saves the given theme fields (null = back to the default), leaving the others as they are. */
  async setIrTheme(login: string, t: { mode?: string | null; accent?: string | null; shareTheme?: boolean }) {
    const cur = await this.getIrUser(login);
    const mode = t.mode !== undefined ? t.mode : (cur?.mode ?? null);
    const accent = t.accent !== undefined ? t.accent : (cur?.accent ?? null);
    const share = t.shareTheme ?? cur?.shareTheme ?? true;
    await this.#sql`
      insert into ir_users (login, mode, accent, share_theme) values (${login}, ${mode}, ${accent}, ${share})
      on conflict (login) do update set mode = excluded.mode, accent = excluded.accent,
        share_theme = excluded.share_theme, last_seen = now()`;
  }

  async setIrHidden(login: string, hidden: boolean) {
    await this.#sql`
      insert into ir_users (login, hidden) values (${login}, ${hidden})
      on conflict (login) do update set hidden = excluded.hidden, last_seen = now()`;
  }

  async setOwnThemeOnly(login: string, on: boolean) {
    await this.#sql`
      insert into ir_users (login, own_theme_only) values (${login}, ${on})
      on conflict (login) do update set own_theme_only = excluded.own_theme_only, last_seen = now()`;
  }

  async setIntraCoalitions(login: string, on: boolean) {
    await this.#sql`
      insert into ir_users (login, intra_coalitions) values (${login}, ${on})
      on conflict (login) do update set intra_coalitions = excluded.intra_coalitions, last_seen = now()`;
  }

  async setAnnouncementPopups(login: string, on: boolean) {
    await this.#sql`
      insert into ir_users (login, announcement_popups) values (${login}, ${on})
      on conflict (login) do update set announcement_popups = excluded.announcement_popups, last_seen = now()`;
  }

  async getEvalStats(login: string): Promise<EvalStats | undefined> {
    const [row] = await this.#sql<(Omit<EvalStats, 'lastFilledAt'> & { lastFilledAt: Date | null })[]>`
      select login, total, failed, outstanding, partners, partner_evals as "partnerEvals",
        last_filled_at as "lastFilledAt", full_at as "fullAt", refreshed_at as "refreshedAt"
      from eval_stats where login = ${login}`;
    return row && { ...row, lastFilledAt: row.lastFilledAt ? row.lastFilledAt.getTime() : null };
  }

  async saveEvalStats(s: Omit<EvalStats, 'refreshedAt'>) {
    const last = s.lastFilledAt ? new Date(s.lastFilledAt) : null;
    const full = s.fullAt ?? null;
    await this.#sql`
      insert into eval_stats (login, total, failed, outstanding, partners, partner_evals, last_filled_at, full_at)
      values (${s.login}, ${s.total}, ${s.failed}, ${s.outstanding}, ${this.#sql.json(s.partners)}, ${this.#sql.json(s.partnerEvals ?? {})}, ${last}, ${full})
      on conflict (login) do update set total = excluded.total, failed = excluded.failed,
        outstanding = excluded.outstanding, partners = excluded.partners, partner_evals = excluded.partner_evals,
        last_filled_at = excluded.last_filled_at, full_at = excluded.full_at, refreshed_at = now()`;
  }

  /** Rows saved before slugs were kept are left out, so they're asked of 42 again. */
  async getProjectNames(ids: number[]): Promise<Map<number, ProjectName>> {
    if (!ids.length) return new Map();
    const rows = await this.#sql<{ id: number; name: string; slug: string }[]>`
      select id, name, slug from project_names where id = any(${ids}) and slug is not null`;
    return new Map(rows.map((r) => [r.id, { name: r.name, slug: r.slug }]));
  }

  async saveProjectNames(names: Map<number, ProjectName>) {
    if (!names.size) return;
    const rows = [...names].map(([id, p]) => ({ id, name: p.name, slug: p.slug }));
    await this.#sql`
      insert into project_names ${this.#sql(rows, 'id', 'name', 'slug')}
      on conflict (id) do update set name = excluded.name, slug = excluded.slug`;
  }

  async getCampusMilestones(campusId: number): Promise<{ students: MilestoneStudent[]; refreshedAt: Date } | undefined> {
    const [row] = await this.#sql<{ students: MilestoneStudent[]; refreshedAt: Date }[]>`
      select students, refreshed_at as "refreshedAt" from campus_milestones where campus_id = ${campusId}`;
    return row;
  }

  async saveCampusMilestones(campusId: number, students: MilestoneStudent[]) {
    await this.#sql`
      insert into campus_milestones (campus_id, students) values (${campusId}, ${this.#sql.json(students)})
      on conflict (campus_id) do update set students = excluded.students, refreshed_at = now()`;
  }

  async getUserTitles(login: string): Promise<{ titles: UserTitle[]; refreshedAt: Date } | undefined> {
    const [row] = await this.#sql<{ titles: UserTitle[]; refreshedAt: Date }[]>`
      select titles, refreshed_at as "refreshedAt" from user_titles where login = ${login}`;
    return row;
  }

  async saveUserTitles(login: string, titles: UserTitle[]) {
    await this.#sql`
      insert into user_titles (login, titles) values (${login}, ${this.#sql.json(titles as never)})
      on conflict (login) do update set titles = excluded.titles, refreshed_at = now()`;
  }

  async getTitleHolders(campusId: number, titleId: number): Promise<{ holders: TitleHolder[]; refreshedAt: Date } | undefined> {
    const [row] = await this.#sql<{ holders: TitleHolder[]; refreshedAt: Date }[]>`
      select holders, refreshed_at as "refreshedAt" from title_holders where campus_id = ${campusId} and title_id = ${titleId}`;
    return row;
  }

  async saveTitleHolders(campusId: number, titleId: number, holders: TitleHolder[]) {
    await this.#sql`
      insert into title_holders (campus_id, title_id, holders) values (${campusId}, ${titleId}, ${this.#sql.json(holders as never)})
      on conflict (campus_id, title_id) do update set holders = excluded.holders, refreshed_at = now()`;
  }

  /** The stored titles of those of `logins` we have. */
  async getTitlesOf(logins: string[]): Promise<{ login: string; titles: UserTitle[]; refreshedAt: Date }[]> {
    return this.#sql<{ login: string; titles: UserTitle[]; refreshedAt: Date }[]>`
      select login, titles, refreshed_at as "refreshedAt" from user_titles where login = any(${logins})`;
  }

  /** title id → how many at the campus have it, for the titles whose holders are stored. */
  async getTitleCounts(campusId: number): Promise<Map<number, { count: number; refreshedAt: Date }>> {
    const rows = await this.#sql<{ id: number; count: number; refreshedAt: Date }[]>`
      select title_id as id, jsonb_array_length(holders) as count, refreshed_at as "refreshedAt"
      from title_holders where campus_id = ${campusId}`;
    return new Map(rows.map((r) => [r.id, { count: r.count, refreshedAt: r.refreshedAt }]));
  }

  /** login → coalition, for a whole campus. */
  async getCampusCoalitions(campusId: number): Promise<{ coalitions: Record<string, Coalition>; refreshedAt: Date } | undefined> {
    const [row] = await this.#sql<{ coalitions: Record<string, Coalition>; refreshedAt: Date }[]>`
      select coalitions, refreshed_at as "refreshedAt" from campus_coalitions where campus_id = ${campusId}`;
    return row;
  }

  async saveCampusCoalitions(campusId: number, coalitions: Record<string, Coalition>) {
    await this.#sql`
      insert into campus_coalitions (campus_id, coalitions) values (${campusId}, ${this.#sql.json(coalitions as never)})
      on conflict (campus_id) do update set coalitions = excluded.coalitions, refreshed_at = now()`;
  }

  async getTournament(campusId: number): Promise<Tournament | undefined> {
    const [row] = await this.#sql<{ tournament: Tournament }[]>`select tournament from campus_tournaments where campus_id = ${campusId}`;
    return row?.tournament;
  }

  async saveTournament(campusId: number, t: Tournament) {
    await this.#sql`
      insert into campus_tournaments (campus_id, tournament) values (${campusId}, ${this.#sql.json(t as never)})
      on conflict (campus_id) do update set tournament = excluded.tournament, refreshed_at = now()`;
  }

  async getCampusEvents(campusId: number): Promise<{ events: StoredEvent[]; refreshedAt: Date; fullAt: Date } | undefined> {
    const [row] = await this.#sql<{ events: StoredEvent[]; refreshedAt: Date; fullAt: Date }[]>`
      select events, refreshed_at as "refreshedAt", full_at as "fullAt" from campus_events where campus_id = ${campusId}`;
    return row;
  }

  async saveCampusEvents(campusId: number, events: StoredEvent[], refreshedAt: Date, fullAt: Date) {
    await this.#sql`
      insert into campus_events (campus_id, events, refreshed_at, full_at)
      values (${campusId}, ${this.#sql.json(events as never)}, ${refreshedAt}, ${fullAt})
      on conflict (campus_id) do update
        set events = excluded.events, refreshed_at = excluded.refreshed_at, full_at = excluded.full_at`;
  }

  async getCampusShops(): Promise<{ shop: CampusShop; refreshedAt: Date }[]> {
    return this.#sql<{ shop: CampusShop; refreshedAt: Date }[]>`select shop, refreshed_at as "refreshedAt" from campus_shops`;
  }

  async saveCampusShop(shop: CampusShop) {
    await this.#sql`
      insert into campus_shops (campus_id, shop) values (${shop.id}, ${this.#sql.json(shop as never)})
      on conflict (campus_id) do update set shop = excluded.shop, refreshed_at = now()`;
  }

  async getPiscine(login: string): Promise<Piscine | undefined> {
    const [row] = await this.#sql<Piscine[]>`
      select login, month, year, campus_id as "campusId" from piscines where login = ${login}`;
    return row;
  }

  async savePiscine(p: Piscine) {
    await this.#sql`
      insert into piscines (login, month, year, campus_id) values (${p.login}, ${p.month}, ${p.year}, ${p.campusId})
      on conflict (login) do update set month = excluded.month, year = excluded.year,
        campus_id = excluded.campus_id, fetched_at = now()`;
  }

  async getPiscineList(campusId: number, year: string, month: string): Promise<PiscineList | undefined> {
    const [row] = await this.#sql<PiscineList[]>`
      select campus_id as "campusId", year, month, students, refreshed_at as "refreshedAt"
      from piscine_students where campus_id = ${campusId} and year = ${year} and month = ${month}`;
    return row;
  }

  async savePiscineList(l: Omit<PiscineList, 'refreshedAt'>) {
    await this.#sql`
      insert into piscine_students (campus_id, year, month, students)
      values (${l.campusId}, ${l.year}, ${l.month}, ${this.#sql.json(l.students as unknown as postgres.JSONValue)})
      on conflict (campus_id, year, month) do update set students = excluded.students, refreshed_at = now()`;
  }

  // ---------- project comments (comments.ts) ----------

  async getProjectSlug(slug: string): Promise<{ id: number; name: string } | undefined> {
    const [row] = await this.#sql<{ id: number; name: string }[]>`select id, name from project_slugs where slug = ${slug}`;
    return row;
  }

  async saveProjectSlug(slug: string, id: number, name: string) {
    await this.#sql`insert into project_slugs (slug, id, name) values (${slug}, ${id}, ${name}) on conflict (slug) do update set id = excluded.id, name = excluded.name`;
  }

  async listComments(projectId: number, viewer: string): Promise<ProjectComment[]> {
    return this.#sql<ProjectComment[]>`
      select c.id::int as id, c.parent_id::int as parent, c.login, c.body, c.standing, c.evaluated,
        c.created_at as at, c.edited_at as "editedAt", c.deleted_at is not null as deleted,
        (select count(*)::int from comment_votes v where v.comment_id = c.id) as helpful,
        exists (select 1 from comment_votes v where v.comment_id = c.id and v.login = ${viewer}) as voted
      from project_comments c where c.project_id = ${projectId} order by c.created_at`;
  }

  async getComment(id: number): Promise<{ id: number; projectId: number; parent: number | null; login: string; deleted: boolean } | undefined> {
    const [row] = await this.#sql<{ id: number; projectId: number; parent: number | null; login: string; deleted: boolean }[]>`
      select id::int as id, project_id as "projectId", parent_id::int as parent, login, deleted_at is not null as deleted
      from project_comments where id = ${id}`;
    return row;
  }

  async addComment(c: { projectId: number; parent: number | null; login: string; body: string; standing: Standing; evaluated: number }): Promise<number> {
    const [row] = await this.#sql<{ id: number }[]>`
      insert into project_comments (project_id, parent_id, login, body, standing, evaluated)
      values (${c.projectId}, ${c.parent}, ${c.login}, ${c.body}, ${this.#sql.json(c.standing as unknown as postgres.JSONValue)}, ${c.evaluated})
      returning id::int as id`;
    return row.id;
  }

  async editComment(id: number, body: string) {
    const before = await this.#imagesIn(id);
    await this.#sql`update project_comments set body = ${body}, edited_at = now() where id = ${id} and deleted_at is null`;
    await this.#dropUnusedImages(before);
  }

  /** Kept as a "deleted" placeholder (its replies stay under it); the text and its images are gone for good. */
  async deleteComment(id: number) {
    const before = await this.#imagesIn(id);
    await this.#sql`update project_comments set body = '', deleted_at = now() where id = ${id}`;
    await this.#sql`delete from comment_votes where comment_id = ${id}`;
    await this.#dropUnusedImages(before);
  }

  /** The hashes of our images in a comment. */
  async #imagesIn(id: number): Promise<string[]> {
    const [row] = await this.#sql<{ body: string }[]>`select body from project_comments where id = ${id}`;
    return [...(row?.body ?? '').matchAll(/\/comment-images\/([a-f0-9]{64})/g)].map((m) => m[1]);
  }

  /** Deletes those of `hashes` that no comment shows anymore. */
  async #dropUnusedImages(hashes: string[]) {
    if (!hashes.length) return;
    await this.#sql`
      delete from comment_images i where i.hash = any(${hashes})
        and not exists (select 1 from project_comments c where c.deleted_at is null and strpos(c.body, i.hash) > 0)`;
  }

  /** Deletes images no comment shows: uploaded but never posted. A day's grace for comments still being written. */
  async dropForgottenCommentImages() {
    await this.#sql`
      delete from comment_images i where i.created_at < now() - interval '1 day'
        and not exists (select 1 from project_comments c where c.deleted_at is null and strpos(c.body, i.hash) > 0)`;
  }

  async voteComment(id: number, login: string, on: boolean) {
    if (on) await this.#sql`insert into comment_votes (comment_id, login) values (${id}, ${login}) on conflict do nothing`;
    else await this.#sql`delete from comment_votes where comment_id = ${id} and login = ${login}`;
  }

  async saveCommentImage(hash: string, login: string, type: string, data: Buffer) {
    await this.#sql`insert into comment_images (hash, login, type, data) values (${hash}, ${login}, ${type}, ${data}) on conflict (hash) do update set created_at = now()`;
  }

  async getCommentImage(hash: string): Promise<{ type: string; data: Buffer } | undefined> {
    const [row] = await this.#sql<{ type: string; data: Buffer }[]>`select type, data from comment_images where hash = ${hash}`;
    return row;
  }

  #announcements(where: postgres.Fragment, limit: number) {
    return this.#sql<Announcement[]>`
      select a.id::int as id, a.author, a.source, a.source_name as "sourceName", a.title, a.body, a.image, i.type as "imageType",
        a.event_id as "eventId", a.link, a.button_text as "buttonText", a.important, a.audience, a.campus_id as "campusId", a.logins, a.coalition, a.starts_at as "startsAt", a.ends_at as "endsAt"
      from announcements a left join announcement_images i on i.hash = a.image
      ${where} order by a.starts_at desc, a.id desc limit ${limit}`;
  }

  /** The ones running now, newest first. */
  async getRunningAnnouncements(): Promise<Announcement[]> {
    return this.#announcements(this.#sql`where a.starts_at <= now() and a.ends_at > now()`, 200);
  }

  /** The last ones published, whether they're still to come, running or over. */
  async getRecentAnnouncements(limit: number): Promise<Announcement[]> {
    return this.#announcements(this.#sql``, limit);
  }

  async addAnnouncement(author: string, a: AnnouncementInput): Promise<number> {
    const [row] = await this.#sql<{ id: number }[]>`
      insert into announcements (author, source, source_name, title, body, image, event_id, link, button_text, important, audience, campus_id, logins, coalition, starts_at, ends_at)
      values (${author}, ${a.source}, ${a.sourceName}, ${a.title}, ${a.body}, ${a.image}, ${a.eventId}, ${a.link}, ${a.buttonText}, ${a.important}, ${a.audience}, ${a.campusId},
        ${this.#sql.json(a.logins)}, ${a.coalition}, ${a.startsAt}, ${a.endsAt})
      returning id::int as id`;
    return row.id;
  }

  async deleteAnnouncement(id: number) {
    await this.#sql`delete from announcements where id = ${id}`;
    await this.#dropUnusedPosters();
  }

  async saveAnnouncementImage(hash: string, type: string, data: Buffer) {
    await this.#dropUnusedPosters();
    await this.#sql`
      insert into announcement_images (hash, type, data) values (${hash}, ${type}, ${data})
      on conflict (hash) do update set created_at = now()`;
  }

  async getAnnouncementImage(hash: string): Promise<{ type: string; data: Buffer } | undefined> {
    const [row] = await this.#sql<{ type: string; data: Buffer }[]>`select type, data from announcement_images where hash = ${hash}`;
    return row;
  }

  /** Posters no announcement uses; a day's grace for ones whose form is still open. */
  async #dropUnusedPosters() {
    await this.#sql`
      delete from announcement_images i where i.created_at < now() - interval '1 day'
        and not exists (select 1 from announcements a where a.image = i.hash)`;
  }

  async ping() {
    await this.#sql`select 1`;
  }

  close() {
    return this.#sql.end({ timeout: 5 });
  }
}
