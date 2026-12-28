// "Updated to x.y.z": a popup on the first intra page after the extension updated, with what
// changed in that version (its CHANGELOG.md section, bundled at build time by vite.config.ts).
// background.ts notes the update (only it can tell one from a first install); closing the popup
// clears the note, so it shows until it's been closed once.
// The settings page opens the same popup with every version (showChangelog).
import changelog from 'virtual:ir-changelog';
import { LOGO } from '../core/logo';
import { renderMarkdown } from '../core/markdown';
import { showPopup } from '../ui/popup';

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
  const notes = changelog.find((v) => v.version === version)?.notes;
  await showPopup({
    label: 'Intra Reimagined was updated',
    head: `<div class="logo">${LOGO}</div><div><h2>Intra Reimagined was updated</h2><p>You're now on version ${version}.</p></div>`,
    content: notes ? renderMarkdown(notes) : undefined, // none: released without a changelog entry
    css: CSS,
    button: 'Got it',
    link: { label: 'Full changelog', href: CHANGELOG_URL },
  });
  await ext.storage.local.remove(KEY).catch(() => {});
}

/** Every version's changes, newest first; the installed one is marked. */
export function showChangelog() {
  const installed = ext?.runtime.getManifest().version;
  const content = document.createDocumentFragment();
  for (const v of changelog) {
    if (!v.notes) continue;
    const section = document.createElement('section');
    const head = document.createElement('div');
    head.className = 'version';
    const name = document.createElement('h3');
    name.textContent = v.version;
    head.append(name);
    if (v.version === installed) {
      const tag = document.createElement('span');
      tag.className = 'installed';
      tag.textContent = 'Installed';
      head.append(tag);
    }
    const date = document.createElement('time');
    date.dateTime = v.date;
    date.textContent = new Date(`${v.date}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    head.append(date);
    section.append(head, renderMarkdown(v.notes));
    content.append(section);
  }
  return showPopup({
    label: 'Changelog',
    head: `<div class="logo">${LOGO}</div><div><h2>Changelog</h2><p>What changed in each version.</p></div>`,
    content,
    css: CSS,
    button: 'Close',
    link: { label: 'View on GitHub', href: CHANGELOG_URL },
  });
}

const CSS = `
header { display: flex; align-items: center; gap: 14px; }
.logo { flex: none; width: 44px; height: 44px; border-radius: 12px; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.12); }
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
section + section { margin-top: 22px; padding-top: 20px; border-top: 1px solid var(--ir-border); }
.version { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.version h3 { margin: 0; font-size: 17px; color: var(--ir-text); }
.version time { margin-left: auto; font-size: 13px; color: var(--ir-faint); }
.version + * { margin-top: 0; }
.installed { padding: 1px 8px; border-radius: 99px; background: rgba(var(--ir-accent-rgb), 0.14); color: var(--ir-accent-soft); font-size: 12px; font-weight: 600; }
`;
