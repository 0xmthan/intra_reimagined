// Searches a campus's events by name, then description (GET /v1/events/search).
// Case, accents and the Turkish ı don't matter, and every word typed has to be somewhere in the event.
// Best first: the name starts with the query; its words start with the query's; they're anywhere in
// the name; partly in the name, the rest in the description; only in the description. Within each,
// what's still to come (soonest first), then past events (latest first).

/** [start, end) positions in a text, for highlighting. */
export type Span = [number, number];

export interface Searchable {
  name: string;
  description: string; // plain text
  begin: number; // ms
  end: number | null;
}

export interface Match<E> {
  event: E;
  nameHits: Span[];
  /** The part of the description that matched, when the name alone didn't. */
  snippet: { text: string; hits: Span[] } | null;
}

const MAX_WORDS = 8;
const SNIPPET_BEFORE = 50;
const SNIPPET_AFTER = 110;
const SPECIAL: Record<string, string> = { ı: 'i', ø: 'o', ł: 'l', đ: 'd', ß: 'ss', œ: 'oe', æ: 'ae' };
const WORD_CHAR = /[\p{L}\p{N}]/u;

const foldChar = (c: string) => {
  const f = c.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '');
  return SPECIAL[f] ?? f;
};
const fold = (s: string) => Array.from(s, foldChar).join('');

/** 42's descriptions are markdown, sometimes with HTML: just the words, on one line. */
export function plainText(s: string | null | undefined): string {
  return (s ?? '')
    .replaceAll('\0', '') // Postgres can't store it in jsonb
    .toWellFormed()
    .replace(/<\/?[a-z][^>]*>/gi, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ') // images
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // links: their text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/gi, '&')
    .replace(/^\s*(?:#{1,6}|>|[-+])\s+/gm, '') // headings, quotes, lists
    .replace(/\*+|`+|~~|__/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Where `words` are in `text`, as positions in the original (folding can change its length). */
function spans(text: string, words: string[]): Span[] {
  let folded = '';
  const from: number[] = []; // folded position → where its character starts and ends in `text`
  const to: number[] = [];
  let at = 0;
  for (const c of text) {
    const f = foldChar(c);
    for (let i = 0; i < f.length; i++) {
      from.push(at);
      to.push(at + c.length);
    }
    folded += f;
    at += c.length;
  }
  const found: Span[] = [];
  for (const w of words) {
    for (let i = folded.indexOf(w); i >= 0; i = folded.indexOf(w, i + w.length)) found.push([from[i], to[i + w.length - 1]]);
  }
  found.sort((a, b) => a[0] - b[0]);
  const merged: Span[] = [];
  for (const s of found) {
    const last = merged.at(-1);
    if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]);
    else merged.push(s);
  }
  return merged;
}

function snippet(text: string, words: string[]): Match<unknown>['snippet'] {
  const all = spans(text, words);
  if (!all.length) return null;
  let start = Math.max(0, all[0][0] - SNIPPET_BEFORE);
  let end = Math.min(text.length, all[0][1] + SNIPPET_AFTER);
  // Whole words at both ends (a very long one is cut).
  if (start > 0) {
    const space = text.indexOf(' ', start);
    start = space >= 0 && space < all[0][0] ? space + 1 : all[0][0];
  }
  if (end < text.length) {
    const space = text.lastIndexOf(' ', end);
    if (space >= all[0][1]) end = space;
  }
  const lead = start > 0 ? '…' : '';
  const shift = lead.length - start;
  return {
    text: `${lead}${text.slice(start, end)}${end < text.length ? '…' : ''}`.toWellFormed(),
    hits: all.filter((s) => s[1] <= end).map(([a, b]) => [a + shift, b + shift]),
  };
}

/** Is `word` in `text` at the start of a word? */
function startsWord(text: string, word: string) {
  for (let i = text.indexOf(word); i >= 0; i = text.indexOf(word, i + 1)) {
    if (i === 0 || !WORD_CHAR.test(text[i - 1])) return true;
  }
  return false;
}

/** Each event's folded texts, made once (an event is replaced, never changed). */
const foldedTexts = new WeakMap<Searchable, { name: string; description: string }>();
function textsOf(e: Searchable) {
  let t = foldedTexts.get(e);
  if (!t) foldedTexts.set(e, (t = { name: fold(e.name).trim(), description: fold(e.description) }));
  return t;
}

export function searchEvents<E extends Searchable>(events: Iterable<E>, query: string, limit: number, now = Date.now()): { total: number; matches: Match<E>[] } {
  const phrase = fold(query).replace(/\s+/g, ' ').trim();
  const words = [...new Set(phrase.split(' '))].filter(Boolean).slice(0, MAX_WORDS);
  if (!words.length) return { total: 0, matches: [] };

  const found: { e: E; rank: number; past: boolean }[] = [];
  for (const e of events) {
    const { name, description } = textsOf(e);
    const inName = words.filter((w) => name.includes(w)).length;
    if (inName < words.length && !words.every((w) => name.includes(w) || description.includes(w))) continue;
    const rank =
      inName === words.length ? (name.startsWith(phrase) ? 0 : words.every((w) => startsWord(name, w)) ? 1 : 2)
      : inName ? 3
      : 4;
    found.push({ e, rank, past: (e.end ?? e.begin) < now });
  }
  found.sort((a, b) => a.rank - b.rank || Number(a.past) - Number(b.past) || (a.past ? b.e.begin - a.e.begin : a.e.begin - b.e.begin));
  return {
    total: found.length,
    matches: found.slice(0, limit).map(({ e, rank }) => {
      const name = textsOf(e).name;
      return { event: e, nameHits: spans(e.name, words), snippet: rank >= 3 ? snippet(e.description, words.filter((w) => !name.includes(w))) : null };
    }),
  };
}
