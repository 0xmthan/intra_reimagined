// Our own announcements: what an admin publishes from the extension's admin panel, and who gets it.
// Checked here, not only in the extension. The body is Markdown, rendered by the extension (never as HTML).
export const MAX_TITLE = 120;
export const MAX_BODY = 4000;
export const MAX_SOURCE = 60;
export const MAX_LOGINS = 2000;
const MAX_AHEAD = 366 * 86_400_000;

/** Who it comes from. `coalition`: that coalition's leaders; `other`: whatever sourceName says. */
export const SOURCES = ['ir', 'council', 'coalition', 'other'] as const;
/** Who gets it. `only` / `except` go by `logins`; `coalition` by `coalition`, at campusId. */
export const AUDIENCES = ['everyone', 'only', 'except', 'coalition'] as const;

export interface AnnouncementInput {
  source: (typeof SOURCES)[number];
  /** The coalition's name, or the custom sender; null for the others. */
  sourceName: string | null;
  title: string;
  body: string;
  /** The poster's hash in announcement_images. */
  image: string | null;
  /** Also shown once as a popup. */
  important: boolean;
  audience: (typeof AUDIENCES)[number];
  /** Only students of this campus; null = any campus. */
  campusId: number | null;
  logins: string[];
  coalition: string | null;
  startsAt: Date;
  endsAt: Date;
}

export interface Announcement extends AnnouncementInput {
  id: number;
  author: string;
  imageType: string | null;
}

export class AnnouncementError extends Error {}
const bad = (message: string) => new AnnouncementError(message);

// Control characters (but tabs and newlines), and the ones that reorder or hide text.
const UNSAFE = /(?![\t\n])[\p{Cc}؜​‎‏‪-‮⁠-⁤⁦-⁩﻿]/gu;
const text = (v: unknown, name: string, max: number) => {
  if (typeof v !== 'string') throw bad(`${name} is missing.`);
  const t = v.replace(/\r\n?/g, '\n').replace(UNSAFE, '').trim();
  if (!t) throw bad(`${name} is missing.`);
  if (t.length > max) throw bad(`${name}: up to ${max} characters.`);
  return t;
};
const line = (v: unknown, name: string, max: number) => text(typeof v === 'string' ? v.replace(/\s+/g, ' ') : v, name, max);
const time = (v: unknown, name: string) => {
  if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > 8e15) throw bad(`${name} is missing.`);
  return v;
};

/** Checks a POST /v1/admin/announcements body; `campusId` is the admin's. Throws AnnouncementError with a message for them. */
export function parseAnnouncement(body: unknown, campusId: number | null, now = Date.now()): AnnouncementInput {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const source = SOURCES.find((s) => s === b.source);
  if (!source) throw bad('Pick who it comes from.');
  const audience = AUDIENCES.find((a) => a === b.audience);
  if (!audience) throw bad('Pick who gets it.');

  let logins: string[] = [];
  if (audience === 'only' || audience === 'except') {
    if (!Array.isArray(b.logins) || !b.logins.every((l) => typeof l === 'string')) throw bad('The list of logins is missing.');
    logins = [...new Set((b.logins as string[]).map((l) => l.trim().toLowerCase()).filter(Boolean))];
    if (!logins.length) throw bad('Add at least one login to the list.');
    if (logins.length > MAX_LOGINS) throw bad(`Up to ${MAX_LOGINS} logins.`);
    const wrong = logins.find((l) => !/^[a-z0-9-]{1,32}$/.test(l));
    if (wrong) throw bad(`"${wrong.slice(0, 40)}" isn't a login.`);
  }

  // A list already says exactly who; a coalition belongs to a campus; the rest can go to every campus.
  const here = audience === 'coalition' || (audience !== 'only' && b.allCampuses !== true);
  if (here && campusId === null) throw bad("Your campus isn't known yet. Try again in a moment.");

  const image = b.image ?? null;
  if (image !== null && (typeof image !== 'string' || !/^[a-f0-9]{64}$/.test(image))) throw bad('The poster is invalid.');

  const startsAt = Math.max(now, b.startsAt == null ? now : time(b.startsAt, 'The start time'));
  const endsAt = time(b.endsAt, 'The end time');
  if (endsAt <= startsAt) throw bad('It has to end after it starts, and in the future.');
  if (endsAt > now + MAX_AHEAD) throw bad('It can end at most a year from now.');

  return {
    source,
    sourceName: source === 'coalition' ? line(b.sourceName, 'The coalition it comes from', MAX_SOURCE) : source === 'other' ? line(b.sourceName, "The sender's name", MAX_SOURCE) : null,
    title: line(b.title, 'The title', MAX_TITLE),
    body: text(b.body, 'The description', MAX_BODY),
    image,
    important: b.important === true,
    audience,
    campusId: here ? campusId : null,
    logins,
    coalition: audience === 'coalition' ? line(b.coalition, 'The coalition that gets it', MAX_SOURCE) : null,
    startsAt: new Date(startsAt),
    endsAt: new Date(endsAt),
  };
}

/** Whether `viewer` gets it. Unknown campus or coalition = no, for the ones that go by it. */
export function isFor(a: AnnouncementInput, viewer: { login: string; campusId?: number | null; coalition?: string }): boolean {
  if (a.campusId !== null && a.campusId !== viewer.campusId) return false;
  switch (a.audience) {
    case 'everyone':
      return true;
    case 'only':
      return a.logins.includes(viewer.login);
    case 'except':
      return !a.logins.includes(viewer.login);
    case 'coalition':
      return !!viewer.coalition && a.coalition === viewer.coalition;
  }
}
