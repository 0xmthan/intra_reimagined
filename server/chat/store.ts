import type postgres from 'postgres';
import { RateLimiter } from '../lib/rate-limit.ts';

export const OWNER = 'mtaheri';
export const role = (login: string, admins: string[]) =>
  login === OWNER ? 'owner' : admins.includes(login) ? 'admin' : 'member';
export class ChatError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const positiveId = (v: unknown): v is string =>
  typeof v === 'string' && /^[1-9]\d{0,18}$/.test(v) && BigInt(v) <= 9223372036854775807n;
const burst = new RateLimiter(5, 5000);
const minute = new RateLimiter(120, 60000);

export class ChatStore {
  sql: postgres.Sql;
  constructor(sql: postgres.Sql) {
    this.sql = sql;
  }

  async init() {
    await this.sql.begin(async (sql) => {
      await sql`create table if not exists chat_rooms (slug text primary key, name text not null, active boolean default true)`;
      await sql`alter table chat_rooms add column if not exists topic text not null default ''`;
      await sql`alter table chat_rooms add column if not exists locked boolean not null default false`;
      await sql`alter table chat_rooms add column if not exists messages_per_minute integer not null default 30`;
      await sql`create table if not exists chat_admins (login text primary key, granted_by text not null, granted_at timestamptz default now())`;
      await sql`create table if not exists chat_mutes (login text primary key, until_at timestamptz not null, reason text not null)`;
      await sql`create table if not exists chat_messages (
        id bigserial primary key, room text not null references chat_rooms, sender text not null,
        content text not null, client_id uuid not null, reply_to bigint references chat_messages,
        created_at timestamptz not null default clock_timestamp(), hidden_at timestamptz, hidden_by text,
        unique(sender,client_id))`;
      await sql`create index if not exists chat_history on chat_messages(room,id)`;
      await sql`create index if not exists chat_spam on chat_messages(sender,created_at)`;
      await sql`create index if not exists chat_room_rate on chat_messages(room,sender,created_at)`;
      await sql`create table if not exists chat_read_states (login text, room text references chat_rooms,
        last_id bigint not null, primary key(login,room))`;
      await sql`create table if not exists chat_moderation_log (id bigserial primary key, actor text not null,
        action text not null, target text not null, message_id bigint references chat_messages, reason text, at timestamptz default now())`;
      await sql`create table if not exists chat_profiles (login text primary key, photo text)`;
      await sql`alter table chat_profiles add column if not exists appear_offline boolean not null default false`;
      await sql`create table if not exists chat_migrations (version integer primary key)`;
      const seeded = await sql`insert into chat_migrations values (1) on conflict do nothing returning version`;
      if (seeded.length) {
        await sql`insert into chat_rooms (slug,name) values ('general','general')`;
        await sql`insert into chat_admins (login,granted_by) values ('ahmbasar',${OWNER})`;
      }
    });
  }

  async me(login: string) {
    const [row] = await this.sql`select exists(select from chat_admins where login=${login}) as admin,
      (select until_at from chat_mutes where login=${login} and until_at>now()) as "mutedUntil",
      (select photo from chat_profiles where login=${login}) as photo,
      coalesce((select appear_offline from chat_profiles where login=${login}), false) as "appearOffline"`;
    const r = role(login, row.admin ? [login] : []);
    return {
      login,
      role: r,
      photo: row.photo ?? undefined,
      appearOffline: !!row.appearOffline,
      mutedUntil: row.mutedUntil,
      permissions: {
        sendMessage: !row.mutedUntil,
        hideMessages: r !== 'member',
        muteUsers: r !== 'member',
        manageRooms: r !== 'member',
        manageAdmins: r === 'owner',
        viewModerationLog: r === 'owner',
      },
    };
  }

  async setAppearOffline(login: string, offline: boolean) {
    await this.sql`insert into chat_profiles(login, appear_offline) values (${login}, ${offline})
      on conflict(login) do update set appear_offline = excluded.appear_offline`;
  }

  async onlineProfiles(logins: string[]) {
    if (!logins.length) return [];
    return this.sql<{ login: string; photo: string | null; role: 'owner' | 'admin' | 'member' }[]>`
      select u.login, f.photo,
        case when u.login = ${OWNER} then 'owner' when a.login is not null then 'admin' else 'member' end as role
      from unnest(${logins}::text[]) as u(login)
      left join chat_profiles f on f.login = u.login
      left join chat_admins a on a.login = u.login
      order by case when u.login = ${OWNER} then 0 when a.login is not null then 1 else 2 end, u.login`;
  }

  async rooms(login: string) {
    await this.sql`insert into chat_read_states(login,room,last_id)
      select ${login},slug,coalesce((select max(id) from chat_messages where room=slug),0)
      from chat_rooms where active on conflict do nothing`;
    return this.sql`select slug,name,topic,locked,messages_per_minute as "messagesPerMinute",last_id::text as "lastRead",
      (select count(*)::int from (select 1 from chat_messages where room=r.slug and id>s.last_id
        and sender<>${login} and hidden_at is null limit 100) u) unread
      from chat_rooms r join chat_read_states s on s.room=r.slug where active and login=${login} order by slug`;
  }

  async roomState(slug: string) {
    const [row] = await this.sql<{ slug: string; name: string; topic: string; locked: boolean; messagesPerMinute: number }[]>`
      select slug, name, topic, locked, messages_per_minute as "messagesPerMinute"
      from chat_rooms where slug=${slug} and active`;
    return row;
  }

  async updateRoom(
    actor: string,
    slug: string,
    patch: { name?: unknown; topic?: unknown; locked?: unknown; messagesPerMinute?: unknown },
  ) {
    return this.sql.begin(async (sql) => {
      await sql`lock table chat_admins in share row exclusive mode`;
      const admins = (await sql`select login from chat_admins`).map((a) => a.login);
      if (role(actor, admins) === 'member') throw new ChatError('Forbidden', 403);
      const [current] = await sql<{ slug: string; name: string; topic: string; locked: boolean; messagesPerMinute: number }[]>`
        select slug, name, topic, locked, messages_per_minute as "messagesPerMinute"
        from chat_rooms where slug=${slug} and active for update`;
      if (!current) throw new ChatError('Unknown room', 404);
      let name = current.name,
        topic = current.topic,
        locked = current.locked,
        messagesPerMinute = current.messagesPerMinute;
      const changes: string[] = [];
      if (patch.name !== undefined) {
        if (typeof patch.name !== 'string') throw new ChatError('Invalid channel name');
        const next = patch.name.trim();
        if (!next || next.length > 32 || /[\x00-\x1f\x7f]/.test(next)) throw new ChatError('Invalid channel name');
        if (next !== name) changes.push(`name: #${next}`);
        name = next;
      }
      if (patch.topic !== undefined) {
        if (typeof patch.topic !== 'string') throw new ChatError('Invalid channel topic');
        const next = patch.topic.trim();
        if (next.length > 200 || next.includes('\0')) throw new ChatError('Invalid channel topic');
        if (next !== topic) changes.push(next ? `topic updated` : `topic cleared`);
        topic = next;
      }
      if (patch.locked !== undefined) {
        if (typeof patch.locked !== 'boolean') throw new ChatError('Invalid lock setting');
        if (patch.locked !== locked) changes.push(`locked: ${patch.locked}`);
        locked = patch.locked;
      }
      if (patch.messagesPerMinute !== undefined) {
        const n = patch.messagesPerMinute;
        if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 60)
          throw new ChatError('Rate limit must be 0–60 messages/min');
        if (n !== messagesPerMinute) changes.push(n === 0 ? 'limit: off' : `limit: ${n}/min`);
        messagesPerMinute = n;
      }
      const [updated] = await sql<{ slug: string; name: string; topic: string; locked: boolean; messagesPerMinute: number }[]>`
        update chat_rooms set name=${name}, topic=${topic}, locked=${locked}, messages_per_minute=${messagesPerMinute}
        where slug=${slug}
        returning slug, name, topic, locked, messages_per_minute as "messagesPerMinute"`;
      await sql`insert into chat_moderation_log(actor,action,target,message_id,reason)
        values(${actor},'ROOM_UPDATED',${slug},null,${changes.join(', ') || 'Updated channel settings'})`;
      return updated;
    });
  }

  async read(login: string, room: string, id: unknown) {
    if (!positiveId(id)) throw new ChatError('Invalid cursor');
    const [row] = await this.sql`update chat_read_states set last_id=${id} where login=${login} and room=${room}
      and last_id<${id} and exists(select from chat_messages where id=${id} and room=${room}) returning last_id`;
    return !!row;
  }

  async history(room: string, q: URLSearchParams) {
    const before = q.get('before'),
      after = q.get('after'),
      around = q.get('around');
    const limit = Number(q.get('limit') ?? 50);
    const cursors = [before, after, around].filter((v) => v !== null);
    if (!Number.isInteger(limit) || limit < 1 || limit > 50 || cursors.length > 1 || !cursors.every(positiveId))
      throw new ChatError('Invalid cursor');
    const sql = this.sql;
    const ids = around
      ? sql`(select id from chat_messages where room=${room} and id<=${around} order by id desc limit 25)
      union all (select id from chat_messages where room=${room} and id>${around} order by id limit 25)`
      : sql`select id from chat_messages where room=${room}
        ${after ? sql`and id>${after} order by id` : sql`${before ? sql`and id<${before}` : sql``} order by id desc`} limit ${limit}`;
    return sql`select m.id::text as id,m.room,m.sender as login,m.client_id as "clientMessageId",
      m.created_at as "createdAt",case when m.hidden_at is null then m.content end as content,
      case when p.id is not null and m.hidden_at is null then json_build_object('id',p.id::text,'login',p.sender,
        'content',case when p.hidden_at is null then left(p.content,160) end) end as "replyTo",
      f.photo,case when m.sender=${OWNER} then 'owner' when a.login is not null then 'admin' else 'member' end as role
      from chat_messages m join chat_rooms r on r.slug=m.room and r.active
      left join chat_messages p on p.id=m.reply_to left join chat_admins a on a.login=m.sender
      left join chat_profiles f on f.login=m.sender where m.id in (${ids}) order by m.id`;
  }

  async save(login: string, room: string, data: any) {
    const { clientMessageId: key, replyToId: reply = null } = data;
    const content = typeof data.content === 'string' ? data.content.trim() : '';
    if (
      !content ||
      content.length > 2000 ||
      content.includes('\0') ||
      typeof key !== 'string' ||
      !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(key) ||
      (reply !== null && !positiveId(reply))
    )
      throw new ChatError('Invalid message');
    const result = await this.sql.begin(async (sql) => {
      // Serialize allocation and commit within the room so a history cursor cannot skip a late commit.
      const [roomRow] = await sql<{ locked: boolean; messagesPerMinute: number }[]>`
        select locked, messages_per_minute as "messagesPerMinute"
        from chat_rooms where slug=${room} and active for update`;
      if (!roomRow) throw new ChatError('Unknown room');
      const [existing] = await sql`select id,room from chat_messages where sender=${login} and client_id=${key}`;
      if (existing) {
        if (existing.room !== room) throw new ChatError('Duplicate ID');
        return { id: existing.id, fresh: false };
      }
      if ((await sql`select from chat_mutes where login=${login} and until_at>now()`).length)
        throw new ChatError('Muted', 403);
      const isStaff = login === OWNER || (await sql`select 1 from chat_admins where login=${login}`).length > 0;
      if (!isStaff) {
        if (roomRow.locked) throw new ChatError('Sending messages is disabled in this channel', 403);
        if (roomRow.messagesPerMinute > 0) {
          const [rate] = await sql<{ n: number; wait: number }[]>`
            select count(*)::int as n,
              greatest(1, ceil(extract(epoch from (min(created_at) + interval '1 minute' - now()))))::int as wait
            from chat_messages
            where room=${room} and sender=${login} and created_at > now() - interval '1 minute'`;
          if (rate.n >= roomRow.messagesPerMinute) {
            throw new ChatError(
              `Rate limit: max ${roomRow.messagesPerMinute} messages/min (try again in ${rate.wait}s)`,
              429,
            );
          }
        }
        if (
          !burst.take(login) ||
          !minute.take(login) ||
          (
            await sql`select id from chat_messages where sender=${login}
          and created_at>now()-interval '10 seconds' and content=${content} limit 2`
          ).length === 2
        )
          throw new ChatError('Slow down', 429);
      }
      if (reply && !(await sql`select from chat_messages where id=${reply} and room=${room} and hidden_at is null`).length)
        throw new ChatError('Reply unavailable');
      const [row] = await sql`insert into chat_messages(room,sender,content,client_id,reply_to)
        values(${room},${login},${content},${key},${reply}) returning id`;
      return { id: row.id, fresh: true };
    });
    const [message] = await this.history(room, new URLSearchParams({ before: String(BigInt(result.id) + 1n), limit: '1' }));
    return { message, fresh: result.fresh };
  }

  async moderate(actor: string, action: string, target: string, reason = '', minutes = 0) {
    if (action === 'MESSAGE_HIDDEN' && !positiveId(target)) throw new ChatError('Invalid message');
    if (action === 'USER_MUTED' && ![5, 60, 1440, 10080].includes(minutes)) throw new ChatError('Invalid duration');
    if ((action === 'USER_MUTED' || action === 'MESSAGE_HIDDEN') && (!reason.trim() || reason.length > 250))
      throw new ChatError('Reason required');
    return this.sql.begin(async (sql) => {
      // Serialize role checks with promotions and demotions.
      await sql`lock table chat_admins in share row exclusive mode`;
      const admins = (await sql`select login from chat_admins`).map((a) => a.login);
      const rank = role(actor, admins);
      if (rank === 'member' || (action.startsWith('ADMIN_') && rank !== 'owner')) throw new ChatError('Forbidden', 403);
      let messageId: string | null = null;
      if (action === 'MESSAGE_HIDDEN') {
        messageId = target;
        const [m] = await sql`select sender from chat_messages where id=${target} and hidden_at is null for update`;
        if (!m) throw new ChatError('Message unavailable', 404);
        target = m.sender;
      }
      if (target === OWNER || (rank === 'admin' && role(target, admins) !== 'member')) throw new ChatError('Forbidden', 403);
      switch (action) {
        case 'ADMIN_ADDED':
          if (admins.includes(target)) throw new ChatError('Already admin', 409);
          await sql`insert into chat_admins(login,granted_by) values(${target},${actor})`;
          break;
        case 'ADMIN_REMOVED':
          if (!admins.includes(target)) throw new ChatError('Not an admin', 404);
          await sql`delete from chat_admins where login=${target}`;
          break;
        case 'MESSAGE_HIDDEN':
          await sql`update chat_messages set hidden_at=now(),hidden_by=${actor} where id=${messageId}`;
          break;
        case 'USER_MUTED':
          await sql`insert into chat_mutes values(${target},now()+${minutes}*interval '1 minute',${reason})
            on conflict(login) do update set until_at=excluded.until_at,reason=excluded.reason`;
          break;
        case 'USER_UNMUTED':
          await sql`delete from chat_mutes where login=${target}`;
          break;
        default:
          throw new ChatError('Unknown action');
      }
      await sql`insert into chat_moderation_log(actor,action,target,message_id,reason) values(${actor},${action},${target},${messageId},${reason})`;
      return target;
    });
  }
}
