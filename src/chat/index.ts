import { io } from 'socket.io-client';
import { getToken, dropToken } from '../core/auth';
import { myLogin } from '../core/me';
import { setHTML } from '../core/html';
import { cachedAvatar } from '../profile/header/avatar';
import { fetchProfile, fetchUserCard, type ApiPiscine, type ProfileStatus } from '../profile/data';
import { mountEmojiPicker } from '../profile/header/emoji-picker';
import { lookupEmoji, replaceShortcodes, searchEmoji } from './emoji';
import { saveChatPrefs } from './prefs';
import { avatar, button, esc, icon, panel, profile, render, safePhoto, type Message, type OnlineUser, type Role, type Unread, type User } from './view';

const IR_API = (import.meta.env.VITE_IR_API as string | undefined)?.replace(/\/+$/, '');
const compare = (a: string, b: string) => a.length - b.length || a.localeCompare(b);
const hidden = 'Message hidden by a moderator';

/** Stops the running chat (socket, panel, listeners); set while one is up. */
let teardown: (() => void) | undefined;

/** The login changed, or the chat was turned off or on: starts over without a reload. */
export function restartChat() {
  teardown?.();
  teardown = undefined;
  void initChat().catch(() => {});
}

// The chat in its own browser window: one of intra's pages with next to nothing on it, so it's quick to open and
// has the login, photos and profiles of any other (content.ts shows only the chat there).
const WINDOW_PATH = '/robots.txt';
const WINDOW_HASH = '#chat';
const WINDOW_URL = 'https://profile.intra.42.fr' + WINDOW_PATH + WINDOW_HASH;
export const isChatWindow = () => location.pathname === WINDOW_PATH && location.hash === WINDOW_HASH;

/** Fills that window with the chat. */
export async function fillChatWindow() {
  document.title = 'Chat · Intra Reimagined';
  document.body.replaceChildren();
  document.body.style.cssText = 'margin: 0; background: var(--ir-bg); color: var(--ir-text); font: 15px system-ui;';
  await initChat().catch(() => {});
  if (!document.querySelector('#ir-chat')) document.body.append("The chat isn't available right now.");
}

export async function initChat() {
  const base = IR_API;
  const token = await getToken();
  if (!base || !token || document.querySelector('#ir-chat')) return;
  const api = async <T>(path: string, method = 'GET', data?: object): Promise<T> => {
    const res = await fetch(base + '/v1/chat/' + path, {
      method,
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (res.status === 401) {
      dropToken();
      throw new Error('Unauthorized');
    }
    // Not res.json(): in Firefox its objects belong to the page, and putting ours into them throws.
    const result = JSON.parse(await res.text());
    if (!res.ok) throw new Error(result.error || 'Chat unavailable');
    return result;
  };
  // Until the chat is opened a page only asks for the unread count: no connection, and the rest about me comes with it (join).
  let me: User = { login: token.split('.')[0], role: 'member', mutedUntil: null };
  let inbox: Unread;
  try {
    inbox = await api<Unread>('unread');
  } catch (error) {
    if (error instanceof TypeError) {
      window.addEventListener('online', () => void initChat(), { once: true });
    }
    return;
  }
  if (myLogin() && me.login !== myLogin()) {
    dropToken();
    location.reload();
    return;
  }
  if (inbox.off || document.querySelector('#ir-chat')) return;
  const photos = new Map<string, string>();
  const photoLoading = new Set<string>();
  const ownDomPhoto = () => {
    const custom = cachedAvatar(me.login);
    if (custom) return custom;
    for (const el of document.querySelectorAll<HTMLElement>('.user-profile-picture')) {
      const raw = el.dataset.irIntraPhoto || el.style.backgroundImage;
      const m = raw?.match(/url\(["']?(https:\/\/[^"')]+)["']?\)/);
      if (m) return m[1];
    }
    return undefined;
  };
  const ownInitialPhoto = cachedAvatar(me.login) || me.photo || ownDomPhoto();
  if (ownInitialPhoto) photos.set(me.login, ownInitialPhoto);
  async function resolvePhoto(login: string) {
    if (photos.has(login) || photoLoading.has(login)) return;
    const custom = cachedAvatar(login);
    if (custom) {
      photos.set(login, custom);
      return;
    }
    if (location.origin !== 'https://profile.intra.42.fr') return;
    photoLoading.add(login);
    try {
      const res = await fetch('/searches/search.json?query=' + encodeURIComponent(login), {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return;
      const users = (await res.json()) as { login?: unknown; cdn_uri?: unknown }[];
      const hit = users.find((u) => u?.login === login);
      if (typeof hit?.cdn_uri === 'string' && /^https:\/\//.test(hit.cdn_uri)) {
        photos.set(login, hit.cdn_uri);
        draw();
        if (onlineSheetOpen && !aside.hidden) renderOnlineList();
      }
    } catch {
      /* ignore */
    }
  }
  const root = panel(),
    host = root.host as HTMLElement,
    alone = isChatWindow();
  host.classList.toggle('window', alone);
  const $ = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const feed = $('.feed'),
    launch = $('.launch'),
    popover = $('.popover'),
    userCard = $('.user-card'),
    emojiPop = $('.emoji-pop'),
    emojiSuggest = $('.emoji-suggest'),
    emojiBtn = $<HTMLButtonElement>('.emoji-btn'),
    aside = $('aside'),
    intro = $('.intro'),
    section = $('section'),
    status = $('.status'),
    reply = $('.reply');
  const input = $<HTMLTextAreaElement>('textarea');
  const socket = io(base + '/chat', {
    autoConnect: false,
    auth: { token },
    reconnectionDelayMax: 30000,
    transports: ['websocket', 'polling'],
    tryAllTransports: true,
  });
  let live = false,
    started = false,
    epoch = 0,
    historyVersion = 0,
    loading = false,
    older = true,
    newer = false,
    loaded = false;
  let rows: Message[] = [],
    pending: Message[] = [],
    selected: Message | undefined,
    answer: Message | undefined;
  let readTimer = 0,
    typingTimer = 0,
    lastType = 0,
    notice = '',
    writers: string[] = [],
    onlineSheetOpen = false,
    onlineUsers: OnlineUser[] = [];
  const bottom = () => feed.scrollHeight - feed.scrollTop - feed.clientHeight < 35;
  const viewing = () =>
    !section.hidden && aside.hidden && !document.hidden && !!host.getClientRects().length && !newer && bottom();
  function refresh() {
    const muted = me.mutedUntil && Date.parse(me.mutedUntil) > Date.now();
    const invisible = !!me.appearOffline;
    host.classList.toggle('live', live);
    host.classList.toggle('ir-chat-offline', invisible);
    const pill = $<HTMLButtonElement>('.status-pill');
    pill.disabled = !live;
    pill.title = invisible ? 'Appearing offline — click to appear online' : 'Visible as online — click to appear offline';
    pill.querySelector('span')!.textContent = invisible ? 'Offline' : 'Online';
    $('.tools').hidden = me.role === 'member';
    $('.launch b').hidden = !inbox.unread;
    $('.launch b').textContent = inbox.unread > 99 ? '99+' : String(inbox.unread);
    $('.latest').hidden = !(newer || (inbox.unread && !bottom()));
    input.disabled = $<HTMLButtonElement>('.send').disabled = emojiBtn.disabled = !live || !!muted;
    if (input.disabled) {
      closeEmoji();
      closeSuggest();
    }
    status.textContent =
      notice ||
      (!live
        ? 'Connecting…'
        : muted
          ? 'Muted until ' + new Date(me.mutedUntil!).toLocaleString()
          : writers.length > 2
            ? writers.length + ' people are typing…'
            : writers.length
              ? writers.join(' and ') + (writers.length === 1 ? ' is' : ' are') + ' typing…'
              : '');
    reply.hidden = !answer;
    if (answer)
      setHTML(
        reply,
        `<span>↩ ${esc(answer.login)} · ${esc(answer.content ?? hidden)}</span>${button('cancel', 'Cancel reply', 'close')}`,
      );
  }
  let flashTimer = 0;
  function flash(text: string) {
    notice = text;
    refresh();
    clearTimeout(flashTimer);
    flashTimer = window.setTimeout(() => {
      notice = '';
      refresh();
    }, 4000);
  }
  function failed(e: unknown) {
    flash(e instanceof Error ? e.message : 'Chat unavailable');
  }
  let readThrough = '';
  function flushRead() {
    clearTimeout(readTimer);
    readTimer = 0;
    if (live && readThrough) socket.emit('message:read', readThrough);
    readThrough = '';
  }
  function seen() {
    if (!live || !viewing() || !loaded || !rows.length) return;
    const id = rows.at(-1)!.id;
    if (compare(id, inbox.lastRead) <= 0) return;
    inbox.unread = 0;
    refresh();
    readThrough = id;
    if (!readTimer) readTimer = window.setTimeout(flushRead, 1000);
  }
  function draw(end = false) {
    const top = feed.scrollTop;
    const rawList = newer ? rows : [...rows, ...pending];
    const list = rawList.map((m) => ({
      ...m,
      photo: cachedAvatar(m.login) || m.photo || photos.get(m.login),
    }));
    setHTML(feed, list.map((m, i) => render(m, list[i - 1], me)).join('') || '<p>No messages yet. Say hello!</p>');
    for (const m of list) {
      if (!m.photo) void resolvePhoto(m.login);
    }
    feed.scrollTop = end ? feed.scrollHeight : top;
    refresh();
    if (!loading) seen();
  }
  const recentlyHidden = new Map<string, boolean>(); // id → deleted by its author, not hidden by a moderator
  function combine(list: Message[], prepend = false) {
    const map = new Map(rows.map((m) => [m.id, m]));
    for (const m of list) {
      if (recentlyHidden.has(m.id)) {
        m.content = null;
        m.replyTo = null;
        m.deleted = recentlyHidden.get(m.id);
      }
      if (m.replyTo && recentlyHidden.has(m.replyTo.id)) m.replyTo.content = null;
      if (map.get(m.id)?.content !== null) map.set(m.id, m);
      pending = pending.filter((p) => p.clientMessageId !== m.clientMessageId || p.login !== m.login);
    }
    rows = [...map.values()].sort((a, b) => compare(a.id, b.id));
    // Keep a sliding window of at most three pages, reloading either edge on demand.
    if (rows.length > 150) {
      if (prepend) {
        rows = rows.slice(0, 150);
        newer = true;
      } else {
        rows = rows.slice(-150);
        older = true;
      }
    }
  }
  const history = (query: string) => api<Message[]>('messages' + query);
  let buffered: Message[] = [];
  async function page(mode: 'latest' | 'before' | 'after' | 'around', id = '') {
    if (loading && mode !== 'latest') return;
    const version = ++historyVersion;
    loading = true;
    const anchor = Array.from(feed.querySelectorAll<HTMLElement>('article')).find(
      (el) => el.offsetTop >= feed.scrollTop + feed.offsetTop,
    );
    const offset = anchor?.getBoundingClientRect().top ?? 0;
    try {
      const list = await history(mode === 'latest' ? '' : '?' + mode + '=' + id);
      if (version !== historyVersion) return;
      if (mode === 'latest' || mode === 'around') {
        rows = [];
        older = list.length >= 50 || mode === 'around';
        newer = mode === 'around';
      } else if (mode === 'before') older = list.length === 50;
      else newer = list.length === 50;
      combine(list, mode === 'before');
      if (!newer) combine(buffered);
      buffered = [];
      loaded = true;
      draw(mode === 'latest');
      if (mode === 'around') focusMessage(id);
      else if (mode !== 'latest' && anchor) {
        const el = $('[data-id="' + anchor.dataset.id + '"]');
        if (el) feed.scrollTop += el.getBoundingClientRect().top - offset;
      }
    } catch (e) {
      if (version !== historyVersion) return;
      failed(e);
      if (!loaded) setHTML(feed, button('latest', 'Retry loading messages'));
    } finally {
      if (version === historyVersion) {
        loading = false;
        seen();
      }
    }
  }
  function focusMessage(id: string) {
    const el = $('[data-id="' + id + '"]');
    if (!el) return;
    el.scrollIntoView({ block: 'center' });
    el.animate([{ background: 'rgba(var(--ir-accent-rgb),.35)' }, { background: 'transparent' }], 900);
  }
  function receive(m: Message) {
    if (rows.some((x) => x.id === m.id) || buffered.some((x) => x.id === m.id)) return;
    if (m.login !== me.login && compare(m.id, inbox.lastRead) > 0) inbox.unread++;
    if (loading) buffered.push(m);
    else if (loaded && !section.hidden && !newer) {
      const end = bottom();
      if (!end && rows.length >= 150) newer = true;
      else {
        const previous = rows.at(-1);
        const append = previous && !pending.length && rows.length < 150 && compare(m.id, previous.id) > 0;
        combine([m]);
        if (append) {
          const fragment = document.createElement('div');
          setHTML(fragment, render(m, previous, me));
          feed.append(...fragment.childNodes);
          if (end) feed.scrollTop = feed.scrollHeight;
          seen();
        } else draw(end);
      }
    }
    refresh();
  }
  function submit(m: Message) {
    if (!live) return;
    m.pending = 'Sending';
    draw(true);
    socket
      .timeout(8000)
      .emit(
        'message:send',
        { content: m.content, clientMessageId: m.clientMessageId, replyToId: m.replyTo?.id },
        (err: Error | null, res: { message?: Message; error?: string }) => {
          if (!pending.includes(m)) return;
          if (err || !res?.message) {
            m.pending = 'Retry';
            flash(res?.error || 'Delivery unconfirmed');
            draw(true);
            return;
          }
          receive(res.message);
          pending = pending.filter((p) => p !== m);
          draw(true);
        },
      );
  }
  $('form').onsubmit = (e) => {
    e.preventDefault();
    if (!live || input.disabled || !input.value.trim()) return;
    const id = crypto.randomUUID();
    const m: Message = {
      id,
      clientMessageId: id,
      login: me.login,
      role: me.role,
      photo: cachedAvatar(me.login) || photos.get(me.login) || me.photo,
      content: replaceShortcodes(input.value.trim()),
      createdAt: new Date().toISOString(),
      replyTo: answer ? { id: answer.id, login: answer.login, content: answer.content } : null,
    };
    answer = undefined;
    closeSuggest();
    closeEmoji();
    pending.push(m);
    input.value = '';
    input.style.height = '';
    socket.emit('typing:stop');
    if (newer) void page('latest');
    submit(m);
    input.focus();
  };
  let picker: { focus: () => void } | undefined;
  let suggestions: { emoji: string; code: string }[] = [];
  let suggestIndex = 0;
  let suggestRange: [number, number] | null = null;
  const closeEmoji = () => {
    emojiPop.hidden = true;
  };
  const closeSuggest = () => {
    emojiSuggest.hidden = true;
    suggestions = [];
    suggestIndex = 0;
    suggestRange = null;
  };
  const insertText = (text: string, start = input.selectionStart ?? input.value.length, end = input.selectionEnd ?? input.value.length) => {
    const val = input.value;
    input.value = val.slice(0, start) + text + val.slice(end);
    const caret = start + text.length;
    input.setSelectionRange(caret, caret);
    input.style.height = 'auto';
    input.style.height = input.scrollHeight + 'px';
    input.focus();
  };
  const renderSuggest = () => {
    setHTML(
      emojiSuggest,
      suggestions
        .map(
          (s, i) =>
            `<button type="button" role="option" data-es="${i}" class="${i === suggestIndex ? 'active' : ''}" aria-selected="${i === suggestIndex}"><span class="es-e">${esc(s.emoji)}</span><span class="es-c">:${esc(s.code)}:</span></button>`,
        )
        .join(''),
    );
    emojiSuggest.hidden = false;
  };
  const updateSuggest = () => {
    const pos = input.selectionStart ?? input.value.length;
    if (pos !== (input.selectionEnd ?? pos)) {
      closeSuggest();
      return;
    }
    const before = input.value.slice(0, pos);
    const closed = before.match(/(?:^|[\s(]):([a-z0-9_+-]{1,32}):$/i);
    if (closed) {
      const hit = lookupEmoji(closed[1]);
      if (hit) {
        insertText(hit, pos - closed[1].length - 2, pos);
        closeSuggest();
        return;
      }
    }
    const open = before.match(/(?:^|[\s(]):([a-z0-9_+-]{0,32})$/i);
    if (!open) {
      closeSuggest();
      return;
    }
    const hits = searchEmoji(open[1], 8);
    if (!hits.length) {
      closeSuggest();
      return;
    }
    suggestions = hits;
    suggestIndex = 0;
    suggestRange = [pos - open[1].length - 1, pos];
    renderSuggest();
  };
  const applySuggest = (index: number) => {
    const s = suggestions[index];
    if (!s || !suggestRange) return;
    insertText(s.emoji, suggestRange[0], suggestRange[1]);
    closeSuggest();
  };
  emojiSuggest.addEventListener('mousedown', (e) => e.preventDefault());
  emojiSuggest.addEventListener('click', (e) => {
    const btn = (e.target as Element).closest<HTMLElement>('[data-es]');
    if (btn) applySuggest(Number(btn.dataset.es));
  });
  input.addEventListener('click', updateSuggest);
  input.onkeydown = (e) => {
    if (!emojiSuggest.hidden && suggestions.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        suggestIndex = (suggestIndex + (e.key === 'ArrowDown' ? 1 : suggestions.length - 1)) % suggestions.length;
        const buttons = emojiSuggest.querySelectorAll<HTMLElement>('[data-es]');
        buttons.forEach((b, i) => {
          b.classList.toggle('active', i === suggestIndex);
          b.setAttribute('aria-selected', String(i === suggestIndex));
        });
        buttons[suggestIndex]?.scrollIntoView({ block: 'nearest' });
        return;
      }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey && !e.isComposing)) {
        e.preventDefault();
        applySuggest(suggestIndex);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeSuggest();
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      $<HTMLFormElement>('form').requestSubmit();
    }
  };
  input.oninput = () => {
    input.style.height = 'auto';
    input.style.height = input.scrollHeight + 'px';
    updateSuggest();
    if (Date.now() - lastType > 1100) {
      socket.volatile.emit('typing:start');
      lastType = Date.now();
    }
    clearTimeout(typingTimer);
    typingTimer = window.setTimeout(() => socket.volatile.emit('typing:stop'), 3000);
  };
  feed.onscroll = () => {
    if (!popover.hidden) closeMenu();
    if (!userCard.hidden) closeUserCard();
    if (loading || !loaded || section.hidden) return;
    if (feed.scrollTop < 30 && older && rows.length) void page('before', rows[0].id);
    else if (bottom() && newer && rows.length) void page('after', rows.at(-1)!.id);
    else seen();
    refresh();
  };
  let inboxVersion = 0;
  async function syncUnread() {
    const version = ++inboxVersion;
    const latest = await api<Unread>('unread');
    if (version !== inboxVersion) return;
    inbox = latest;
    refresh();
  }
  async function join() {
    const version = ++epoch;
    live = false;
    refresh();
    try {
      const res = await socket.timeout(8000).emitWithAck('join');
      if (res.error) throw new Error(res.error);
      const current = await api<User>('me');
      if (version !== epoch) return;
      me = current;
      await syncUnread();
      if (version !== epoch) return;
      live = true;
      if (me.photo && !photos.has(me.login)) photos.set(me.login, me.photo);
      refresh();
      if (!section.hidden && intro.hidden && !root.activeElement?.matches('input, textarea')) input.focus();
      if (!section.hidden) {
        // Reload moderated content after an outage. Preserve the reading position
        // when browsing old messages instead of marking a long gap as read.
        const anchor = rows.find((m) => {
          const el = $('[data-id="' + m.id + '"]');
          return el && el.getBoundingClientRect().bottom > feed.getBoundingClientRect().top;
        });
        if (anchor && (newer || !bottom() || inbox.unread > 50)) await page('around', anchor.id);
        else await page('latest');
      }
    } catch (e) {
      failed(e);
      window.setTimeout(() => {
        if (version === epoch && socket.connected) void join();
      }, 5000);
    }
  }
  socket.on('connect', join);
  socket.on('disconnect', (reason) => {
    epoch++;
    live = false;
    writers = [];
    aside.hidden = true;
    $('.online').textContent = 'Offline';
    refresh();
    if (reason === 'io server disconnect') {
      window.setTimeout(() => { if (host.isConnected && started) socket.connect(); }, 10000);
    }
  });
  socket.on('connect_error', (e) => {
    if (e.message === 'Unauthorized') dropToken();
  });
  socket.on('chat:error', (e) => {
    if (e === 'Unauthorized') dropToken();
    else flash(e);
  });
  socket.on('presence', (count) => {
    $('.online').textContent = count + ' online';
  });
  socket.on('message:new', receive);
  socket.on('typing:update', (names: string[]) => {
    writers = names.filter((l) => l !== me.login);
    refresh();
  });
  socket.on('read:sync', (id: string) => {
    if (compare(id, inbox.lastRead) > 0) {
      inbox.lastRead = id;
      if (inbox.unread) void syncUnread().catch(failed);
    }
  });
  const gone = (id: string, deleted: boolean) => {
    recentlyHidden.set(id, deleted);
    if (recentlyHidden.size > 500) recentlyHidden.delete(recentlyHidden.keys().next().value!);
    for (const m of [...rows, ...buffered, ...pending]) {
      if (m.id === id) {
        m.content = null;
        m.replyTo = null;
        m.deleted = deleted;
      }
      if (m.replyTo?.id === id) m.replyTo.content = null;
    }
    if (answer?.id === id) answer = undefined;
    if (selected?.id === id) aside.hidden = true;
    draw(bottom());
    void syncUnread().catch(failed);
  };
  socket.on('message:hidden', (id: string) => gone(id, false));
  socket.on('message:deleted', (id: string) => gone(id, true));
  socket.on('role:updated', ({ login, role }) => {
    if (me.login === login) {
      me.role = role;
      aside.hidden = true;
    }
    for (const m of [...rows, ...buffered]) if (m.login === login) m.role = role;
    draw(bottom());
    refresh();
  });
  socket.on('moderation:update', (user: User) => {
    me = user;
    refresh();
  });
  socket.on('status:updated', ({ appearOffline }: { appearOffline: boolean }) => {
    me.appearOffline = appearOffline;
    refresh();
    if (onlineSheetOpen && !aside.hidden) void showOnlineList();
  });
  function closeMenu() {
    popover.hidden = true;
    popover.dataset.for = '';
  }
  function closeUserCard() {
    userCard.hidden = true;
    userCard.dataset.login = '';
  }
  interface UserDetail {
    name?: string;
    image?: string;
    location?: string;
    groups?: string[];
    banner?: string;
    avatar?: string;
    status?: ProfileStatus | null;
    piscine?: ApiPiscine | null;
  }
  type Card = Pick<UserDetail, 'name' | 'image' | 'location' | 'groups'>;
  const userDetails = new Map<string, Promise<UserDetail>>();
  const plainText = (html: string) => new DOMParser().parseFromString(html, 'text/html').body.textContent?.trim() ?? '';
  function loadUserDetail(login: string): Promise<UserDetail> {
    let p = userDetails.get(login);
    if (p) return p;
    p = (async (): Promise<UserDetail> => {
      const intra =
        location.origin === 'https://profile.intra.42.fr'
          ? fetch('/users/' + encodeURIComponent(login) + '?ams=true', {
              credentials: 'include',
              headers: { Accept: 'application/json; charset=utf-8' },
            })
              .then(async (r) => {
                if (!r.ok) return undefined;
                const d = (await r.json()) as {
                  usual_full_name?: string;
                  full_name?: string;
                  location?: string | null;
                  image?: { link?: string; versions?: { large?: string; medium?: string } };
                  groups?: { name: string }[];
                };
                return {
                  name: d.usual_full_name || d.full_name || login,
                  image: d.image?.versions?.medium ?? d.image?.versions?.large ?? d.image?.link ?? undefined,
                  location: d.location ?? undefined,
                  groups: (d.groups ?? []).map((g) => plainText(g.name)).filter(Boolean),
                };
              })
              .catch(() => undefined)
          : Promise.resolve(undefined);
      const [cardRes, profRes] = await Promise.all([
        intra.then((v): Card | undefined | Promise<Card | undefined> => v ?? fetchUserCard(login).catch(() => undefined)),
        fetchProfile(login, ['banner', 'avatar', 'status', 'piscine']).catch(() => undefined),
      ]);
      const parts = profRes?.parts;
      return {
        name: cardRes?.name,
        image: cardRes?.image,
        location: cardRes?.location,
        groups: cardRes?.groups,
        banner: parts?.banner?.url,
        avatar: parts?.avatar ?? undefined,
        status: parts?.status,
        piscine: parts?.piscine,
      };
    })();
    userDetails.set(login, p);
    return p;
  }
  function paintUserCard(login: string, role: Role, detail: UserDetail, anchor: HTMLElement) {
    const photo = cachedAvatar(login) || detail.avatar || detail.image || photos.get(login) || (login === me.login ? me.photo : undefined);
    const bannerStyle = detail.banner && safePhoto(detail.banner) ? ` style="background-image:url(&quot;${esc(detail.banner)}&quot;)"` : '';
    const isOnline = onlineUsers.some((u) => u.login === login) || (login === me.login && !me.appearOffline);
    const statusHtml =
      detail.status && (detail.status.emoji || detail.status.text)
        ? `<div class="uc-status">${esc(detail.status.emoji ?? '')} ${esc(detail.status.text ?? '')}</div>`
        : '';
    const chips: string[] = [];
    if (detail.location) chips.push(`<span class="uc-chip"><i class="uc-dot on"></i>${esc(detail.location)}</span>`);
    else if (isOnline) chips.push(`<span class="uc-chip"><i class="uc-dot on"></i>Online in chat</span>`);
    if (detail.piscine?.label) chips.push(`<span class="uc-chip">Piscine ${esc(detail.piscine.label)}</span>`);
    for (const g of (detail.groups ?? []).slice(0, 3)) chips.push(`<span class="uc-chip">${esc(g)}</span>`);
    const moderate = (me.role === 'owner' && role !== 'owner') || (me.role === 'admin' && role === 'member');
    const roleToggle = me.role === 'owner' && role !== 'owner';
    const modBtns =
      (moderate ? `<button type="button" data-act="mute" data-login="${esc(login)}">Mute</button>` : '') +
      (roleToggle ? `<button type="button" data-act="${role === 'admin' ? 'remove' : 'add'}" data-login="${esc(login)}">${role === 'admin' ? 'Remove admin' : 'Make admin'}</button>` : '');
    setHTML(
      userCard,
      `<div class="uc-banner"${bannerStyle}><button type="button" class="uc-close" data-act="close-card" aria-label="Close profile">${icon('close')}</button></div>
      <div class="uc-head"><span class="uc-avatar">${esc(login[0].toUpperCase())}${safePhoto(photo) ? `<img alt="" src="${esc(photo!)}">` : ''}</span></div>
      <div class="uc-body">
        <div>
          <div class="uc-name">${esc(detail.name || login)}</div>
          <div class="uc-login">@${esc(login)}</div>
        </div>
        ${statusHtml}
        ${chips.length ? `<div class="uc-meta">${chips.join('')}</div>` : ''}
        <div class="uc-actions" data-login="${esc(login)}">
          <a href="${profile(login)}" target="_blank" rel="noopener">View profile ↗</a>
          <button type="button" data-act="copy-login" data-login="${esc(login)}">Copy login</button>
          ${modBtns}
        </div>
      </div>`,
    );
    userCard.hidden = false;
    const b = anchor.getBoundingClientRect();
    const s = section.getBoundingClientRect();
    const h = userCard.offsetHeight;
    let top = b.top - s.top - 10;
    if (top + h > s.height - 12) top = s.height - h - 12;
    top = Math.max(48, top);
    userCard.style.top = top + 'px';
  }
  function openUserCard(login: string, role: Role, anchor: HTMLElement) {
    if (!userCard.hidden && userCard.dataset.login === login) {
      closeUserCard();
      return;
    }
    closeMenu();
    closeEmoji();
    closeSuggest();
    userCard.dataset.login = login;
    paintUserCard(login, role, {}, anchor);
    void loadUserDetail(login).then((detail) => {
      if (!userCard.hidden && userCard.dataset.login === login) paintUserCard(login, role, detail, anchor);
    });
  }
  function close() {
    if (alone) return;
    flushRead();
    closeMenu();
    closeUserCard();
    closeEmoji();
    closeSuggest();
    onlineSheetOpen = false;
    section.hidden = true;
    launch.hidden = false;
    aside.hidden = true;
    host.classList.remove('expanded');
    socket.disconnect(); // only connected while it's open
    started = false;
    launch.focus();
  }
  function sheet(title: string, html: string) {
    closeMenu();
    closeUserCard();
    onlineSheetOpen = false;
    aside.hidden = false;
    setHTML(aside, `<header>${button('back', 'Back', 'back')}<strong>${title}</strong></header>${html}<p role="alert"></p>`);
    aside.querySelector('button')?.focus();
  }
  function renderOnlineList() {
    const rowsHtml = onlineUsers
      .map((u) => {
        const photo = cachedAvatar(u.login) || u.photo || photos.get(u.login);
        if (!photo) void resolvePhoto(u.login);
        return `<div class="row online-row">${avatar(u.login, photo)}<a href="${profile(u.login)}" target="_blank" rel="noopener">${esc(u.login)}</a></div>`;
      })
      .join('');
    sheet(
      `Online · ${onlineUsers.length}`,
      (me.appearOffline ? '<p><small>You are currently appearing offline.</small></p>' : '') +
        (rowsHtml || '<p><small>No one is visibly online right now.</small></p>'),
    );
    onlineSheetOpen = true;
  }
  async function showOnlineList() {
    onlineUsers = await api<OnlineUser[]>('online');
    renderOnlineList();
  }
  const action = (key: string, label: string) => button(key, label);
  function actions(m: Message, anchor: HTMLElement) {
    if (!popover.hidden && popover.dataset.for === m.id) {
      closeMenu();
      return;
    }
    selected = m;
    popover.dataset.for = m.id;
    const moderate = (me.role === 'owner' && m.role !== 'owner') || (me.role === 'admin' && m.role === 'member');
    const roleToggle = me.role === 'owner' && m.role !== 'owner';
    const modItems =
      (moderate ? action('hide', 'Hide message') + action('mute', 'Mute user') : '') +
      (roleToggle ? action(m.role === 'admin' ? 'remove' : 'add', m.role === 'admin' ? 'Remove admin' : 'Make admin') : '');
    setHTML(
      popover,
      `${action('reply', 'Reply')}${action('copy', 'Copy message')}<a href="${profile(m.login)}" target="_blank" rel="noopener">View profile ↗</a>${m.login === me.login ? `<hr>${action('delete', 'Delete message')}` : ''}${modItems ? `<hr>${modItems}` : ''}`,
    );
    popover.hidden = false;
    const b = anchor.getBoundingClientRect();
    const s = section.getBoundingClientRect();
    const w = popover.offsetWidth;
    const h = popover.offsetHeight;
    const left = Math.min(Math.max(8, b.right - s.left - w), Math.max(8, s.width - w - 8));
    let top = b.bottom - s.top + 4;
    if (top + h > s.height - 8) top = b.top - s.top - h - 4;
    top = Math.min(Math.max(8, top), Math.max(8, s.height - h - 8));
    popover.style.left = left + 'px';
    popover.style.top = top + 'px';
    popover.querySelector('button')?.focus();
  }
  async function manage() {
    const admins = me.role === 'owner' ? await api<User[]>('admins') : null;
    const muted = await api<(User & { reason: string })[]>('mutes');
    sheet(
      'Chat management',
      `${
        admins
          ? `<small>OWNER</small><p>mtaheri</p><small>ADMINISTRATORS</small>
     ${admins.map((u) => `<div class="row" data-login="${u.login}">${u.login}${action('remove', 'Remove')}</div>`).join('')}
     <input aria-label="42 login" placeholder="42 login" maxlength="32">${action('lookup', 'Find user')}${action('logs', 'Moderation history')}`
          : ''
      }
     <p>Muted users · ${muted.length}</p>${muted.map((u) => `<div class="row" data-login="${u.login}"><span>${u.login}<br><small>${esc(u.reason)} · ${new Date(u.mutedUntil!).toLocaleString()}</small></span>${action('unmute', 'Unmute')}</div>`).join('')}`,
    );
  }
  let target = '';
  async function handle(key: string, el: HTMLElement) {
    const m = selected;
    switch (key) {
      case 'open':
        launch.hidden = true;
        section.hidden = false;
        host.classList.add('expanded');
        if (!started) {
          started = true;
          socket.connect();
        } else if (live) void page('latest');
        intro.hidden = inbox.introSeen;
        if (intro.hidden) input.focus();
        else intro.querySelector<HTMLElement>('.ok')!.focus();
        return;
      case 'intro-ok':
        intro.hidden = true;
        inbox.introSeen = true;
        input.focus();
        void saveChatPrefs({ introSeen: true }); // not saved: it just shows once more
        return;
      case 'turn-off': {
        const r = await saveChatPrefs({ off: true, introSeen: true });
        if (r.error) {
          intro.querySelector('[role=alert]')!.textContent = r.error;
          return;
        }
        if (alone) window.close();
        restartChat(); // the server says it's off now, so it doesn't come back
        return;
      }
      case 'close':
        close();
        return;
      case 'pop': {
        const w = window.open(WINDOW_URL, 'ir-chat', 'popup,width=420,height=760');
        if (!w) throw new Error('Your browser blocked the chat window');
        w.focus(); // it may have been open already
        close();
        return;
      }
      case 'latest':
        await page('latest');
        return;
      case 'cancel':
        answer = undefined;
        refresh();
        return;
      case 'emoji':
        if (emojiPop.hidden) {
          closeMenu();
          closeSuggest();
          picker ??= mountEmojiPicker(emojiPop, {
            onPick: (emoji) => {
              insertText(emoji);
              closeEmoji();
            },
          });
          emojiPop.hidden = false;
          picker.focus();
        } else {
          closeEmoji();
          input.focus();
        }
        return;
      case 'back':
        onlineSheetOpen = false;
        aside.hidden = true;
        seen();
        return;
      case 'toggle-status': {
        const res = await api<{ appearOffline: boolean }>('me/status', 'PUT', { appearOffline: !me.appearOffline });
        me.appearOffline = res.appearOffline;
        refresh();
        flash(me.appearOffline ? 'You now appear offline' : 'You now appear online');
        if (onlineSheetOpen && !aside.hidden) await showOnlineList();
        return;
      }
      case 'online-list':
        if (live) await showOnlineList();
        return;
      case 'manage':
        await manage();
        return;
      case 'logs': {
        const logs =
          await api<{ actor: string; action: string; target: string; reason: string; at: string; content: string | null }[]>(
            'moderation/logs',
          );
        sheet(
          'Moderation history',
          logs
            .map(
              (l) =>
                `<p><small>${new Date(l.at).toLocaleString()}</small><br>${l.actor} · ${l.action} · ${l.target}<br>${esc(l.reason)}<br>${esc(l.content ?? '')}</p>`,
            )
            .join('') || 'No actions yet',
        );
        return;
      }
      case 'actions':
      case 'jump':
      case 'retry':
      case 'reply-quick':
      case 'copy-quick':
      case 'hide-quick':
      case 'mute-quick': {
        const id = el.closest<HTMLElement>('article')!.dataset.id;
        const row = [...rows, ...pending].find((x) => x.id === id)!;
        if (key === 'actions') actions(row, el);
        if (key === 'retry') submit(row);
        if (key === 'reply-quick') {
          answer = row;
          closeMenu();
          aside.hidden = true;
          refresh();
          input.focus();
        }
        if (key === 'copy-quick') {
          await navigator.clipboard.writeText(row.content!);
          flash('Copied');
        }
        if (key === 'hide-quick') {
          await api('messages/' + row.id + '/hide', 'POST', { reason: 'Moderated' });
          flash('Message hidden');
        }
        if (key === 'mute-quick') {
          selected = row;
          target = row.login;
          sheet(
            'Confirm',
            `<div class="row">${avatar(target, row.photo)} ${target}</div>
            <select aria-label="Duration"><option value="5">5 minutes</option><option value="60">1 hour</option><option value="1440">24 hours</option><option value="10080">7 days</option></select>
            <input placeholder="Reason" aria-label="Reason" maxlength="250">
            ${action('confirm-mute', 'Mute user')}`,
          );
        }
        if (key === 'jump' && row.replyTo) {
          const to = row.replyTo.id;
          if (rows.some((x) => x.id === to)) focusMessage(to);
          else await page('around', to);
        }
        return;
      }
      case 'copy-login':
        await navigator.clipboard.writeText(el.dataset.login!);
        flash('Login copied');
        return;
      case 'close-card':
        closeUserCard();
        return;
      case 'reply':
        answer = m;
        closeMenu();
        aside.hidden = true;
        refresh();
        input.focus();
        return;
      case 'copy':
        await navigator.clipboard.writeText(m!.content!);
        closeMenu();
        aside.hidden = true;
        flash('Copied');
        return;
      case 'delete':
        closeMenu();
        sheet('Delete message?', `<p>${esc(m!.content ?? '')}</p><p><small>Its text is erased for everyone. This can't be undone.</small></p>${action('confirm-delete', 'Delete message')}`);
        return;
      case 'confirm-delete':
        await api('messages/' + m!.id, 'DELETE');
        aside.hidden = true;
        flash('Message deleted');
        return;
      case 'lookup':
      case 'add':
      case 'remove':
      case 'unmute':
      case 'hide':
      case 'mute': {
        closeMenu();
        closeUserCard();
        target =
          key === 'lookup'
            ? $<HTMLInputElement>('aside input').value.trim().toLowerCase()
            : (el.dataset.login ?? el.closest<HTMLElement>('[data-login]')?.dataset.login ?? m!.login);
        if (!/^[a-z0-9-]{1,32}$/.test(target)) throw new Error('Invalid login');
        const user = key === 'lookup' || key === 'add' ? await api<{ photo?: string }>('users/' + target) : null;
        sheet(
          'Confirm',
          `<div class="row">${avatar(target, user?.photo)} ${target}</div>
        ${key === 'mute' ? '<select aria-label="Duration"><option value="5">5 minutes</option><option value="60">1 hour</option><option value="1440">24 hours</option><option value="10080">7 days</option></select>' : ''}
        ${key === 'mute' || key === 'hide' ? '<input placeholder="Reason" aria-label="Reason" maxlength="250">' : ''}
        ${action('confirm-' + (key === 'lookup' ? 'add' : key), user ? 'Make admin' : el.textContent!)}`,
        );
        return;
      }
      case 'confirm-add':
      case 'confirm-remove':
        await api('admins/' + target, key === 'confirm-add' ? 'PUT' : 'DELETE');
        break;
      case 'confirm-unmute':
        await api('mutes/' + target, 'DELETE');
        break;
      case 'confirm-hide':
        await api('messages/' + m!.id + '/hide', 'POST', { reason: $<HTMLInputElement>('aside input').value });
        break;
      case 'confirm-mute':
        await api('mutes/' + target, 'PUT', {
          reason: $<HTMLInputElement>('aside input').value,
          minutes: Number($<HTMLSelectElement>('aside select').value),
        });
        break;
      default:
        return;
    }
    aside.hidden = true;
    flash('Updated');
  }
  root.addEventListener('click', (e) => {
    const t = e.target as Element;
    const cardLink = t.closest<HTMLElement>('[data-act="user-card"]');
    if (cardLink) {
      const ev = e as MouseEvent;
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button !== 0) return;
      e.preventDefault();
      openUserCard(cardLink.dataset.login!, (cardLink.dataset.role as Role) || 'member', cardLink);
      return;
    }
    if (!popover.hidden && !t.closest('.popover') && !t.closest('[data-act="actions"]')) closeMenu();
    if (!userCard.hidden && !t.closest('.user-card') && !t.closest('[data-act="user-card"]')) closeUserCard();
    if (!emojiPop.hidden && !t.closest('.emoji-pop') && !t.closest('[data-act="emoji"]')) closeEmoji();
    if (!emojiSuggest.hidden && !t.closest('.emoji-suggest') && t !== input) closeSuggest();
    const el = t.closest<HTMLElement>('[data-act]');
    if (el)
      void handle(el.dataset.act!, el).catch((err) => {
        if (!aside.hidden) $('aside [role=alert]').textContent = err.message;
        else failed(err);
      });
  });
  root.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if ((e as KeyboardEvent).key === 'Escape') {
      if (!emojiSuggest.hidden) closeSuggest();
      else if (!emojiPop.hidden) closeEmoji();
      else if (!userCard.hidden) closeUserCard();
      else if (!popover.hidden) closeMenu();
      else if (!aside.hidden) aside.hidden = true;
      else if (answer) {
        answer = undefined;
        refresh();
      } else close();
    }
  });
  const setShift = (on: boolean) => host.classList.toggle('ir-shift', on);
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Shift' || e.shiftKey) setShift(true);
    },
    true,
  );
  window.addEventListener(
    'keyup',
    (e) => {
      if (e.key === 'Shift' || !e.shiftKey) setShift(e.shiftKey);
    },
    true,
  );
  window.addEventListener('blur', () => setShift(false));
  root.addEventListener('pointermove', (e) => setShift((e as PointerEvent).shiftKey));
  root.addEventListener(
    'error',
    (e) => {
      if (e.target instanceof HTMLImageElement) e.target.remove();
    },
    true,
  );
  document.addEventListener('visibilitychange', seen);
  // A click elsewhere on the page puts the beta notice away unanswered: it asks again the next time.
  document.addEventListener('pointerdown', (e) => {
    if (host.isConnected && !section.hidden && !intro.hidden && e.target !== host) close();
  });
  window.addEventListener('pagehide', () => {
    flushRead();
    socket.disconnect();
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && started) socket.connect();
  });
  const size = () => {
    const v = window.visualViewport;
    if (v) {
      host.style.setProperty('--vh', v.height + 'px');
      host.style.setProperty('--keyboard', Math.max(0, innerHeight - v.height - v.offsetTop) + 'px');
    }
  };
  const clampSize = (w?: number, h?: number) => {
    const maxW = Math.min(900, window.innerWidth - 32);
    const maxH = window.innerHeight - 24;
    if (w !== undefined) section.style.width = Math.max(320, Math.min(maxW, w)) + 'px';
    if (h !== undefined) section.style.height = Math.max(320, Math.min(maxH, h)) + 'px';
  };
  const onWinResize = () => {
    if (!host.isConnected) {
      window.removeEventListener('resize', onWinResize);
      return;
    }
    if (section.style.width || section.style.height) {
      clampSize(
        section.style.width ? parseFloat(section.style.width) : undefined,
        section.style.height ? parseFloat(section.style.height) : undefined,
      );
    }
  };
  window.addEventListener('resize', onWinResize);
  let drag: { dir: string; startX: number; startY: number; startW: number; startH: number } | undefined;
  for (const el of root.querySelectorAll<HTMLElement>('[data-resize]')) {
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      drag = {
        dir: el.dataset.resize!,
        startX: e.clientX,
        startY: e.clientY,
        startW: section.offsetWidth,
        startH: section.offsetHeight,
      };
      host.classList.add('resizing');
      closeMenu();
      closeUserCard();
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag) return;
      clampSize(
        drag.dir.includes('w') ? drag.startW + (drag.startX - e.clientX) : undefined,
        drag.dir.includes('n') ? drag.startH + (drag.startY - e.clientY) : undefined,
      );
    });
    const stopDrag = () => {
      if (!drag) return;
      drag = undefined;
      host.classList.remove('resizing');
    };
    el.addEventListener('pointerup', stopDrag);
    el.addEventListener('pointercancel', stopDrag);
  }
  window.visualViewport?.addEventListener('resize', size);
  size();
  const ext = (globalThis as any).browser ?? (globalThis as any).chrome;
  const onStorage = (changes: any, area: string) => {
    if (area !== 'local') return;
    // The login changed (other tab, logout, renewal): start over with whatever is there now.
    if (changes.apiToken && changes.apiToken.newValue !== token) restartChat();
  };
  ext?.storage?.onChanged?.addListener(onStorage);
  const muteTimer = setInterval(() => {
    if (me.mutedUntil && Date.parse(me.mutedUntil) <= Date.now()) {
      me.mutedUntil = null;
      refresh();
    }
  }, 1000);
  teardown = () => {
    clearInterval(muteTimer);
    ext?.storage?.onChanged?.removeListener(onStorage);
    socket.disconnect();
    host.remove();
  };
  refresh();
  if (alone) void handle('open', launch);
}
