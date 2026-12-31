import groups from 'virtual:ir-emoji';

interface EmojiEntry {
  emoji: string;
  name: string;
  code: string;
}

const toCode = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');

const ENTRIES: EmojiEntry[] = groups.flatMap(([, list]) =>
  list.map(([emoji, name]) => ({ emoji, name: name.toLowerCase(), code: toCode(name) })),
);

const ALIASES = new Map<string, string>([
  ['smile', '😄'],
  ['grin', '😁'],
  ['joy', '😂'],
  ['rofl', '🤣'],
  ['sweat_smile', '😅'],
  ['wink', '😉'],
  ['blush', '😊'],
  ['heart_eyes', '😍'],
  ['kissing_heart', '😘'],
  ['thinking', '🤔'],
  ['neutral_face', '😐'],
  ['expressionless', '😑'],
  ['unamused', '😒'],
  ['sob', '😭'],
  ['cry', '😢'],
  ['scream', '😱'],
  ['angry', '😠'],
  ['rage', '😡'],
  ['sunglasses', '😎'],
  ['nerd', '🤓'],
  ['clown', '🤡'],
  ['skull', '💀'],
  ['ghost', '👻'],
  ['alien', '👽'],
  ['robot', '🤖'],
  ['poop', '💩'],
  ['fire', '🔥'],
  ['100', '💯'],
  ['sparkles', '✨'],
  ['star', '⭐'],
  ['heart', '❤️'],
  ['broken_heart', '💔'],
  ['tada', '🎉'],
  ['rocket', '🚀'],
  ['wave', '👋'],
  ['+1', '👍'],
  ['thumbsup', '👍'],
  ['-1', '👎'],
  ['thumbsdown', '👎'],
  ['clap', '👏'],
  ['pray', '🙏'],
  ['ok_hand', '👌'],
  ['v', '✌️'],
  ['muscle', '💪'],
  ['eyes', '👀'],
  ['shrug', '🤷'],
  ['coffee', '☕'],
  ['pizza', '🍕'],
  ['beer', '🍺'],
  ['bug', '🐛'],
  ['bulb', '💡'],
  ['check', '✅'],
  ['white_check_mark', '✅'],
  ['x', '❌'],
  ['warning', '⚠️'],
  ['zzz', '💤'],
  ['crown', '👑'],
  ['trophy', '🏆'],
  ['salute', '🫡'],
  ['melting_face', '🫠'],
  ['handshake', '🤝'],
  ['cat', '🐱'],
  ['dog', '🐶'],
  ['lock', '🔒'],
  ['key', '🔑'],
  ['memo', '📝'],
]);

const CODE_TO_EMOJI = new Map<string, string>();
for (const e of ENTRIES) {
  if (e.code && !CODE_TO_EMOJI.has(e.code)) CODE_TO_EMOJI.set(e.code, e.emoji);
}

const ALIAS_LIST = [...ALIASES.entries()];

export function lookupEmoji(code: string): string | undefined {
  const k = code.toLowerCase();
  return ALIASES.get(k) ?? CODE_TO_EMOJI.get(k);
}

const POPULAR = ['smile', 'joy', 'fire', 'heart', '+1', 'tada', 'eyes', 'rocket'];

export function searchEmoji(query: string, limit = 8): { emoji: string; code: string }[] {
  const q = query.toLowerCase().trim();
  if (!q) {
    return POPULAR.flatMap((code) => {
      const emoji = ALIASES.get(code);
      return emoji ? [{ emoji, code }] : [];
    }).slice(0, limit);
  }
  const buckets: { emoji: string; code: string }[][] = [[], [], [], []];
  const seen = new Set<string>();
  const add = (tier: number, emoji: string, code: string) => {
    if (seen.has(emoji)) return;
    seen.add(emoji);
    buckets[tier].push({ emoji, code });
  };
  for (const [alias, emoji] of ALIAS_LIST) {
    if (alias === q) add(0, emoji, alias);
    else if (alias.startsWith(q)) add(1, emoji, alias);
  }
  for (const e of ENTRIES) {
    if (e.code === q) add(0, e.emoji, e.code);
    else if (e.code.startsWith(q)) add(1, e.emoji, e.code);
  }
  for (const e of ENTRIES) {
    if (e.name.split(/\s+/).some((w) => w.startsWith(q))) add(2, e.emoji, e.code);
  }
  for (const [alias, emoji] of ALIAS_LIST) {
    if (alias.includes(q)) add(3, emoji, alias);
  }
  for (const e of ENTRIES) {
    if (e.code.includes(q) || e.name.includes(q)) add(3, e.emoji, e.code);
  }
  return buckets.flat().slice(0, limit);
}

export function replaceShortcodes(text: string): string {
  return text.replace(/(^|[\s(]):([a-z0-9_+-]{1,32}):/gi, (full, prefix: string, code: string) => {
    const emoji = lookupEmoji(code);
    return emoji ? prefix + emoji : full;
  });
}
