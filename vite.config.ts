import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { defineConfig, type Plugin } from 'vite';

const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };

/** dist/manifest.json takes its version from package.json, the single source of truth. */
function manifest(): Plugin {
  return {
    name: 'ir-manifest',
    closeBundle() {
      const path = 'dist/manifest.json';
      const m = JSON.parse(readFileSync(path, 'utf8'));
      m.version = pkg.version;
      writeFileSync(path, JSON.stringify(m, null, 2) + '\n');
    },
  };
}

/** `virtual:ir-emoji`: the status editor's emoji list (src/profile/header/emoji-picker.ts), built from
 * unicode-emoji-json down to what the picker needs: [group, [[emoji, name, skin tones?], …]][].
 * Emoji newer than 15.0 are left out: most systems can't draw them yet. */
function emojiData(): Plugin {
  const id = 'virtual:ir-emoji';
  type Group = { name: string; emojis: { emoji: string; name: string; skin_tone_support: boolean; emoji_version: string }[] };
  return {
    name: 'ir-emoji',
    resolveId: (s) => (s === id ? '\0' + id : undefined),
    load(s) {
      if (s !== '\0' + id) return;
      const groups = createRequire(import.meta.url)('unicode-emoji-json/data-by-group.json') as Group[];
      const out = groups
        .filter((g) => g.name !== 'Component')
        .map((g) => [g.name, g.emojis.filter((e) => Number(e.emoji_version) <= 15).map((e) => (e.skin_tone_support ? [e.emoji, e.name, 1] : [e.emoji, e.name]))]);
      return `export default ${JSON.stringify(out)};`;
    },
  };
}

/** `virtual:ir-changelog`: CHANGELOG.md's released versions, newest first, for the popup after an update
 * and the settings' changelog (src/news/whats-new.ts). Without the commits links and the "Code" parts, which are for developers. */
function changelog(): Plugin {
  const id = 'virtual:ir-changelog';
  return {
    name: 'ir-changelog',
    resolveId: (s) => (s === id ? '\0' + id : undefined),
    load(s) {
      if (s !== '\0' + id) return;
      const out = readFileSync('CHANGELOG.md', 'utf8')
        .split(/^## /m)
        .flatMap((section) => {
          const [, version, date] = section.match(/^(\d+\.\d+\.\d+) - (\d{4}-\d{2}-\d{2})\s*\n/) ?? [];
          if (!version) return []; // the intro, or "Unreleased"
          const notes = section
            .replace(/^.*\n/, '') // the version's heading
            .replace(/^\[All commits\]\(.*\)$/m, '')
            .split(/^(?=### )/m)
            .filter((part) => !/^### Code\s/.test(part))
            .join('')
            .trim();
          return [{ version, date, notes }];
        });
      if (!out.some((v) => v.version === pkg.version)) this.warn(`CHANGELOG.md has no "## ${pkg.version} - <date>" section: the update popup won't say what changed.`);
      return `export default ${JSON.stringify(out)};`;
    },
  };
}

// Two self-contained IIFE scripts, built one at a time (lib mode can't make several IIFEs at
// once): the content script (default) and the background script (IR_ENTRY=background).
const NAMES = { content: 'IntraReimagined', background: 'IntraReimaginedBackground' };
const entry = (process.env.IR_ENTRY || 'content') as keyof typeof NAMES;

export default defineConfig(({ mode }) => ({
  plugins: [manifest(), emojiData(), changelog(), {
    name: 'extension-safe-engine-globals',
    transform(code, id) {
      // Engine.IO's legacy global fallback uses dynamic code, forbidden in MV3.
      if (/\/engine\.io-client\/build\/esm(-debug)?\/globals\.js$/.test(id)) {
        return code.replace('Function("return this")()', 'globalThis');
      }
    },
  }],
  build: {
    outDir: 'dist',
    emptyOutDir: false, // the builds share dist/; `pnpm build` clears it first
    sourcemap: mode === 'development' ? 'inline' : false,
    minify: mode !== 'development',
    lib: {
      entry: `src/${entry}.ts`,
      formats: ['iife'],
      name: NAMES[entry],
      fileName: () => `${entry}.js`,
    },
  },
}));
