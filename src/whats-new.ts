// "Updated to x.y.z": a popup on the first intra page after the extension updated, with what
// changed in that version (its CHANGELOG.md section, bundled at build time by vite.config.ts).
// background.ts notes the update (only it can tell one from a first install); closing the popup
// clears the note, so it shows until it's been closed once.
import changelog from 'virtual:ir-changelog';
import { PLANET } from './gate';
import { renderMarkdown } from './markdown';
import { showPopup } from './popup';

const KEY = 'updatedTo'; // the version, set by background.ts
const CHANGELOG_URL = 'https://github.com/0xmthan/intra_reimagined/blob/master/CHANGELOG.md';

interface Ext {
  runtime: { getManifest(): { version: string } };
  storage: { local: { get(k: string): Promise<Record<string, unknown>>; remove(k: string): Promise<void> } };
}
const ext = ((globalThis as { browser?: Ext }).browser ?? (globalThis as { chrome?: Ext }).chrome) as Ext | undefined;

/** Resolves once there's nothing (more) to show. */
export async function showWhatsNew() {
  if (!ext) return;
  const version = ext.runtime.getManifest().version;
  const updated = await ext.storage.local.get(KEY).catch(() => ({}) as Record<string, unknown>);
  if (updated[KEY] !== version) return;
  await showPopup({
    label: 'Intra Reimagined was updated',
    head: `<div class="logo">${PLANET}</div><div><h2>Intra Reimagined was updated</h2><p>You're now on version ${version}.</p></div>`,
    content: changelog ? renderMarkdown(changelog) : undefined, // none: released without a changelog entry
    css: CSS,
    button: 'Got it',
    link: { label: 'Full changelog', href: CHANGELOG_URL },
  });
  await ext.storage.local.remove(KEY).catch(() => {});
}

const CSS = `
header { display: flex; align-items: center; gap: 14px; }
.logo { flex: none; width: 44px; height: 44px; border-radius: 12px; background: #00babc; }
.logo svg { display: block; width: 44px; height: 44px; }
h2 { margin: 0; font-size: 19px; font-weight: 600; line-height: 1.3; }
header p { margin: 2px 0 0; color: var(--ir-muted); }
.content > :first-child { margin-top: 0; }
.content > :last-child { margin-bottom: 0; }
h3, h4, h5 { margin: 18px 0 6px; font-size: 15px; font-weight: 600; color: var(--ir-accent-soft); }
.content p { margin: 0 0 10px; }
ul, ol { margin: 0; padding-left: 20px; color: var(--ir-muted); }
li { margin: 0 0 6px; }
strong { font-weight: 600; color: var(--ir-text); }
code { padding: 1px 5px; border-radius: 5px; background: rgba(var(--ir-ink), 0.08); font: 13px ui-monospace, Menlo, monospace; }
.content a { color: var(--ir-accent-soft); }
`;
