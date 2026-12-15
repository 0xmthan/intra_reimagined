// Profile status: a short note (an emoji and/or a line of text) shown above someone's photo to
// everyone using the extension, like a Discord or WhatsApp status. Optionally it clears itself.
//
// The text is untrusted and shown on other people's screens, so it is checked here, not only in
// the extension: plain text only, one line, no control or bidi-override characters, bounded size.

export const MAX_TEXT = 80;
/** The longest a status can be set to last; "never clears" is expiresAt null. */
export const MAX_TTL = 7 * 86_400_000;

export interface Status {
  emoji: string | null;
  text: string | null;
  /** ms since epoch; null = stays until changed. */
  expiresAt: number | null;
}

export class StatusError extends Error {}

const graphemes = (s: string) => [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(s)];
// Control characters, and the format characters that can reorder or hide text (bidi overrides,
// isolates, zero-width spaces…). ZWJ (U+200D) and variation selectors stay: emoji need them.
const UNSAFE = /[\p{Cc}؜​‌‎‏‪-‮⁠-⁤⁦-⁩﻿]/u;
const PICTO = /\p{Extended_Pictographic}|\p{Regional_Indicator}|^[0-9#*]️?⃣$/u; // the last: keycaps (1️⃣)
// Characters that draw nothing on their own (fillers, joiners, soft hyphens, the blank braille cell…).
const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\s\u2800]/gu;

/** Checks and normalizes a PUT /v1/me/status body. Throws StatusError with a message for the user. */
export function parseStatus(body: unknown, now = Date.now()): Status {
  if (!body || typeof body !== 'object') throw new StatusError('expected { emoji, text, expiresAt }');
  const b = body as { emoji?: unknown; text?: unknown; expiresAt?: unknown };

  let emoji: string | null = null;
  if (b.emoji != null && b.emoji !== '') {
    if (typeof b.emoji !== 'string' || b.emoji.length > 32) throw new StatusError('emoji: one emoji');
    const e = b.emoji.trim();
    if (graphemes(e).length !== 1 || !PICTO.test(e) || UNSAFE.test(e)) throw new StatusError('emoji: one emoji');
    emoji = e;
  }

  let text: string | null = null;
  if (b.text != null && b.text !== '') {
    if (typeof b.text !== 'string' || b.text.length > MAX_TEXT * 4) throw new StatusError(`text: up to ${MAX_TEXT} characters`);
    if (UNSAFE.test(b.text.replace(/[\t\n\r]/g, ' '))) throw new StatusError('text: plain text only');
    const t = b.text.replace(/\s+/g, ' ').trim();
    if (graphemes(t).length > MAX_TEXT) throw new StatusError(`text: up to ${MAX_TEXT} characters`);
    text = t.replace(INVISIBLE, '') ? t : null; // nothing to see = no text
  }

  if (!emoji && !text) throw new StatusError('an emoji or some text');

  let expiresAt: number | null = null;
  if (b.expiresAt != null) {
    if (typeof b.expiresAt !== 'number' || !Number.isFinite(b.expiresAt)) throw new StatusError('expiresAt: a time in ms, or null');
    if (b.expiresAt <= now) throw new StatusError('expiresAt: must be in the future');
    if (b.expiresAt > now + MAX_TTL + 60_000) throw new StatusError('expiresAt: at most 7 days ahead');
    expiresAt = Math.round(b.expiresAt);
  }
  return { emoji, text, expiresAt };
}
