import { setHTML } from '../core/html';
import { EMOJI_PICKER_CSS } from '../profile/header/emoji-picker';
import styles from './chat.css?inline';
import { getApiBase } from '../core/api';

export type Role = 'owner' | 'admin' | 'member';
export interface User {
  login: string;
  role: Role;
  photo?: string;
  appearOffline?: boolean;
  mutedUntil: string | null;
}
export interface OnlineUser {
  login: string;
  role: Role;
  photo?: string;
}
export interface Room {
  slug: string;
  name: string;
  topic: string;
  locked: boolean;
  messagesPerMinute: number;
  unread: number;
  lastRead: string;
}
export interface Quote {
  id: string;
  login: string;
  content: string | null;
}
export interface Message extends Quote {
  room: string;
  role: Role;
  photo?: string;
  createdAt: string;
  replyTo: Quote | null;
  clientMessageId: string;
  pending?: 'Sending' | 'Retry';
}
export const esc = (v: string) =>
  v.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const paths = {
  chat: 'M21 11.5a9 9 0 0 1-9 9 10 10 0 0 1-4-.9L3 21l1.4-5A9 9 0 1 1 21 11.5Z M8 10h8M8 14h5',
  down: 'M5 10l7 7 7-7',
  back: 'M14 5l-7 7 7 7',
  close: 'M6 6l12 12M6 18L18 6',
  send: 'M4 4l17 8-17 8 3-8zM7 12h13',
  admin: 'M12 2l8 3v6q0 7-8 11-8-4-8-11V5zM9 12l2 2 4-5',
  owner: 'M3 6l5 5 4-8 4 8 5-5-2 11H5zM6 21h12',
  menu: 'M5 12h1m6 0h1m6 0h1',
  reply: 'M10 6l-6 6 6 6M4 12h9q6 0 7 7',
  smile: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01',
  copy: 'M9 9h10v10H9zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
  trash: 'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6',
  mute: 'M12 1a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3ZM19 10v1a7 7 0 0 1-14 0v-1M2 2l20 20',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1l2-1.5-2-3.5-2.3.9a7.7 7.7 0 0 0-1.7-1L15 3h-6l-.3 2.9a7.7 7.7 0 0 0-1.7 1l-2.3-.9-2 3.5 2 1.5a7.4 7.4 0 0 0 0 2l-2 1.5 2 3.5 2.3-.9a7.7 7.7 0 0 0 1.7 1L9 21h6l.3-2.9a7.7 7.7 0 0 0 1.7-1l2.3.9 2-3.5-2-1.5a7.4 7.4 0 0 0 .1-1Z',
  lock: 'M6 11h12v9H6zM8 11V7a4 4 0 0 1 8 0v4',
};
export const icon = (key: keyof typeof paths) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[key]}"/></svg>`;
export const button = (action: string, label: string, glyph?: keyof typeof paths) =>
  `<button type="button" data-act="${action}" title="${label}" aria-label="${label}">${glyph ? icon(glyph) : label}</button>`;
export function panel() {
  const host = document.createElement('div');
  host.id = 'ir-chat';
  const root = host.attachShadow({ mode: 'closed' });
  setHTML(
    root,
    `<style>${EMOJI_PICKER_CSS}${styles}</style>
 <button class="launch" data-act="open" aria-label="Open chat">${icon('chat')} Chat <i></i><b hidden></b></button>
 <section hidden aria-label="Chat">
 <div class="resize-handle resize-n" data-resize="n" aria-hidden="true"></div><div class="resize-handle resize-w" data-resize="w" aria-hidden="true"></div><div class="resize-handle resize-nw" data-resize="nw" aria-hidden="true"></div>
 <header>${icon('chat')}<select aria-label="Channel"></select><span class="room-tools" hidden>${button('room-settings', 'Channel settings', 'settings')}</span><button type="button" class="online-btn" data-act="online-list" title="View online users" aria-label="View online users"><i></i><small class="online">Connecting…</small></button><button type="button" class="status-pill" data-act="toggle-status" title="Visible as online — click to appear offline" aria-label="Toggle online status"><i></i><span>Online</span></button><span class="tools">${button('manage', 'Management', 'admin')}</span>${button('close', 'Minimize', 'down')}</header>
 <div class="channel-bar" hidden></div>
 <div class="feed" tabindex="0" aria-label="Messages"></div>
 <button data-act="latest" class="latest" hidden>↓ New messages</button>
 <footer><small class="status" role="status"></small>
 <div class="reply" hidden></div>
 <div class="emoji-suggest" role="listbox" hidden></div>
 <div class="emoji-pop ep" hidden></div>
 <form><textarea rows="1" maxlength="2000" placeholder="Message #general…" aria-label="Message"></textarea><button type="button" data-act="emoji" class="emoji-btn" title="Emoji" aria-label="Emoji">${icon('smile')}</button><button aria-label="Send" class="send">${icon('send')}</button></form></footer>
 <div class="popover" role="menu" hidden></div>
 <div class="user-card" role="dialog" aria-label="User profile" hidden></div>
 <aside hidden></aside>
 </section>`,
  );
  document.body.append(host);
  return root;
}
const AVATAR_PATH = /^\/avatars\/[a-f0-9]{64}\.(png|jpg|gif|webp)$/;
export const safePhoto = (photo?: string) => {
  if (!photo) return false;
  if (/^https:\/\/[\w.-]+\.intra\.42\.fr\//.test(photo)) return true;
  return !!getApiBase() && photo.startsWith(getApiBase()) && AVATAR_PATH.test(photo.slice(getApiBase().length));
};
export const avatar = (login: string, photo?: string) =>
  `<span class="avatar">${esc(login[0].toUpperCase())}${safePhoto(photo) ? `<img alt="" loading="lazy" src="${esc(photo!)}">` : ''}</span>`;
export const profile = (login: string) => 'https://profile.intra.42.fr/users/' + encodeURIComponent(login);
export function dateLabel(date: Date) {
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return 'Today';
  now.setDate(now.getDate() - 1);
  return date.toDateString() === now.toDateString() ? 'Yesterday' : date.toLocaleDateString();
}
export function render(m: Message, prev: Message | undefined, me: User) {
  const date = new Date(m.createdAt),
    own = m.login === me.login;
  const day = !prev || date.toDateString() !== new Date(prev.createdAt).toDateString();
  const group = !day && prev?.login === m.login && date.getTime() - Date.parse(prev.createdAt) < 300000;
  const badge = m.role === 'member' ? '' : `<em class="${m.role}">${icon(m.role)}${m.role}</em>`;
  const link = profile(m.login);
  const moderate = (me.role === 'owner' && m.role !== 'owner') || (me.role === 'admin' && m.role === 'member');
  const acts =
    m.pending || m.content === null
      ? ''
      : `<div class="msg-acts"><span class="quick-acts">${button('reply-quick', 'Reply (Shift)', 'reply')}${button('copy-quick', 'Copy message (Shift)', 'copy')}${moderate ? `<button type="button" class="danger" data-act="hide-quick" title="Hide message immediately (Shift)" aria-label="Hide message">${icon('trash')}</button>${button('mute-quick', 'Mute user (Shift)', 'mute')}` : ''}</span>${button('actions', 'Message actions', 'menu')}</div>`;
  return `${day ? `<div class="date">${dateLabel(date)}</div>` : ''}
 <article class="${own ? 'own' : ''} ${group ? 'group' : ''}" data-id="${m.id}">
 ${group ? '' : `<a href="${link}" data-act="user-card" data-login="${esc(m.login)}" data-role="${m.role}">${avatar(m.login, m.photo)}</a>`}
 <div class="body">
 ${group ? '' : `<div class="by"><a href="${link}" data-act="user-card" data-login="${esc(m.login)}" data-role="${m.role}">${esc(m.login)}</a>${badge}</div>`}
 ${m.replyTo ? `<button class="quote" data-act="jump"><strong>${esc(m.replyTo.login)}</strong> ${esc(m.replyTo.content ?? 'Message hidden')}</button>` : ''}
 <div class="msg-line"><div class="text">${m.content === null ? '<small>Message hidden by a moderator</small>' : esc(m.content)}</div><time>${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} ${m.pending === 'Retry' ? button('retry', 'Retry') : (m.pending ?? (own ? '✓' : ''))}</time></div>
 </div>${acts}</article>`;
}
