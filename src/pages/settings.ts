// Settings: a gear in intra's left icon sidebar that opens intra's own settings page
// (/users/<login>/edit), where we add an "Intra Reimagined" entry to its side menu.
import { setHTML } from '../core/html';
import { myLogin } from '../core/me';
import { installUrl, updateInfo } from '../core/update';
import { fetchCoalition, fetchContributors, fetchIrUser, saveAnnouncementPopups, saveIrHidden, saveIrTheme, saveOwnThemeOnly } from '../profile/data';
import { IR_MARK, IR_MARK_GOLD } from '../profile/header/hero';
import { ACCENTS, MODES, coalitionColor, currentAccent, currentMode, hasMainCoalition, rememberCoalitionColor, setPref } from '../theme/theme';
import { chatPrefs, saveChatPrefs } from '../chat/prefs';
import { setOff } from '../core/switches';
import { showChangelog } from '../news/whats-new';

/** The installed version, from the manifest (vite.config.ts copies it from package.json). */
const VERSION = ((globalThis as { browser?: { runtime: { getManifest(): { version: string } } } }).browser ??
  (globalThis as { chrome?: { runtime: { getManifest(): { version: string } } } }).chrome)?.runtime.getManifest().version;

const BUTTON_ID = 'ir-settings-button';
const PILL_ID = 'ir-settings-pill';
const SECTION_ID = 'ir-settings-section';
const HASH = '#intra-reimagined';

// intra's own settings pages: they all share the stacked "SETTINGS" side menu.
const SETTINGS_PATHS = [
  /^\/users\/[^/]+\/edit\/?$/,
  /^\/gitlab_users/,
  /^\/languages/,
  /^\/mails/,
  /^\/securities/,
  /^\/oauth\/applications/,
  /^\/expertises_users/,
  /^\/v3_early_access/,
];

const onProfileSite = () => location.origin === 'https://profile.intra.42.fr';
const onSettingsPage = () => onProfileSite() && SETTINGS_PATHS.some((re) => re.test(location.pathname));
const onEditPage = () => onProfileSite() && /^\/users\/[^/]+\/edit\/?$/.test(location.pathname);

export function settingsUrl() {
  return `https://profile.intra.42.fr/users/${myLogin() ?? 'me'}/edit${HASH}`;
}

export function addSettingsButton() {
  const list = document.querySelector('.main-left-navbar > div') ?? document.querySelector('.main-left-navbar');
  if (!list || document.getElementById(BUTTON_ID)) return;

  const active = onSettingsPage();
  // Mirror intra's own sidebar markup so it picks up the same styling and hover label.
  const li = document.createElement('li');
  li.id = BUTTON_ID;
  setHTML(li, `
    <a class="${active ? 'active' : 'inactive'}" href="${settingsUrl()}" aria-label="Settings">
      <span class="icon-setting-gear"></span>
      <span class="visible-overlay"> Settings </span>
    </a>`);
  list.appendChild(li);

  // On settings pages the gear is the current section, not Profile.
  if (active) {
    for (const a of list.querySelectorAll(`a.active`)) {
      if (!a.closest(`#${BUTTON_ID}`)) a.classList.replace('active', 'inactive');
    }
  }

  if (onEditPage()) addSettingsSection();
}

/** Theme pickers (mode, then accent): applied right away, in every open intra tab. */
function addThemePicker(section: HTMLElement) {
  const group = <T extends string>(
    label: string,
    options: readonly { id: T; name: string; color: string }[],
    now: T,
    pick: (id: T) => void,
    extra = '',
    swatch = '',
  ) => {
    const row = document.createElement('div');
    row.className = 'col-sm-12 ir-setting-row';
    setHTML(row, `
      <p class="ir-setting-label">${label}</p>
      <div class="ir-themes" role="radiogroup" aria-label="${label}">
        ${options.map((o) => `
          <button type="button" class="ir-theme" role="radio" data-id="${o.id}" aria-checked="${o.id === now}">
            <span class="ir-theme-swatch ${swatch}" style="--sw: ${o.color}"></span>${o.name}
          </button>`).join('')}
        ${extra}
      </div>`);
    section.append(row);
    const cards = [...row.querySelectorAll<HTMLButtonElement>('.ir-theme')];
    for (const card of cards) {
      card.addEventListener('click', () => {
        for (const c of cards) c.setAttribute('aria-checked', String(c === card));
        pick(options.find((o) => o.id === card.dataset.id)!.id);
      });
    }
  };
  // Saved on the server too, so it follows you to other devices (and visitors can see it).
  group('Mode', MODES, currentMode(), (id) => { void setPref('mode', id); void saveIrTheme({ mode: id }); }, '', 'mode');
  const accents = ACCENTS.map((a) => (a.id === 'coalition' ? { ...a, color: coalitionColor() ?? a.color } : a));
  group('Accent', accents, currentAccent(), (id) => { void setPref('accent', id); void saveIrTheme({ accent: id }); }, '<span class="ir-themes-soon">// more soon</span>');

  // No 42cursus coalition color yet (profile not opened since install, or still in the piscine):
  // ask intra, 42cursus first, then the C Piscine's for those who aren't in 42cursus (yet).
  const me = myLogin();
  if (!hasMainCoalition() && me) {
    (async () => {
      const main = await fetchCoalition(me, '42cursus');
      if (main?.color) rememberCoalitionColor(main.color, '42cursus');
      else if (!coalitionColor()) rememberCoalitionColor((await fetchCoalition(me, 'c-piscine'))?.color, 'c-piscine');
      const sw = section.querySelector<HTMLElement>('.ir-theme[data-id="coalition"] .ir-theme-swatch');
      const color = coalitionColor();
      if (color && sw) sw.style.setProperty('--sw', color);
    })().catch(() => {});
  }
}

/** A checkbox saved with `save` (server or this browser); flips back with the error if saving fails. */
function addCheck(section: HTMLElement, checked: boolean, label: string, help: string, save: (on: boolean) => Promise<{ error?: string }>) {
  const row = document.createElement('div');
  row.className = 'col-sm-12 ir-setting-row';
  setHTML(row, `
    <label class="ir-setting-check">
      <input type="checkbox" ${checked ? 'checked' : ''}>
      ${label}
    </label>
    <p class="ir-setting-help">${help}</p>
    <p class="ir-setting-error" hidden></p>`);
  section.append(row);
  const box = row.querySelector('input')!;
  const err = row.querySelector<HTMLElement>('.ir-setting-error')!;
  box.addEventListener('change', async () => {
    box.disabled = true;
    err.hidden = true;
    const r = await save(box.checked);
    box.disabled = false;
    if (r.error) {
      box.checked = !box.checked;
      err.textContent = r.error;
      err.hidden = false;
    }
  });
}

/** The setting that lives in this browser. */
function addOffToggle(section: HTMLElement) {
  addCheck(
    section,
    false, // we're running, so it's not off
    'Turn off Intra Reimagined',
    'Shows the original intra in this browser. The round button in the bottom right corner turns it back on.',
    setOff,
  );
}

async function addChatToggle(section: HTMLElement) {
  const prefs = await chatPrefs();
  if (!prefs) return;
  addCheck(
    section,
    !prefs.off,
    'Show the campus chat (beta)',
    'The Chat button on every intra page, to talk with your campus.',
    (on) => saveChatPrefs({ off: !on }),
  );
}

/** The settings that live on the server: only once it knows you (signed in). */
async function addAccountToggles(section: HTMLElement) {
  const login = myLogin();
  const ir = login ? await fetchIrUser(login) : undefined;
  if (!ir) return;
  addCheck(
    section,
    ir.theme?.share ?? true,
    'Show my theme to people who visit my profile',
    'Intra Reimagined users see your mode and accent on your profile page.',
    (on) => saveIrTheme({ shareTheme: on }),
  );
  addCheck(
    section,
    ir.ownThemeOnly ?? false,
    'Always use my theme',
    'Profiles show in your mode and accent, even when their owner shares a theme.',
    saveOwnThemeOnly,
  );
  addCheck(
    section,
    !ir.hidden,
    'Show the Intra Reimagined badge on my profile',
    'Other Intra Reimagined users see it next to your name, and you in the Milestones filter. Without it, you’re an anonymous dot there.',
    (on) => saveIrHidden(!on),
  );
  addCheck(
    section,
    ir.announcementPopups ?? true,
    'Show important announcements as popups',
    'Without them, they are still in the announcements on your home page.',
    saveAnnouncementPopups,
  );
}

const escHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Who helped build the extension (GitHub), with their intra profile when contributors.json links it. */
async function addContributors(section: HTMLElement) {
  // Most commits first; the count itself isn't shown.
  const list = (await fetchContributors())?.sort((a, b) => b.commits - a.commits);
  if (!list?.length) return;
  const row = document.createElement('div');
  row.className = 'col-sm-12 ir-setting-row ir-contributors';
  setHTML(row, `
    <p class="ir-setting-label">Contributors</p>
    <ul class="ir-contrib-list">
      ${list.map((c) => {
        const href = c.intra ? `https://profile.intra.42.fr/users/${escHtml(c.intra)}` : `https://github.com/${escHtml(c.github)}`;
        return `
        <li class="ir-contrib${c.intra ? ' linked' : ''}">
          <a class="ir-contrib-face" href="${href}"${c.intra ? '' : ' target="_blank" rel="noopener"'}>
            <img src="${escHtml(c.avatar)}&s=128" alt="" loading="lazy">
            ${c.intra ? `<span class="ir-contrib-mark">${IR_MARK_GOLD}</span>` : ''}
          </a>
          <a class="ir-contrib-name" href="${href}"${c.intra ? '' : ' target="_blank" rel="noopener"'}>${escHtml(c.intra ?? c.github)}</a>
          <a class="ir-contrib-github" href="https://github.com/${escHtml(c.github)}" target="_blank" rel="noopener">@${escHtml(c.github)}</a>
        </li>`;
      }).join('')}
    </ul>
    <p class="ir-setting-help ir-contrib-help">Sent a PR? Add yourself to
      <a href="https://github.com/0xmthan/intra_reimagined/blob/master/contributors.json" target="_blank" rel="noopener">contributors.json</a>
      for the gold badge.</p>`);
  section.append(row);
}

const REPO = 'https://github.com/0xmthan/intra_reimagined';
const IR_API = (import.meta.env.VITE_IR_API as string | undefined)?.replace(/\/+$/, '');
const LEGAL = IR_API
  ? [['privacy', 'Privacy'], ['terms', 'Terms']].map(([path, label]) => `<span class="ir-setting-sep">·</span><a href="${IR_API}/${path}" target="_blank" rel="noopener">${label}</a>`).join('')
  : '';
const GITHUB_ICON = `<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>`;


const CHANGELOG_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3.5 2"/></svg>`;

/** Adds our entry to the edit page's "SETTINGS" side menu and its content pane. */
function addSettingsSection() {
  const pills = document.querySelector('.page-content .nav-pills.nav-stacked');
  const pane = document.querySelector('.page-content .col-sm-10');
  if (!pills || !pane || document.getElementById(PILL_ID)) return;

  const pill = document.createElement('li');
  pill.id = PILL_ID;
  pill.setAttribute('role', 'presentation');
  setHTML(pill, `<a href="${HASH}"><span class="ir-setting-pill" aria-hidden="true">${IR_MARK}</span> Intra Reimagined </a>`);
  // First of the links, under the "SETTINGS" heading and its line.
  const first = [...pills.children].find((el) => el.querySelector('a'));
  pills.insertBefore(pill, first ?? null);

  const section = document.createElement('div');
  section.id = SECTION_ID;
  section.className = 'container-inner-item';
  section.hidden = true;
  setHTML(section, `
    <div class="col-sm-12">
      <div class="ir-setting-title">
        <span class="ir-setting-logo">${IR_MARK}</span>
        <div>
          <h4 class="font-weight-bold text-uppercase">Intra Reimagined</h4>
          <p class="ir-setting-meta">${VERSION ? `<span class="ir-setting-version">v${VERSION}</span>` : ''}<span class="ir-setting-links"><span class="ir-setting-sep">·</span><a href="${REPO}" target="_blank" rel="noopener">${GITHUB_ICON}GitHub</a><span class="ir-setting-sep">·</span><a href="${REPO}/blob/master/LICENSE" target="_blank" rel="noopener">MIT License</a>${LEGAL}</span></p>
        </div>
        <button type="button" class="ir-setting-changelog">${CHANGELOG_ICON}Changelog</button>
      </div>
    </div>`);
  pane.appendChild(section);
  section.querySelector('.ir-setting-changelog')!.addEventListener('click', () => void showChangelog());
  addThemePicker(section);
  // Contributors go last, after the toggles (some wait for the server).
  addOffToggle(section);
  void addChatToggle(section).then(() => addAccountToggles(section)).finally(() => addContributors(section));

  // Chrome copies don't update themselves: point at the new version next to the current one.
  updateInfo().then((u) => {
    const tag = section.querySelector('.ir-setting-version');
    if (!u?.latest || !tag) return;
    const link = document.createElement('a');
    link.href = installUrl();
    link.target = '_blank';
    link.rel = 'noopener';
    link.className = 'ir-setting-update';
    link.textContent = `update to v${u.latest}`;
    tag.append(' · ', link);
  });


  const show = (ours: boolean) => {
    for (const child of pane.children) {
      (child as HTMLElement).hidden = ours ? child !== section : child === section;
    }
    for (const li of pills.querySelectorAll('li[role="presentation"]')) {
      const isOurs = li === pill;
      // Remember which pill intra marked active so we can restore it.
      if (!isOurs && li.classList.contains('active')) li.setAttribute('data-ir-was-active', '');
      li.classList.toggle('active', ours ? isOurs : li.hasAttribute('data-ir-was-active'));
    }
  };

  const sync = () => show(location.hash === HASH);
  window.addEventListener('hashchange', sync);
  sync();
}
