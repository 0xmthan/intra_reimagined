// Tables the store needs (db.ts), created or extended on startup: every statement is safe to run again.
import type postgres from 'postgres';

export async function createSchema(sql: postgres.Sql) {
  await sql`
    create table if not exists piscines (
      login      text primary key,
      month      text,
      year       text,
      fetched_at timestamptz not null default now()
    )`;
  await sql`alter table piscines add column if not exists campus_id integer`;
  await sql`
    create table if not exists piscine_students (
      campus_id    integer not null,
      year         text not null,
      month        text not null,
      students     jsonb not null,
      refreshed_at timestamptz not null default now(),
      primary key (campus_id, year, month)
    )`;
  await sql`
    create table if not exists eval_stats (
      login        text primary key,
      total        integer not null,
      failed       integer not null,
      outstanding  integer not null,
      refreshed_at timestamptz not null default now()
    )`;
  await sql`alter table eval_stats add column if not exists partners jsonb`;
  await sql`alter table eval_stats add column if not exists partner_evals jsonb`;
  await sql`alter table eval_stats add column if not exists last_filled_at timestamptz`;
  await sql`alter table eval_stats add column if not exists full_at timestamptz`;
  // 42 project names by id (evals.ts): they never change, so each is asked of 42 once.
  await sql`create table if not exists project_names (id integer primary key, name text not null)`;
  await sql`alter table project_names add column if not exists slug text`;
  // Each campus's active students and their milestone (milestones.ts), refreshed every few hours.
  await sql`
    create table if not exists campus_milestones (
      campus_id    integer primary key,
      students     jsonb not null,
      refreshed_at timestamptz not null default now()
    )`;
  // Each student's titles (titles.ts), so profiles show them right away.
  await sql`
    create table if not exists user_titles (
      login        text primary key,
      titles       jsonb not null,
      refreshed_at timestamptz not null default now()
    )`;
  // Who has a title at a campus (titles.ts).
  await sql`
    create table if not exists title_holders (
      campus_id    integer not null,
      title_id     integer not null,
      holders      jsonb not null,
      refreshed_at timestamptz not null default now(),
      primary key (campus_id, title_id)
    )`;
  // Each campus's students' coalitions (coalitions.ts), so a restart doesn't start from nothing.
  await sql`
    create table if not exists campus_coalitions (
      campus_id    integer primary key,
      coalitions   jsonb not null,
      refreshed_at timestamptz not null default now()
    )`;
  // Each campus's running coalition tournament, with all its points (tournament.ts).
  await sql`
    create table if not exists campus_tournaments (
      campus_id    integer primary key,
      tournament   jsonb not null,
      refreshed_at timestamptz not null default now()
    )`;
  // Every event of each campus, descriptions included (events.ts); full_at: when the whole history
  // was last fetched, not just the recent ones.
  await sql`
    create table if not exists campus_events (
      campus_id    integer primary key,
      events       jsonb not null,
      refreshed_at timestamptz not null,
      full_at      timestamptz not null
    )`;
  // Every campus's shop products (products.ts), for the shop window's "Other campuses".
  await sql`
    create table if not exists campus_shops (
      campus_id    integer primary key,
      shop         jsonb not null,
      refreshed_at timestamptz not null default now()
    )`;
  // One custom banner per student (banners.ts); served publicly by its content hash.
  await sql`
    create table if not exists banners (
      login      text primary key,
      hash       text not null,
      type       text not null,
      data       bytea not null,
      updated_at timestamptz not null default now()
    )`;
  await sql`create index if not exists banners_hash on banners (hash)`;
  // Where the banner sits in the header (Twitter-style crop): focal point in % and zoom (1 = cover).
  await sql`alter table banners add column if not exists pos_x real not null default 50`;
  await sql`alter table banners add column if not exists pos_y real not null default 50`;
  await sql`alter table banners add column if not exists zoom real not null default 1`;
  // One custom profile photo per student (routes/profile.ts), shown instead of intra's; same rules as banners.
  await sql`
    create table if not exists avatars (
      login      text primary key,
      hash       text not null,
      type       text not null,
      data       bytea not null,
      updated_at timestamptz not null default now()
    )`;
  await sql`create index if not exists avatars_hash on avatars (hash)`;
  // Project comments (comments.ts): keyed by 42's project id, found from the page's slug once.
  await sql`
    create table if not exists project_slugs (
      slug text primary key,
      id   integer not null,
      name text not null
    )`;
  await sql`
    create table if not exists project_comments (
      id         bigserial primary key,
      project_id integer not null,
      parent_id  bigint references project_comments (id),
      login      text not null,
      body       text not null,
      standing   jsonb not null,
      evaluated  integer not null default 0,
      created_at timestamptz not null default now(),
      edited_at  timestamptz,
      deleted_at timestamptz
    )`;
  await sql`create index if not exists project_comments_project on project_comments (project_id, created_at)`;
  await sql`
    create table if not exists comment_votes (
      comment_id bigint not null references project_comments (id),
      login      text not null,
      primary key (comment_id, login)
    )`;
  // Images in comments: served publicly by content hash, like banners.
  await sql`
    create table if not exists comment_images (
      hash       text primary key,
      login      text not null,
      type       text not null,
      data       bytea not null,
      created_at timestamptz not null default now()
    )`;
  // Outstanding flags each student got, per project slug (outstanding.ts).
  await sql`
    create table if not exists outstanding (
      login        text primary key,
      projects     jsonb not null,
      refreshed_at timestamptz not null default now()
    )`;
  await sql`alter table outstanding add column if not exists givers jsonb`;
  // Up to two achievements each student pins on their Achievements card (by name).
  await sql`
    create table if not exists achievement_pins (
      login      text primary key,
      names      jsonb not null,
      updated_at timestamptz not null default now()
    )`;
  // A short status each student shows above their photo (lib/status.ts); expired rows are ignored.
  await sql`
    create table if not exists statuses (
      login      text primary key,
      emoji      text,
      body       text,
      expires_at timestamptz,
      updated_at timestamptz not null default now()
    )`;
  // Students who signed in to the extension (for the "Intra Reimagined" badge); hidden = opted out.
  await sql`
    create table if not exists ir_users (
      login      text primary key,
      hidden     boolean not null default false,
      first_seen timestamptz not null default now(),
      last_seen  timestamptz not null default now()
    )`;
  // Their theme (settings.ts), and whether visitors of their profile see it too.
  await sql`alter table ir_users add column if not exists mode text`;
  await sql`alter table ir_users add column if not exists accent text`;
  await sql`alter table ir_users add column if not exists share_theme boolean not null default true`;
  // Whether important announcements pop up for them.
  await sql`alter table ir_users add column if not exists announcement_popups boolean not null default true`;
  // Whether they see every profile in their own theme, whatever its owner shares.
  await sql`alter table ir_users add column if not exists own_theme_only boolean not null default false`;
  // Whether they want intra's own coalition pages instead of ours.
  await sql`alter table ir_users add column if not exists intra_coalitions boolean not null default false`;
  // The version of the Terms and Privacy Policy they last agreed to (its date), and when.
  await sql`alter table ir_users add column if not exists terms_version text`;
  await sql`alter table ir_users add column if not exists terms_at timestamptz`;
  // Every patronage on 42 (family.ts keeps it in sync and in memory).
  await sql`
    create table if not exists patronages (
      id           integer primary key,
      child        text not null,
      patron       text not null,
      child_image  text,
      patron_image text,
      ongoing      boolean not null,
      created_at   timestamptz not null,
      updated_at   timestamptz not null
    )`;
  // Every logtime session (logtime.ts): fetched once per student, then only new ones are added.
  await sql`
    create table if not exists locations (
      id       bigint primary key,
      login    text not null,
      begin_at timestamptz not null,
      end_at   timestamptz
    )`;
  await sql`create index if not exists locations_login on locations (login, begin_at)`;
  await sql`
    create table if not exists logtime_sync (
      login     text primary key,
      synced_at timestamptz not null default now()
    )`;
  // Each campus's time zone (campus-zones.ts), for its students' logtime days.
  await sql`
    create table if not exists campus_zones (
      campus_id integer primary key,
      time_zone text not null
    )`;
  // Friends lists: `owner` follows `friend`. One-way and private: nothing tells the friend.
  await sql`
    create table if not exists friends (
      owner    text not null,
      friend   text not null,
      added_at timestamptz not null default now(),
      primary key (owner, friend)
    )`;
  // Logins per primary campus (campus.ts), for a campus's patronage families.
  await sql`
    create table if not exists campus_members (
      campus_id    integer primary key,
      logins       jsonb not null,
      refreshed_at timestamptz not null default now()
    )`;
  // Our own announcements and their posters (routes/announcements.ts). campus_id null = every campus.
  await sql`
    create table if not exists announcement_images (
      hash       text primary key,
      type       text not null,
      data       bytea not null,
      created_at timestamptz not null default now()
    )`;
  await sql`
    create table if not exists announcements (
      id          bigint generated always as identity primary key,
      author      text not null,
      source      text not null,
      source_name text,
      title       text not null,
      body        text not null,
      image       text,
      important   boolean not null default false,
      audience    text not null,
      campus_id   integer,
      logins      jsonb not null default '[]',
      coalition   text,
      starts_at   timestamptz not null,
      ends_at     timestamptz not null,
      created_at  timestamptz not null default now()
    )`;
  // Their button: to an intra event or a link.
  await sql`alter table announcements add column if not exists event_id integer`;
  await sql`alter table announcements add column if not exists link text`;
  await sql`alter table announcements add column if not exists button_text text`;
  await sql`create index if not exists announcements_ends_at on announcements (ends_at)`;
}
