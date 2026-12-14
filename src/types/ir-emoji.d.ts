// Built by vite.config.ts (emojiData): [group name, [emoji, name, 1 if it takes skin tones?][]][].
declare module 'virtual:ir-emoji' {
  const groups: [string, ([string, string] | [string, string, 1])[]][];
  export default groups;
}
