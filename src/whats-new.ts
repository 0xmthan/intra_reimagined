// "Updated to x.y.z": a popup on the first intra page after the extension updated, with what
// changed in that version (its CHANGELOG.md section, bundled at build time by vite.config.ts).
// background.ts notes the update (only it can tell one from a first install); closing the popup
// clears the note, so it shows until it's been closed once.
import changelog from 'virtual:ir-changelog';
import { PLANET } from './gate';
import { setHTML } from './html';
import { renderMarkdown } from './markdown';

const KEY = 'updatedTo'; // the version, set by background.ts
const CHANGELOG_URL = 'https://github.com/0xmthan/intra_reimagined/blob/master/CHANGELOG.md';

interface Ext {
  runtime: { getManifest(): { version: string } };
  storage: { local: { get(k: string): Promise<Record<string, unknown>>; remove(k: string): Promise<void> } };
}
const ext = ((globalThis as { browser?: Ext }).browser ?? (globalThis as { chrome?: Ext }).chrome) as Ext | undefined;

export async function showWhatsNew() {
  if (!ext) return;
  const version = ext.runtime.getManifest().version;
  const updated = await ext.storage.local.get(KEY).catch(() => ({}) as Record<string, unknown>);
  if (updated[KEY] !== version || document.querySelector('intra-reimagined-whats-new')) return;

  const host = document.createElement('intra-reimagined-whats-new');
  const root = host.attachShadow({ mode: 'closed' });
  setHTML(
    root,
    `<style>${CSS}</style>
    <div class="backdrop">
      <div class="card" role="dialog" aria-modal="true" aria-labelledby="t">
        <header>
          <div class="logo">${PLANET}</div>
          <div>
            <h2 id="t">Intra Reimagined was updated</h2>
            <p>You're now on version ${version}.</p>
          </div>
        </header>
        <div class="notes" tabindex="0" role="region" aria-label="What changed"></div>
        <div class="actions">
          <a href="${CHANGELOG_URL}" target="_blank" rel="noopener">Full changelog</a>
          <button>Got it</button>
        </div>
      </div>
    </div>`,
  );
  const notes = root.querySelector('.notes')!;
  if (changelog) notes.append(renderMarkdown(changelog));
  else notes.remove(); // released without a changelog entry

  const close = () => {
    document.removeEventListener('keydown', onKey, true);
    host.remove();
    void ext.storage.local.remove(KEY).catch(() => {});
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation(); // not also whatever is open underneath
    close();
  };
  root.querySelector('button')!.addEventListener('click', close);
  root.querySelector('.backdrop')!.addEventListener('click', (e) => e.target === e.currentTarget && close());
  document.addEventListener('keydown', onKey, true);
  document.documentElement.appendChild(host);
  root.querySelector('button')!.focus();
}

const CSS = `
:host { all: initial; }
.backdrop {
  position: fixed; inset: 0; z-index: 2147483647;
  display: grid; place-items: center; padding: 16px;
  background: rgba(8, 10, 14, 0.55); backdrop-filter: blur(6px);
  font: 15px/1.5 futura-pt, Helvetica, Arial, sans-serif; color: var(--ir-text);
  animation: fade 160ms ease-out;
}
.card {
  display: flex; flex-direction: column; box-sizing: border-box;
  width: min(480px, 100%); max-height: min(640px, calc(100vh - 32px));
  border-radius: 16px; overflow: hidden;
  background: var(--ir-surface); border: 1px solid var(--ir-border);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.3);
  animation: rise 200ms cubic-bezier(.2, .8, .2, 1);
}
header { display: flex; align-items: center; gap: 14px; padding: 22px 24px 18px; }
.logo { flex: none; width: 44px; height: 44px; border-radius: 12px; background: #00babc; }
.logo svg { display: block; width: 44px; height: 44px; }
h2 { margin: 0; font-size: 19px; font-weight: 600; line-height: 1.3; }
header p { margin: 2px 0 0; color: var(--ir-muted); }
.notes {
  min-height: 0; overflow-y: auto; scrollbar-width: thin; overflow-wrap: anywhere;
  padding: 16px 24px; border-top: 1px solid var(--ir-border);
}
.notes > :first-child { margin-top: 0; }
.notes > :last-child { margin-bottom: 0; }
h3, h4, h5 { margin: 18px 0 6px; font-size: 15px; font-weight: 600; color: var(--ir-accent-soft); }
.notes p { margin: 0 0 10px; }
ul, ol { margin: 0; padding-left: 20px; color: var(--ir-muted); }
li { margin: 0 0 6px; }
strong { font-weight: 600; color: var(--ir-text); }
code { padding: 1px 5px; border-radius: 5px; background: rgba(var(--ir-ink), 0.08); font: 13px ui-monospace, Menlo, monospace; }
.notes a { color: var(--ir-accent-soft); }
.actions {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 14px 24px; border-top: 1px solid var(--ir-border);
}
.actions a { color: var(--ir-muted); text-decoration: none; }
.actions a:hover { color: var(--ir-text); text-decoration: underline; }
button {
  font: inherit; font-weight: 600; cursor: pointer; padding: 9px 20px;
  border: 0; border-radius: 10px; background: var(--ir-accent); color: #fff;
}
button:hover { filter: brightness(1.08); }
:focus-visible { outline: 2px solid var(--ir-accent); outline-offset: 2px; }
.notes:focus-visible { outline-offset: -2px; }
@keyframes fade { from { opacity: 0; } }
@keyframes rise { from { opacity: 0; transform: translateY(8px) scale(0.98); } }
@media (prefers-reduced-motion: reduce) { .backdrop, .card { animation: none; } }
`;
