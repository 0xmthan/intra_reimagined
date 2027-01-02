// Loads 42 Intra's separate settings pages inside our single-page Settings window (same-origin on
// profile.intra.42.fr via pageFetch + DOM sanitization). Hydrates Intra's client-side widgets
// (.apps-root on API, React Expertises, sortable Languages, Bootstrap collapse, CF email decode,
// and data-remote forms) so every tab works smoothly without leaving the page.
import { setHTML } from '../core/html';
import { parsePage } from '../core/intra-page';
import { csrf, pageFetch } from '../core/intra-post';

export const PROFILE_ORIGIN = 'https://profile.intra.42.fr';

// Intra's own settings pages: they all share the stacked "SETTINGS" side menu.
export const SETTINGS_PATHS = [
  /^\/users\/[^/]+\/edit\/?$/,
  /^\/gitlab_users/,
  /^\/languages/,
  /^\/mails/,
  /^\/securities/,
  /^\/oauth\/applications/,
  /^\/expertises_users/,
  /^\/v3_early_access/,
];

export type IntraTab = {
  key: string;
  label: string;
  path: string;
  icon?: string;
  external?: boolean;
};

export const isIntraSettingsPath = (pathname: string) => SETTINGS_PATHS.some((re) => re.test(pathname));
export const onProfileOrigin = () => location.origin === PROFILE_ORIGIN;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function tabKeyFromPath(pathname: string): string {
  if (/^\/users\/[^/]+\/edit\/?$/.test(pathname)) return 'general';
  return pathname.replace(/^\/+|\/+$/g, '') || 'general';
}

export function pathFromTabKey(key: string, login: string): string {
  const clean = key.replace(/^\/+|\/+$/g, '');
  if (!clean || clean === 'general' || !/^[a-z0-9/_-]+$/i.test(clean)) {
    return `/users/${encodeURIComponent(login)}/edit`;
  }
  return `/${clean}`;
}

export function fallbackIntraTabs(login: string): IntraTab[] {
  return [
    { key: 'general', label: 'Information', path: `/users/${encodeURIComponent(login)}/edit` },
    { key: 'gitlab_users', label: 'SSH Key', path: '/gitlab_users' },
    { key: 'languages', label: 'Languages', path: '/languages' },
    { key: 'mails', label: 'Notifications', path: '/mails' },
    { key: 'securities', label: 'Security', path: '/securities' },
    { key: 'oauth/applications', label: 'API', path: '/oauth/applications' },
    { key: 'expertises_users', label: 'Expertises', path: '/expertises_users' },
    { key: 'v3_early_access', label: 'Profile V3', path: '/v3_early_access' },
  ];
}

function sanitizeAndClone(nodes: Element[]): DocumentFragment {
  const frag = document.createDocumentFragment();
  for (const node of nodes) {
    const copy = document.importNode(node, true);
    for (const bad of copy.querySelectorAll('script, iframe, object, embed, style, link[rel="stylesheet"]')) {
      bad.remove();
    }
    const all = [copy, ...copy.querySelectorAll('*')];
    for (const el of all) {
      for (const attr of [...el.attributes]) {
        const name = attr.name.toLowerCase();
        if (name.startsWith('on')) {
          el.removeAttribute(attr.name);
        } else if ((name === 'href' || name === 'action' || name === 'formaction') && /^\s*javascript:/i.test(attr.value)) {
          el.removeAttribute(attr.name);
        }
      }
      if (el instanceof HTMLAnchorElement) {
        const rawHref = el.getAttribute('href');
        if (rawHref && !rawHref.startsWith('#') && !el.dataset.method) {
          try {
            const u = new URL(rawHref, PROFILE_ORIGIN);
            if (u.origin !== PROFILE_ORIGIN || !isIntraSettingsPath(u.pathname)) {
              el.target = '_blank';
              el.rel = 'noopener noreferrer';
            }
          } catch {
            /* leave invalid href untouched */
          }
        }
      }
    }
    frag.appendChild(copy);
  }
  return frag;
}

/** Decodes Cloudflare's data-cfemail spans (which otherwise show "[email protected]" when fetched via fetch). */
function decodeCfEmails(root: ParentNode) {
  for (const span of root.querySelectorAll<HTMLElement>('span.__cf_email__[data-cfemail]')) {
    const hex = span.dataset.cfemail ?? '';
    if (hex.length < 4 || hex.length % 2 !== 0) continue;
    const key = parseInt(hex.slice(0, 2), 16);
    if (Number.isNaN(key)) continue;
    let out = '';
    for (let i = 2; i < hex.length; i += 2) {
      const code = parseInt(hex.slice(i, i + 2), 16) ^ key;
      out += String.fromCharCode(code);
    }
    span.textContent = out;
  }
}

type OAuthApp = {
  id: number;
  name: string;
  image_url?: string | null;
  description?: string | null;
  cert?: string | null;
  public?: boolean;
};

/** Hydrates Intra's client-side React `.apps-root[data]` containers on /oauth/applications. */
function hydrateAppsRoot(root: ParentNode, native: boolean) {
  for (const el of root.querySelectorAll<HTMLElement>('.apps-root[data]')) {
    let apps: OAuthApp[] = [];
    try {
      const parsed = JSON.parse(el.getAttribute('data') ?? '[]');
      if (Array.isArray(parsed)) apps = parsed;
    } catch {
      continue;
    }
    if (!apps.length) {
      setHTML(el, native ? `<p class="text-muted">No applications.</p>` : `<p class="ir-apps-empty">No applications.</p>`);
      continue;
    }
    if (native) {
      const row = document.createElement('div');
      row.className = 'apps-container row ir-native-apps';
      for (const app of apps) {
        if (!app || typeof app.id !== 'number') continue;
        const col = document.createElement('div');
        col.className = 'col-sm-6 col-xs-12';
        const imgUrl =
          typeof app.image_url === 'string' && /^https:\/\//.test(app.image_url)
            ? app.image_url
            : '/images/no_image_app.png';
        const desc = (app.description ?? '').replace(/\s+/g, ' ').trim();
        const isHidden = app.public === false;
        const cert =
          app.cert === 'official'
            ? `<span class="ir-native-app-cert official" title="Official">✓</span>`
            : app.cert === 'certified'
              ? `<span class="ir-native-app-cert certified" title="Certified">✓</span>`
              : '';
        setHTML(
          col,
          `<a href="/oauth/applications/${app.id}" class="ir-native-app-link">
            <div class="ir-native-app-card${isHidden ? ' hidden-app' : ''}">
              <img src="${esc(imgUrl)}" alt="" width="64" height="64" loading="lazy">
              <div class="ir-native-app-info">
                <h6 class="ir-native-app-title">${isHidden ? '<span class="ir-native-app-hidden">HIDDEN</span> ' : ''}${esc(app.name || `#${app.id}`)}${cert}</h6>
                <p class="ir-native-app-desc">${esc(desc)}</p>
              </div>
            </div>
          </a>`,
        );
        row.append(col);
      }
      el.replaceChildren(row);
      continue;
    }
    const grid = document.createElement('div');
    grid.className = 'ir-apps-grid';
    for (const app of apps) {
      if (!app || typeof app.id !== 'number') continue;
      const card = document.createElement('a');
      card.className = 'ir-app-card';
      card.href = `/oauth/applications/${app.id}`;
      const imgUrl = typeof app.image_url === 'string' && /^https:\/\//.test(app.image_url) ? app.image_url : '';
      const badge =
        app.cert === 'official' || app.cert === 'certified'
          ? `<span class="ir-app-badge ${esc(app.cert)}">${esc(app.cert)}</span>`
          : '';
      const desc = (app.description ?? '').replace(/\s+/g, ' ').trim();
      setHTML(
        card,
        `${imgUrl ? `<img class="ir-app-icon" src="${esc(imgUrl)}" alt="" loading="lazy">` : `<div class="ir-app-icon placeholder">${esc((app.name || '?')[0].toUpperCase())}</div>`}
         <div class="ir-app-info">
           <div class="ir-app-head"><strong>${esc(app.name || `#${app.id}`)}</strong>${badge}</div>
           ${desc ? `<p class="ir-app-desc">${esc(desc)}</p>` : ''}
         </div>`,
      );
      grid.append(card);
    }
    el.replaceChildren(grid);
  }
}

type ExpertiseOption = { value: number; label: string; slug?: string };
type ExpertiseGroup = { label: string; options: ExpertiseOption[] };
type UserExpertise = { id: number; expertise_id: number; value: number; interested: boolean; name?: string };

const STAR_TITLES = [
  'Vaguely: you already used this language at least once.',
  'A little: you understand the language functioning.',
  'Correctly: you can code with this language efficiently.',
  'Well: you know this language very well.',
  'Expert: you could be recruited as specialist',
];

/** Hydrates Intra's client-side React Expertises editor on /expertises_users. */
function hydrateExpertises(root: ParentNode, getCsrf: () => string, native: boolean) {
  const host = root.querySelector<HTMLElement>('[data-react-class="Expertises"][data-react-props]');
  if (!host) return;
  let groups: ExpertiseGroup[] = [];
  let selected: UserExpertise[] = [];
  try {
    const props = JSON.parse(host.getAttribute('data-react-props') ?? '{}') as {
      expertises?: ExpertiseGroup[];
      expertisesUsers?: UserExpertise[];
    };
    groups = Array.isArray(props.expertises) ? props.expertises : [];
    selected = Array.isArray(props.expertisesUsers) ? props.expertisesUsers : [];
  } catch {
    return;
  }

  const labelById = new Map<number, string>();
  for (const g of groups) {
    for (const o of g.options ?? []) labelById.set(o.value, o.label);
  }

  const wrap = document.createElement('div');
  wrap.className = native ? 'ir-exp-native' : 'ir-exp-root';
  setHTML(
    wrap,
    native
      ? `<div class="panel panel-default">
           <div class="panel-heading"><h3 class="panel-title">Add an expertise</h3></div>
           <div class="panel-body">
             <div class="form-group">
               <select id="ir-exp-select" class="form-control"></select>
             </div>
             <div class="form-inline" style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;">
               <div class="ir-exp-stars" role="radiogroup" aria-label="Skill level"></div>
               <label class="checkbox-inline" style="margin:0;"><input type="checkbox" class="ir-exp-interested"> Interested</label>
               <button type="button" class="btn btn-primary ir-exp-submit">Add</button>
             </div>
           </div>
         </div>
         <p class="text-muted ir-exp-status" role="status"></p>
         <div class="list-group ir-exp-list"></div>`
      : `<div class="ir-exp-add">
           <div class="ir-exp-field">
             <label class="ir-setting-label" for="ir-exp-select">Add an expertise</label>
             <select id="ir-exp-select" class="form-control"></select>
           </div>
           <div class="ir-exp-controls">
             <div class="ir-exp-stars" role="radiogroup" aria-label="Skill level"></div>
             <label class="ir-exp-check"><input type="checkbox" class="ir-exp-interested"> Interested</label>
             <button type="button" class="ir-settings-btn primary ir-exp-submit">Add</button>
           </div>
         </div>
         <p class="ir-exp-status" role="status"></p>
         <div class="ir-exp-list"></div>`,
  );
  host.replaceChildren(wrap);

  const select = wrap.querySelector<HTMLSelectElement>('#ir-exp-select')!;
  const addStarsEl = wrap.querySelector<HTMLElement>('.ir-exp-stars')!;
  const addInterested = wrap.querySelector<HTMLInputElement>('.ir-exp-interested')!;
  const addBtn = wrap.querySelector<HTMLButtonElement>('.ir-exp-submit')!;
  const statusEl = wrap.querySelector<HTMLElement>('.ir-exp-status')!;
  const listEl = wrap.querySelector<HTMLElement>('.ir-exp-list')!;
  let addValue = 3;
  let statusTimer: ReturnType<typeof setTimeout> | undefined;

  const setStatus = (msg: string, isError = false) => {
    statusEl.textContent = msg;
    statusEl.classList.toggle('error', isError);
    clearTimeout(statusTimer);
    if (msg) statusTimer = setTimeout(() => (statusEl.textContent = ''), 4000);
  };

  const makeStars = (container: HTMLElement, current: number, onPick: (v: number) => void) => {
    container.replaceChildren();
    for (let i = 1; i <= 5; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `ir-exp-star${i <= current ? ' on' : ''}`;
      b.title = STAR_TITLES[i - 1];
      b.setAttribute('aria-label', `${i} / 5: ${STAR_TITLES[i - 1]}`);
      b.textContent = '★';
      b.addEventListener('click', () => onPick(i));
      container.append(b);
    }
  };

  const renderSelect = () => {
    const taken = new Set(selected.map((s) => s.expertise_id));
    select.replaceChildren();
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Choose an expertise…';
    select.append(placeholder);
    for (const g of groups) {
      const avail = (g.options ?? []).filter((o) => !taken.has(o.value));
      if (!avail.length) continue;
      const og = document.createElement('optgroup');
      og.label = g.label.replace(/_/g, ' ');
      for (const o of avail) {
        const opt = document.createElement('option');
        opt.value = String(o.value);
        opt.textContent = o.label;
        og.append(opt);
      }
      select.append(og);
    }
  };

  const sendJson = async (url: string, method: string, body: Record<string, string>) => {
    const res = await pageFetch(url, {
      method,
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-CSRF-Token': getCsrf(),
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: new URLSearchParams(body),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json().catch(() => ({}));
  };

  const renderList = () => {
    renderSelect();
    listEl.replaceChildren();
    if (!selected.length) {
      setHTML(listEl, native ? `<p class="text-muted">No expertises added yet.</p>` : `<p class="ir-apps-empty">No expertises added yet.</p>`);
      return;
    }
    for (const item of selected) {
      const row = document.createElement('div');
      row.className = native ? 'list-group-item ir-exp-row-native' : 'ir-exp-row';
      const name = document.createElement('span');
      name.className = native ? 'ir-exp-name-native' : 'ir-exp-name';
      name.textContent = item.name || labelById.get(item.expertise_id) || `#${item.expertise_id}`;

      const stars = document.createElement('div');
      stars.className = 'ir-exp-stars';
      makeStars(stars, item.value, async (val) => {
        const prev = item.value;
        item.value = val;
        renderList();
        try {
          await sendJson(`/expertises_users/${item.id}`, 'PUT', {
            'expertises_user[expertise_id]': String(item.expertise_id),
            'expertises_user[value]': String(val),
            'expertises_user[interested]': String(item.interested),
          });
          setStatus('Expertise updated.');
        } catch {
          item.value = prev;
          renderList();
          setStatus('Could not update expertise.', true);
        }
      });

      const intLabel = document.createElement('label');
      intLabel.className = native ? 'checkbox-inline' : 'ir-exp-check';
      if (native) intLabel.style.margin = '0';
      const intBox = document.createElement('input');
      intBox.type = 'checkbox';
      intBox.checked = !!item.interested;
      intBox.addEventListener('change', async () => {
        const prev = item.interested;
        item.interested = intBox.checked;
        try {
          await sendJson(`/expertises_users/${item.id}`, 'PUT', {
            'expertises_user[expertise_id]': String(item.expertise_id),
            'expertises_user[value]': String(item.value),
            'expertises_user[interested]': String(item.interested),
          });
          setStatus('Expertise updated.');
        } catch {
          item.interested = prev;
          intBox.checked = prev;
          setStatus('Could not update expertise.', true);
        }
      });
      intLabel.append(intBox, ' Interested');

      const del = document.createElement('button');
      del.type = 'button';
      del.className = native ? 'btn btn-xs btn-danger' : 'ir-settings-btn ir-exp-del';
      del.textContent = 'Remove';
      del.addEventListener('click', async () => {
        del.disabled = true;
        try {
          await sendJson(`/expertises_users/${item.id}`, 'POST', {
            _method: 'delete',
            'expertises_user[id]': String(item.id),
            'expertises_user[expertise_id]': String(item.expertise_id),
          });
          selected = selected.filter((s) => s.id !== item.id);
          renderList();
          setStatus('Expertise removed.');
        } catch {
          del.disabled = false;
          setStatus('Could not remove expertise.', true);
        }
      });

      row.append(name, stars, intLabel, del);
      listEl.append(row);
    }
  };

  const renderAddStars = () => makeStars(addStarsEl, addValue, (v) => { addValue = v; renderAddStars(); });
  renderAddStars();
  renderList();

  addBtn.addEventListener('click', async () => {
    const id = Number(select.value);
    if (!id) {
      setStatus('Select an expertise first.', true);
      return;
    }
    addBtn.disabled = true;
    try {
      const created = (await sendJson('/expertises_users', 'POST', {
        'expertises_user[expertise_id]': String(id),
        'expertises_user[value]': String(addValue),
        'expertises_user[interested]': String(addInterested.checked),
      })) as UserExpertise;
      if (created && typeof created.id === 'number') {
        selected = [created, ...selected];
      }
      renderList();
      setStatus('Expertise added.');
    } catch {
      setStatus('Could not add expertise.', true);
    } finally {
      addBtn.disabled = false;
    }
  });
}

/** Hydrates Intra's /languages sortable lists with click-to-add, reorder (↑/↓), remove (×), and auto-save. */
function hydrateLanguages(root: ParentNode, getCsrf: () => string, native: boolean) {
  const availList = root.querySelector<HTMLElement>('.js-available-lang');
  const selList = root.querySelector<HTMLElement>('.js-selected-lang');
  const form = root.querySelector<HTMLFormElement>('#new_languages_user');
  if (!availList || !selList || !form) return;

  const status = root.querySelector<HTMLElement>('.language-form-status');
  const MAX = 3;
  const btnCls = native ? 'btn btn-xs btn-default' : 'ir-lang-btn';
  const delCls = native ? 'btn btn-xs btn-danger' : 'ir-lang-btn danger';

  const save = async () => {
    const params = new URLSearchParams();
    params.append('utf8', '✓');
    const ids = [...selList.querySelectorAll<HTMLElement>('li[data-lang]')].map((li) => li.dataset.lang!);
    if (!ids.length) params.append('languages_user[language][]', '');
    else for (const id of ids) params.append('languages_user[language][]', id);
    if (status) status.textContent = 'Saving… ';
    try {
      const res = await pageFetch(form.getAttribute('action') || '/languages', {
        method: 'POST',
        credentials: 'include',
        headers: {
          Accept: 'text/javascript, application/json, text/html, */*',
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'X-CSRF-Token': getCsrf(),
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: params,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (status) status.textContent = 'Saved ✓ ';
    } catch {
      if (status) status.textContent = 'Error saving ';
    }
  };

  const decorate = () => {
    for (const li of [...availList.querySelectorAll<HTMLElement>('li[data-lang]')]) {
      li.querySelector('.ir-lang-actions')?.remove();
      const acts = document.createElement('span');
      acts.className = 'ir-lang-actions';
      const add = document.createElement('button');
      add.type = 'button';
      add.className = btnCls;
      add.textContent = '+ Add';
      add.disabled = selList.querySelectorAll('li[data-lang]').length >= MAX;
      add.addEventListener('click', () => {
        if (selList.querySelectorAll('li[data-lang]').length >= MAX) return;
        selList.append(li);
        decorate();
        void save();
      });
      acts.append(add);
      li.append(acts);
    }

    const chosen = [...selList.querySelectorAll<HTMLElement>('li[data-lang]')];
    chosen.forEach((li, idx) => {
      li.querySelector('.ir-lang-actions')?.remove();
      const acts = document.createElement('span');
      acts.className = 'ir-lang-actions';
      const up = document.createElement('button');
      up.type = 'button';
      up.className = btnCls;
      up.textContent = '↑';
      up.title = 'Move up';
      up.disabled = idx === 0;
      up.addEventListener('click', () => {
        if (idx > 0) {
          selList.insertBefore(li, chosen[idx - 1]);
          decorate();
          void save();
        }
      });
      const down = document.createElement('button');
      down.type = 'button';
      down.className = btnCls;
      down.textContent = '↓';
      down.title = 'Move down';
      down.disabled = idx === chosen.length - 1;
      down.addEventListener('click', () => {
        if (idx < chosen.length - 1) {
          selList.insertBefore(chosen[idx + 1], li);
          decorate();
          void save();
        }
      });
      const rem = document.createElement('button');
      rem.type = 'button';
      rem.className = delCls;
      rem.textContent = '×';
      rem.title = 'Remove';
      rem.addEventListener('click', () => {
        availList.prepend(li);
        decorate();
        void save();
      });
      acts.append(up, down, rem);
      li.append(acts);
    });
  };

  decorate();
}

function extractMain(doc: Document): Element | null {
  return (
    doc.querySelector('.page-content .col-sm-10') ??
    doc.querySelector('.page-content .container-inner-item') ??
    doc.querySelector('.page-content')
  );
}

function ancestorClasses(doc: Document, main: Element): string[] {
  const classes: string[] = [];
  const pc = doc.querySelector('.page-content');
  for (let el = main.parentElement; el && el !== pc && el !== doc.body; el = el.parentElement) {
    for (const c of el.classList) {
      if (c && c !== 'row' && !classes.includes(c)) classes.push(c);
    }
  }
  return classes;
}
function collectAlerts(doc: Document, main: Element): Element[] {
  const alerts: Element[] = [];
  for (const el of doc.querySelectorAll('.alert, .flash')) {
    if (!main.contains(el) && el.textContent?.trim()) alerts.push(el);
  }
  return alerts;
}

const EXT_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 5h5v5"/><path d="M10 14 19 5"/><path d="M19 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4"/></svg>';

export function createIntraSettings(
  pane: HTMLElement,
  opts: {
    login: string;
    isNative: () => boolean;
    onTabs: (tabs: IntraTab[]) => void;
    onLocation: (path: string, url: string) => void;
  },
) {
  const cache = new Map<string, Document>();
  let latestCsrf = csrf();
  let currentPath = '';
  let historyStack: string[] = [];
  let reqId = 0;

  const fullUrl = (path: string) => new URL(path, PROFILE_ORIGIN).href;
  const getCsrf = () => latestCsrf || csrf();

  function updateCsrf(doc: Document) {
    const token = doc.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content;
    if (token) latestCsrf = token;
  }

  function renderFallback(path: string, reason: string, showRetry = false) {
    const directUrl = fullUrl(path);
    const goSettings = !onProfileOrigin()
      ? `<a class="ir-settings-btn primary" href="${esc(`${PROFILE_ORIGIN}/#settings/${tabKeyFromPath(new URL(directUrl).pathname)}`)}">Go to profile.intra.42.fr Settings</a>`
      : '';
    const retryBtn = showRetry ? `<button type="button" class="ir-settings-btn ir-settings-retry">Retry</button>` : '';
    setHTML(
      pane,
      `<div class="ir-settings-fallback">
        <p>${esc(reason)}</p>
        <div class="ir-settings-fallback-actions">
          ${goSettings}
          <a class="ir-settings-btn${goSettings ? '' : ' primary'}" href="${esc(directUrl)}" target="_blank" rel="noopener noreferrer">Open in 42 Intra ${EXT_ICON}</a>
          ${retryBtn}
        </div>
      </div>`,
    );
    pane.querySelector('.ir-settings-retry')?.addEventListener('click', () => {
      void show(path, { force: true });
    });
  }

  function renderDocument(doc: Document, path: string) {
    updateCsrf(doc);
    const main = extractMain(doc);
    if (!main) {
      renderFallback(path, 'This settings page could not be displayed inside the window.', true);
      return;
    }
    const alerts = collectAlerts(doc, main);
    const frag = sanitizeAndClone([...alerts, main]);
    frag.querySelector('#ir-settings-section')?.remove();

    pane.replaceChildren();
    if (historyStack.length > 0) {
      const subbar = document.createElement('div');
      subbar.className = 'ir-settings-subbar';
      setHTML(subbar, `<button type="button" class="ir-settings-back">← Back</button>`);
      pane.appendChild(subbar);
    }

    const native = opts.isNative();
    const wrap = document.createElement('div');
    wrap.className = native ? 'page-content ir-settings-intra-native' : 'page-content ir-settings-intra';
    const extraClasses = ancestorClasses(doc, main);
    if (extraClasses.length) {
      const inner = document.createElement('div');
      inner.className = extraClasses.join(' ');
      inner.appendChild(frag);
      wrap.appendChild(inner);
    } else {
      wrap.appendChild(frag);
    }
    decodeCfEmails(wrap);
    hydrateAppsRoot(wrap, native);
    hydrateExpertises(wrap, getCsrf, native);
    hydrateLanguages(wrap, getCsrf, native);
    pane.appendChild(wrap);
    pane.scrollTop = 0;
    opts.onLocation(path, fullUrl(path));
  }

  function rerender() {
    const doc = cache.get(currentPath);
    if (doc) renderDocument(doc, currentPath);
  }

  async function discover() {
    if (!onProfileOrigin()) return;
    const editPath = `/users/${encodeURIComponent(opts.login)}/edit`;
    try {
      const res = await pageFetch(editPath, { credentials: 'include', headers: { Accept: 'text/html' } });
      if (!res.ok) return;
      const finalUrl = new URL(res.url);
      if (finalUrl.origin !== PROFILE_ORIGIN) return;
      const doc = parsePage(await res.text());
      updateCsrf(doc);
      cache.set(editPath, doc);

      const pills = doc.querySelector('.page-content .nav-pills.nav-stacked');
      if (!pills) return;
      const tabs: IntraTab[] = [];
      const seen = new Set<string>();
      for (const a of pills.querySelectorAll<HTMLAnchorElement>('li > a[href]')) {
        const rawHref = a.getAttribute('href') ?? '';
        if (!rawHref || rawHref.startsWith('#')) continue;
        let u: URL;
        try {
          u = new URL(rawHref, PROFILE_ORIGIN);
        } catch {
          continue;
        }
        if (u.hash === '#intra-reimagined') continue;
        const label = a.textContent?.replace(/\s+/g, ' ').trim();
        const iconCls = a.querySelector('span[class*="icon"], i[class*="icon"]')?.getAttribute('class')?.trim();
        if (u.origin !== PROFILE_ORIGIN) {
          if (u.protocol !== 'https:' || seen.has(u.href)) continue;
          seen.add(u.href);
          tabs.push({
            key: `ext:${u.hostname}`,
            label: label || u.hostname,
            path: u.href,
            icon: iconCls,
            external: true,
          });
          continue;
        }
        const path = u.pathname + u.search;
        if (seen.has(path) || !isIntraSettingsPath(u.pathname)) continue;
        seen.add(path);
        tabs.push({
          key: tabKeyFromPath(u.pathname),
          label: label || tabKeyFromPath(u.pathname),
          path,
          icon: iconCls,
        });
      }
      if (tabs.length) opts.onTabs(tabs);
    } catch {
      /* keep fallback tabs */
    }
  }

  async function show(path: string, options?: { force?: boolean; push?: boolean; resetStack?: boolean }) {
    const id = ++reqId;
    if (options?.resetStack) historyStack = [];
    if (options?.push && currentPath && currentPath !== path) historyStack.push(currentPath);
    currentPath = path;
    opts.onLocation(path, fullUrl(path));

    if (!onProfileOrigin()) {
      renderFallback(
        path,
        '42 Intra settings can only be edited from profile.intra.42.fr.',
        false,
      );
      return;
    }

    if (!options?.force && cache.has(path)) {
      renderDocument(cache.get(path)!, path);
      return;
    }

    setHTML(pane, `<div class="ir-settings-loading">Loading settings…</div>`);
    try {
      const res = await pageFetch(path, { credentials: 'include', headers: { Accept: 'text/html' } });
      if (id !== reqId) return;
      const finalUrl = new URL(res.url);
      if (finalUrl.origin !== PROFILE_ORIGIN) {
        renderFallback(path, 'This section redirects to 42 authentication and must be opened directly.');
        return;
      }
      if (!res.ok) {
        renderFallback(path, `Could not load this page (HTTP ${res.status}).`, true);
        return;
      }
      const doc = parsePage(await res.text());
      if (id !== reqId) return;
      const finalPath = finalUrl.pathname + finalUrl.search;
      cache.set(path, doc);
      cache.set(finalPath, doc);
      currentPath = finalPath;
      renderDocument(doc, finalPath);
    } catch {
      if (id !== reqId) return;
      renderFallback(path, 'This section redirects outside profile.intra.42.fr and must be opened directly.');
    }
  }

  async function sendRailsAction(url: string, method: string, body: BodyInit, isFormData: boolean, targetId: number) {
    try {
      const headers: Record<string, string> = {
        Accept: 'text/html',
        'X-CSRF-Token': getCsrf(),
      };
      if (!isFormData) headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
      const res = await pageFetch(url, {
        method,
        credentials: 'include',
        headers,
        body,
      });
      if (targetId !== reqId) return;
      const finalUrl = new URL(res.url);
      if (finalUrl.origin !== PROFILE_ORIGIN) {
        renderFallback(url, 'This action redirected to 42 authentication and must be completed directly.');
        return;
      }
      if (!res.ok) {
        renderFallback(currentPath || url, `Action failed (HTTP ${res.status}).`, true);
        return;
      }
      const doc = parsePage(await res.text());
      if (targetId !== reqId) return;
      const finalPath = finalUrl.pathname + finalUrl.search;
      cache.clear();
      cache.set(finalPath, doc);
      currentPath = finalPath;
      renderDocument(doc, finalPath);
    } catch {
      if (targetId !== reqId) return;
      renderFallback(currentPath || url, 'Could not complete this request inside the window.', true);
    }
  }

  pane.addEventListener('click', (e) => {
    const target = e.target as Element;
    if (target.closest('.ir-settings-back')) {
      e.preventDefault();
      const prev = historyStack.pop();
      if (prev) void show(prev, { force: true });
      return;
    }
    if (target.closest('#pv3-early-access-button-1')) {
      e.preventDefault();
      window.open(`${PROFILE_ORIGIN}/v3_early_access`, '_blank', 'noopener,noreferrer');
      return;
    }

    // Native Bootstrap collapse toggle (Information, SSH Key, Notifications, Security).
    const collapseTrigger = target.closest<HTMLElement>('[data-toggle="collapse"]');
    if (collapseTrigger) {
      const sel = collapseTrigger.getAttribute('data-target') || collapseTrigger.getAttribute('href') || '';
      if (sel.startsWith('#') && sel.length > 1) {
        const panel = pane.querySelector<HTMLElement>(sel);
        if (panel) {
          e.preventDefault();
          e.stopPropagation();
          panel.classList.remove('collapsing');
          panel.style.height = '';
          const open = panel.classList.toggle('in');
          collapseTrigger.setAttribute('aria-expanded', String(open));
          return;
        }
      }
    }

    const a = target.closest<HTMLAnchorElement>('a[href]');
    if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const rawHref = a.getAttribute('href') ?? '';
    if (!rawHref || rawHref.startsWith('#')) return;

    const method = a.dataset.method?.toLowerCase();
    if (method && ['delete', 'post', 'put', 'patch'].includes(method)) {
      e.preventDefault();
      if (!onProfileOrigin()) return;
      let dest: URL;
      try {
        dest = new URL(a.href, PROFILE_ORIGIN);
      } catch {
        return;
      }
      if (dest.origin !== PROFILE_ORIGIN) {
        window.open(fullUrl(currentPath || '/securities'), '_blank', 'noopener,noreferrer');
        return;
      }
      if (a.dataset.confirm && !window.confirm(a.dataset.confirm)) return;
      const id = ++reqId;
      const params = new URLSearchParams({
        _method: method,
        authenticity_token: getCsrf(),
      });
      a.classList.add('disabled');
      void sendRailsAction(a.href, 'POST', params, false, id);
      return;
    }

    let u: URL;
    try {
      u = new URL(a.href, PROFILE_ORIGIN);
    } catch {
      return;
    }
    if (u.origin === PROFILE_ORIGIN && isIntraSettingsPath(u.pathname)) {
      e.preventDefault();
      void show(u.pathname + u.search, { force: true, push: true });
    }
  });

  pane.addEventListener('submit', (e) => {
    const form = (e.target as Element).closest?.<HTMLFormElement>('form');
    if (!form || !form.closest('.ir-settings-intra, .ir-settings-intra-native')) return;
    const actionRaw = form.getAttribute('action') || currentPath;
    let actionUrl: URL;
    try {
      actionUrl = new URL(actionRaw, PROFILE_ORIGIN);
    } catch {
      return;
    }
    if (actionUrl.origin !== PROFILE_ORIGIN) return;

    e.preventDefault();
    const submitter = (e as SubmitEvent).submitter as HTMLElement | null;
    const confirmMsg = submitter?.dataset.confirm || form.dataset.confirm;
    if (confirmMsg && !window.confirm(confirmMsg)) return;

    const formData = new FormData(form);
    if (submitter instanceof HTMLButtonElement || submitter instanceof HTMLInputElement) {
      if (submitter.name) formData.append(submitter.name, submitter.value);
    }

    const method = (form.getAttribute('method') || 'GET').toUpperCase();
    if (method === 'GET') {
      const qs = new URLSearchParams();
      for (const [k, v] of formData.entries()) {
        if (typeof v === 'string') qs.append(k, v);
      }
      const query = qs.toString();
      void show(actionUrl.pathname + (query ? `?${query}` : ''), { force: true, push: true });
      return;
    }

    const token = getCsrf();
    if (token && !formData.has('authenticity_token')) formData.set('authenticity_token', token);
    const hasFile = form.enctype === 'multipart/form-data' || !!form.querySelector('input[type="file"]');

    const buttons = [...form.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button[type="submit"], input[type="submit"], button:not([type])')];
    for (const btn of buttons) {
      btn.disabled = true;
      if (btn instanceof HTMLButtonElement && !btn.dataset.irOrig) {
        btn.dataset.irOrig = btn.textContent ?? '';
        btn.textContent = 'Saving…';
      } else if (btn instanceof HTMLInputElement && !btn.dataset.irOrig) {
        btn.dataset.irOrig = btn.value;
        btn.value = 'Saving…';
      }
    }

    // Rails UJS data-remote="true" forms (e.g. Notifications /mails): submit via AJAX and show inline feedback.
    if (form.dataset.remote === 'true') {
      const body: BodyInit = hasFile
        ? formData
        : (() => {
            const p = new URLSearchParams();
            for (const [k, v] of formData.entries()) if (typeof v === 'string') p.append(k, v);
            return p;
          })();
      const headers: Record<string, string> = {
        Accept: 'text/javascript, application/json, text/html, */*',
        'X-CSRF-Token': token,
        'X-Requested-With': 'XMLHttpRequest',
      };
      if (!hasFile) headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
      void pageFetch(actionUrl.href, { method: 'POST', credentials: 'include', headers, body })
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          cache.delete(currentPath);
          for (const btn of buttons) {
            if (btn instanceof HTMLButtonElement) btn.textContent = 'Saved ✓';
            else if (btn instanceof HTMLInputElement) btn.value = 'Saved ✓';
          }
          setTimeout(() => {
            for (const btn of buttons) {
              btn.disabled = false;
              if (btn instanceof HTMLButtonElement && btn.dataset.irOrig !== undefined) btn.textContent = btn.dataset.irOrig;
              else if (btn instanceof HTMLInputElement && btn.dataset.irOrig !== undefined) btn.value = btn.dataset.irOrig;
            }
          }, 1500);
        })
        .catch(() => {
          for (const btn of buttons) {
            btn.disabled = false;
            if (btn instanceof HTMLButtonElement && btn.dataset.irOrig !== undefined) btn.textContent = 'Error';
            else if (btn instanceof HTMLInputElement && btn.dataset.irOrig !== undefined) btn.value = 'Error';
          }
        });
      return;
    }

    const id = ++reqId;
    if (hasFile) {
      void sendRailsAction(actionUrl.href, 'POST', formData, true, id);
    } else {
      const params = new URLSearchParams();
      for (const [k, v] of formData.entries()) {
        if (typeof v === 'string') params.append(k, v);
      }
      void sendRailsAction(actionUrl.href, 'POST', params, false, id);
    }
  });

  return { discover, show, rerender };
}
