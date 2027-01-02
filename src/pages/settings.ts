// Settings: a gear in intra's left icon sidebar that opens our single-page Settings window
// (Intra Reimagined + 42 Intra sub-pages) via openPanel/setupWindow. Going directly to
// /users/<login>/edit (Ctrl+click or "Open as a page") still includes the #intra-reimagined tab.
import { bindPopupHash, openPanel } from '../clusters/clusters';
import { setHTML } from '../core/html';
import { myLogin } from '../core/me';
import { fetchCoalition, fetchContributors, fetchIrUser, saveAnnouncementPopups, saveIrHidden, saveIrTheme, saveOwnThemeOnly } from '../profile/data';
import { IR_MARK, IR_MARK_GOLD } from '../profile/header/hero';
import { ACCENTS, MODES, coalitionColor, currentAccent, currentMode, hasMainCoalition, rememberCoalitionColor, setPref } from '../theme/theme';
import { chatPrefs, saveChatPrefs } from '../chat/prefs';
import { setOff } from '../core/switches';
import { setIntraCoalitions } from '../coalitions/coalitions';
import { showChangelog } from '../news/whats-new';
import {
  PROFILE_ORIGIN,
  createIntraSettings,
  fallbackIntraTabs,
  isIntraSettingsPath,
  onProfileOrigin,
  pathFromTabKey,
  tabKeyFromPath,
  type IntraTab,
} from './settings-intra';

/** The installed version, from the manifest (vite.config.ts copies it from package.json). */
const VERSION = ((globalThis as { browser?: { runtime: { getManifest(): { version: string } } } }).browser ??
  (globalThis as { chrome?: { runtime: { getManifest(): { version: string } } } }).chrome)?.runtime.getManifest().version;

const BUTTON_ID = 'ir-settings-button';
const PILL_ID = 'ir-settings-pill';
const SECTION_ID = 'ir-settings-section';
const HASH = '#intra-reimagined';
const STYLE_KEY = 'ir_settings_style';
const STYLE_STORAGE_KEY = 'irSettingsStyle';
const STYLE_EVENT = 'ir-settings-style-change';

type SettingsUiMode = 'native' | 'old';

const extStorage = ((globalThis as { browser?: { storage?: { local?: { get(k: string): Promise<Record<string, unknown>>; set(v: Record<string, unknown>): Promise<void> } } } }).browser ??
  (globalThis as { chrome?: { storage?: { local?: { get(k: string): Promise<Record<string, unknown>>; set(v: Record<string, unknown>): Promise<void> } } } }).chrome)?.storage?.local;

function getSettingsStyle(): SettingsUiMode {
  try {
    return localStorage.getItem(STYLE_KEY) === 'old' ? 'old' : 'native';
  } catch {
    return 'native';
  }
}

function setSettingsStyle(mode: SettingsUiMode) {
  try {
    localStorage.setItem(STYLE_KEY, mode);
  } catch {
    /* ignore storage failures */
  }
  void extStorage?.set({ [STYLE_STORAGE_KEY]: mode }).catch(() => {});
  window.dispatchEvent(new CustomEvent(STYLE_EVENT, { detail: mode }));
}

// Hydrate from extension storage so the preference follows across *.intra.42.fr subdomains.
void extStorage
  ?.get(STYLE_STORAGE_KEY)
  .then((res) => {
    const saved = res?.[STYLE_STORAGE_KEY];
    if ((saved === 'old' || saved === 'native') && saved !== getSettingsStyle()) {
      try {
        localStorage.setItem(STYLE_KEY, saved);
      } catch {
        /* ignore */
      }
      window.dispatchEvent(new CustomEvent(STYLE_EVENT, { detail: saved }));
    }
  })
  .catch(() => {});

const onSettingsPage = () => onProfileOrigin() && isIntraSettingsPath(location.pathname);
const onEditPage = () => onProfileOrigin() && /^\/users\/[^/]+\/edit\/?$/.test(location.pathname);
const GEAR_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l-.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
let settingsLinksBound = false;

export function settingsUrl() {
  return `${PROFILE_ORIGIN}/users/${myLogin() ?? 'me'}/edit${HASH}`;
}

/** Opens the single-page Settings window on the given tab ('ir' by default, or an Intra tab key like 'general', 'gitlab_users'). */
export function openSettings(initialTab = 'ir') {
  const login = myLogin() ?? 'me';
  const startTab = (initialTab || 'ir').replace(/^\/+|\/+$/g, '') || 'ir';
  const startHash = startTab === 'ir' ? '#settings' : `#settings/${startTab}`;
  const startUrl = startTab === 'ir' ? settingsUrl() : `${PROFILE_ORIGIN}${pathFromTabKey(startTab, login)}`;
  let onModeChange: (() => void) | undefined;

  openPanel({
    url: startUrl,
    title: 'Settings',
    icon: GEAR_ICON,
    hash: startHash,
    className: 'ir-settings-win',
    onClose: () => {
      if (onModeChange) {
        window.removeEventListener(STYLE_EVENT, onModeChange);
        onModeChange = undefined;
      }
    },
    render: (body, controls) => {
      body.classList.add('ir-settings-body');
      setHTML(
        body,
        `<div class="ir-settings-shell">
          <nav class="ir-settings-nav" aria-label="Settings sections"></nav>
          <div class="ir-settings-main">
            <div class="ir-settings-pane ir-settings-ir"></div>
            <div class="ir-settings-pane ir-settings-intra-host" hidden></div>
          </div>
        </div>`,
      );

      const shell = body.querySelector<HTMLElement>('.ir-settings-shell')!;
      const nav = body.querySelector<HTMLElement>('.ir-settings-nav')!;
      const irPane = body.querySelector<HTMLElement>('.ir-settings-ir')!;
      const intraPane = body.querySelector<HTMLElement>('.ir-settings-intra-host')!;
      renderIrSettings(irPane);

      let tabs: IntraTab[] = fallbackIntraTabs(login);
      let activeTab = startTab;
      const isNative = () => getSettingsStyle() === 'native';

      const syncNav = () => {
        for (const btn of nav.querySelectorAll<HTMLButtonElement>('.ir-settings-tab')) {
          const isActive = btn.dataset.tab === activeTab;
          if (isActive) btn.setAttribute('aria-current', 'page');
          else btn.removeAttribute('aria-current');
        }
        for (const li of nav.querySelectorAll<HTMLLIElement>('li[role="presentation"]')) {
          const a = li.querySelector<HTMLAnchorElement>('a[data-tab]');
          li.classList.toggle('active', !!a && a.dataset.tab === activeTab);
        }
      };

      const renderNav = () => {
        shell.classList.toggle('ir-settings-native', isNative());
        nav.replaceChildren();
        if (isNative()) {
          const ul = document.createElement('ul');
          ul.className = 'nav nav-pills nav-stacked';
          const heading = document.createElement('li');
          heading.className = 'nav-header';
          heading.textContent = 'SETTINGS';
          const divider = document.createElement('li');
          divider.className = 'divider';
          divider.setAttribute('role', 'separator');
          ul.append(heading, divider);

          const irLi = document.createElement('li');
          irLi.setAttribute('role', 'presentation');
          setHTML(
            irLi,
            `<a href="${HASH}" data-tab="ir"><span class="ir-setting-pill" aria-hidden="true">${IR_MARK}</span> Intra Reimagined </a>`,
          );
          ul.append(irLi);

          for (const t of tabs) {
            const li = document.createElement('li');
            li.setAttribute('role', 'presentation');
            const a = document.createElement('a');
            a.href = t.external ? t.path : `${PROFILE_ORIGIN}${t.path}`;
            if (t.external) {
              a.target = '_blank';
              a.rel = 'noopener noreferrer';
            } else {
              a.dataset.tab = t.key;
            }
            if (t.icon) {
              const ic = document.createElement('span');
              ic.className = t.icon;
              ic.setAttribute('aria-hidden', 'true');
              a.append(ic, ' ');
            }
            a.append(t.label);
            li.append(a);
            ul.append(li);
          }
          nav.append(ul);
          syncNav();
          return;
        }

        setHTML(
          nav,
          `<div class="ir-settings-group">
            <p class="ir-settings-group-label">Extension</p>
            <button type="button" class="ir-settings-tab" data-tab="ir">
              <span class="ir-settings-tab-mark">${IR_MARK}</span>
              <span>Intra Reimagined</span>
            </button>
          </div>
          <div class="ir-settings-group">
            <p class="ir-settings-group-label">42 Intra</p>
            <div class="ir-settings-intra-tabs"></div>
          </div>`,
        );
        const intraTabsWrap = nav.querySelector<HTMLElement>('.ir-settings-intra-tabs')!;
        for (const t of tabs) {
          const item = t.external ? document.createElement('a') : document.createElement('button');
          item.className = t.external ? 'ir-settings-tab external' : 'ir-settings-tab';
          if (item instanceof HTMLAnchorElement) {
            item.href = t.path;
            item.target = '_blank';
            item.rel = 'noopener noreferrer';
          } else {
            item.type = 'button';
            item.dataset.tab = t.key;
          }
          if (t.icon) {
            const ic = document.createElement('span');
            ic.className = t.icon;
            ic.setAttribute('aria-hidden', 'true');
            item.append(ic);
          }
          const lbl = document.createElement('span');
          lbl.textContent = t.label;
          item.append(lbl);
          if (t.external) {
            const ext = document.createElement('span');
            ext.className = 'ir-settings-ext';
            ext.textContent = '↗';
            ext.setAttribute('aria-hidden', 'true');
            item.append(ext);
          }
          intraTabsWrap.append(item);
        }
        syncNav();
      };

      const renderIntraTabs = (list: IntraTab[]) => {
        tabs = list;
        renderNav();
      };

      const intra = createIntraSettings(intraPane, {
        login,
        isNative,
        onTabs: renderIntraTabs,
        onLocation: (path, url) => {
          if (activeTab === 'ir') return;
          controls.setUrl(url);
          const key = tabKeyFromPath(new URL(url).pathname);
          if (tabs.some((t) => t.key === key)) {
            activeTab = key;
            syncNav();
          }
          controls.setHash(`#settings/${path.replace(/^\/+|\/+$/g, '') === tabKeyFromPath(`/users/${login}/edit`) ? 'general' : tabKeyFromPath(new URL(url).pathname)}`);
        },
      });

      const activate = (tabKey: string) => {
        const key = (tabKey || 'ir').replace(/^\/+|\/+$/g, '') || 'ir';
        activeTab = key;
        const isIr = key === 'ir';
        irPane.hidden = !isIr;
        intraPane.hidden = isIr;
        syncNav();
        if (isIr) {
          controls.setUrl(settingsUrl());
          controls.setHash('#settings');
          return;
        }
        const match = tabs.find((t) => t.key === key);
        const path = match ? match.path : pathFromTabKey(key, login);
        controls.setUrl(`${PROFILE_ORIGIN}${path}`);
        controls.setHash(`#settings/${key}`);
        void intra.show(path, { resetStack: true });
      };

      nav.addEventListener('click', (e) => {
        const target = e.target as Element;
        const btn = target.closest<HTMLButtonElement>('.ir-settings-tab');
        if (btn?.dataset.tab) {
          activate(btn.dataset.tab);
          return;
        }
        const link = target.closest<HTMLAnchorElement>('a[data-tab]');
        if (link?.dataset.tab) {
          e.preventDefault();
          activate(link.dataset.tab);
        }
      });

      onModeChange = () => {
        if (!shell.isConnected) return;
        renderNav();
        if (activeTab !== 'ir') intra.rerender();
      };
      window.addEventListener(STYLE_EVENT, onModeChange);

      renderIntraTabs(tabs);
      activate(startTab);
      void intra.discover();
    },
  });
}

/** Intercepts a link to any Intra settings page and opens it inside the Settings window instead. */
export function openSettingsLink(href: string): boolean {
  let u: URL;
  try {
    u = new URL(href, location.href);
  } catch {
    return false;
  }
  if (u.origin !== PROFILE_ORIGIN || !isIntraSettingsPath(u.pathname)) return false;
  if (onSettingsPage()) return false;
  openSettings(u.hash === HASH ? 'ir' : tabKeyFromPath(u.pathname));
  return true;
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

  li.querySelector('a')!.addEventListener('click', (e) => {
    if (active || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    openSettings('ir');
  });

  // On settings pages the gear is the current section, not Profile.
  if (active) {
    for (const a of list.querySelectorAll(`a.active`)) {
      if (!a.closest(`#${BUTTON_ID}`)) a.classList.replace('active', 'inactive');
    }
    if (onEditPage()) addSettingsSection();
    return;
  }

  bindPopupHash(/^#settings(?:\/(.+))?$/i, (m) => {
    let tab = 'ir';
    if (m[1]) {
      try {
        tab = decodeURIComponent(m[1]);
      } catch {
        tab = m[1];
      }
    }
    openSettings(tab);
  });

  if (!settingsLinksBound) {
    settingsLinksBound = true;
    document.addEventListener(
      'click',
      (e) => {
        const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[href]');
        if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        if (!a.closest('.ir-account, .main-navbar-user-nav') && !a.matches('.link[href*="/edit"]')) return;
        if (openSettingsLink(a.href)) e.preventDefault();
      },
      true,
    );
  }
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

/** Lets the user switch between Intra's native look and the Reimagined look inside the Settings window. */
function addSettingsStylePicker(section: HTMLElement) {
  const row = document.createElement('div');
  row.className = 'col-sm-12 ir-setting-row ir-settings-style-row';
  const options: { id: SettingsUiMode; name: string }[] = [
    { id: 'native', name: 'Intra (Default)' },
    { id: 'old', name: 'Reimagined' },
  ];
  setHTML(
    row,
    `<p class="ir-setting-label">Settings window style</p>
     <div class="ir-themes" role="radiogroup" aria-label="Settings window style">
       ${options
         .map(
           (o) =>
             `<button type="button" class="ir-theme ir-style-opt" role="radio" data-style="${o.id}" aria-checked="${o.id === getSettingsStyle()}">${o.name}</button>`,
         )
         .join('')}
     </div>
     <p class="ir-setting-help ir-style-help">Choose whether Intra’s own settings tabs inside this window keep Intra’s native look or use the Reimagined style.</p>`,
  );
  section.append(row);

  const cards = [...row.querySelectorAll<HTMLButtonElement>('.ir-style-opt')];
  const sync = () => {
    const cur = getSettingsStyle();
    for (const c of cards) c.setAttribute('aria-checked', String(c.dataset.style === cur));
  };
  for (const card of cards) {
    card.addEventListener('click', () => {
      setSettingsStyle(card.dataset.style === 'old' ? 'old' : 'native');
    });
  }
  window.addEventListener(STYLE_EVENT, sync);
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
    ir.intraCoalitions ?? false,
    'Use intra’s own coalition pages',
    'Shows the original pages instead of ours. You can also switch on the pages themselves.',
    setIntraCoalitions,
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

/** Renders the Intra Reimagined settings content (shared by the Settings window and the native edit page). */
function renderIrSettings(section: HTMLElement) {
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
  section.querySelector('.ir-setting-changelog')!.addEventListener('click', () => void showChangelog());
  addThemePicker(section);
  // Contributors go last, after the toggles (some wait for the server).
  addOffToggle(section);
  void addChatToggle(section)
    .then(() => addAccountToggles(section))
    .finally(() => {
      addSettingsStylePicker(section);
      void addContributors(section);
    });
}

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
  pane.appendChild(section);
  renderIrSettings(section);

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
