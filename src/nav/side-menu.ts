// The Projects icon in the left sidebar opens a floating panel next to the sidebar, like the Friends
// one, from every intra page, instead of going to projects.intra.42.fr (a modified or middle click
// still does). It holds the projects site's own menu ("Menu": My projects, Holy Graph…), then your
// projects like the home page's Projects card, names only: "In progress", the recommended ones and
// your finished ones (from your profile page).
//  - On projects.intra.42.fr that column is already on the page: it leaves the page (which gets its
//    width back) and becomes the panel, intra's own element restyled in place (side-menu.css).
//  - Elsewhere the panel is built on first open from projects.intra.42.fr's home page.
// Phones open it over the whole screen above the bottom bar, like Friends.
import { myLogin } from '../core/me';
import { fetchProjectsHome, fetchRecommended } from '../profile/cards/projects';

const PROJECTS = 'https://projects.intra.42.fr';
const ON = 'ir-menu-panel';
const IN_PLACE = 'ir-menu-inplace';
const OPEN = 'ir-menu-open';
const PANEL_ID = 'ir-side-menu';

const html = document.documentElement;

/** Called once per page, after the sidebar tools are in place (content.ts). */
export function initSideMenu() {
  const nav = document.querySelector<HTMLElement>('.main-left-navbar');
  const sidebar = nav?.closest<HTMLElement>('.page-sidebar');
  const icon = nav?.querySelector<HTMLAnchorElement>(`a[href^="${PROJECTS}"]`);
  // Without the sidebar tools (settings) everything stays as intra has it.
  if (!nav || !sidebar || !icon || !document.getElementById('ir-side-tools') || html.classList.contains(ON)) return;

  // On the projects site, its own column; anywhere else, ours (filled on first open).
  const own = location.origin === PROJECTS ? sidebar.querySelector<HTMLElement>('.app-sidebar-left') : null;
  const inPlace = !!own?.querySelector('a[href]');
  const menu = inPlace ? own! : document.createElement('div');
  menu.id = PANEL_ID;
  if (!inPlace) {
    menu.className = 'app-sidebar-left';
    menu.append(note('Loading…'));
    sidebar.append(menu);
  }
  let filled = false;
  const fill = () => {
    if (filled) return;
    filled = true;
    void (inPlace ? fillProjects(menu) : buildMenu(menu).then(() => fillProjects(menu)));
  };

  const setOpen = (on: boolean) => {
    if (on) fill();
    html.classList.toggle(OPEN, on);
    icon.setAttribute('aria-expanded', String(on));
    // One floating panel at a time: Friends sits in the same place.
    if (on && html.classList.contains('ir-friends-open')) document.querySelector<HTMLElement>('#ir-friends-tool > a')?.click();
  };

  // Where the panel goes: right of the icon bar (and, in place, what's left of the sidebar).
  const place = () => html.style.setProperty('--ir-nav-w', `${Math.round(nav.getBoundingClientRect().width)}px`);
  place();
  addEventListener('resize', place);
  html.classList.add(ON);
  if (inPlace) {
    html.classList.add(IN_PLACE);
    fill(); // already on the page: its lists can fill in now
  }

  icon.setAttribute('aria-controls', PANEL_ID);
  icon.setAttribute('aria-expanded', 'false');
  icon.title = 'Projects';
  icon.addEventListener('click', (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // new tab / window: the link
    e.preventDefault();
    setOpen(!html.classList.contains(OPEN));
  });

  // Closes with Escape, a click anywhere else, or when Friends opens.
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && html.classList.contains(OPEN)) setOpen(false);
  });
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (!html.classList.contains(OPEN)) return;
      const path = e.composedPath();
      if (!path.includes(menu) && !path.includes(icon)) setOpen(false);
    },
    true,
  );
  new MutationObserver(() => {
    if (html.classList.contains('ir-friends-open') && html.classList.contains(OPEN)) setOpen(false);
  }).observe(html, { attributes: true, attributeFilter: ['class'] });
}

const note = (text: string) => {
  const p = document.createElement('p');
  p.className = 'ir-menu-note';
  p.textContent = text;
  return p;
};

/** Away from the projects site: its column ("Menu", "Your projects"), copied from its home page. */
async function buildMenu(menu: HTMLElement) {
  const doc = await fetchProjectsHome();
  const column = doc?.querySelector('.app-sidebar-left');
  if (!column?.querySelector('a[href]')) {
    menu.replaceChildren(note('Couldn’t load the projects menu.'));
    return;
  }
  const copy = document.importNode(column, true);
  // Its links are relative to the projects site; only its links and icons are kept.
  for (const a of copy.querySelectorAll<HTMLAnchorElement>('a[href]')) a.href = new URL(a.getAttribute('href')!, `${PROJECTS}/`).href;
  for (const el of copy.querySelectorAll('script, style, form, iframe')) el.remove();
  menu.replaceChildren(...copy.childNodes);
}

// ---------- the project lists ----------


const MARKS_KEY = 'intra-reimagined:menu-marks';
const MARKS_TTL = 10 * 60_000;

type Item = { name: string; href: string };

/**
 * Your finished projects, in your profile page's Marks order, from that list (fetched once per
 * MARKS_TTL per tab). 42cursus only when there are any, so the piscine's don't crowd them out.
 */
async function fetchMarks(login: string): Promise<Item[]> {
  try {
    const hit = JSON.parse(sessionStorage.getItem(MARKS_KEY) ?? 'null') as { login: string; at: number; items: Item[] } | null;
    if (hit && hit.login === login && Date.now() - hit.at < MARKS_TTL) return hit.items;
  } catch {}
  try {
    const res = await fetch(`https://profile.intra.42.fr/users/${encodeURIComponent(login)}`, { credentials: 'include', headers: { Accept: 'text/html' } });
    if (!res.ok) return [];
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    const rows = [...doc.querySelectorAll<HTMLElement>('#marks .overflowable-item > .main-project-item[data-project]')].filter(
      (r) => !r.querySelector('[class*="icon-clock"]'), // still in progress: listed above
    );
    const core = rows.filter((r) => /(^|\s)42cursus(\s|$)/.test(r.dataset.cursus ?? ''));
    const items = (core.length ? core : rows).flatMap((r) => {
      const name = r.querySelector('.marked-title > a')?.textContent?.trim();
      const slug = r.dataset.project!;
      return name && /^[\w.-]{1,100}$/.test(slug) ? [{ name, href: `${PROJECTS}/projects/${slug}` }] : [];
    });
    try {
      sessionStorage.setItem(MARKS_KEY, JSON.stringify({ login, at: Date.now(), items }));
    } catch {}
    return items;
  } catch {
    return [];
  }
}

/** A heading and its list, built like intra's own in the column (so they look the same). */
function section(title: string, items: Item[]) {
  const head = document.createElement('div');
  head.className = 'marked-title';
  head.textContent = title;
  const list = document.createElement('div');
  list.className = 'projects-menu-list ir-menu-projects';
  for (const p of items) {
    const a = document.createElement('a');
    a.className = 'project-item sidebar-item';
    a.href = p.href;
    a.textContent = p.name;
    list.append(a);
  }
  return [head, list];
}

/** The page's own project stands out in the lists. */
function markCurrent(menu: HTMLElement) {
  for (const a of menu.querySelectorAll<HTMLAnchorElement>('.ir-menu-projects a[href]')) {
    const u = new URL(a.href);
    a.classList.toggle('ir-current', u.origin === location.origin && u.pathname.replace(/\/$/, '') === location.pathname.replace(/\/$/, ''));
  }
}

async function fillProjects(menu: HTMLElement) {
  if (menu.querySelector('.ir-menu-added')) return;
  // Intra's "Your projects" is what you're doing now: "In progress", names only.
  const titles = [...menu.querySelectorAll<HTMLElement>(':scope > .marked-title')];
  const yours = titles.find((t) => /your projects/i.test(t.textContent ?? ''));
  const yourList = yours?.nextElementSibling;
  if (yours && yourList?.classList.contains('projects-menu-list')) {
    yours.textContent = 'In progress';
    yourList.classList.add('ir-menu-projects');
  }
  const doing = new Set([...(yourList?.querySelectorAll<HTMLAnchorElement>('a[href]') ?? [])].map((a) => a.textContent?.trim()));

  const login = myLogin();
  const [recommended, marks] = await Promise.all([fetchRecommended(), login ? fetchMarks(login) : Promise.resolve([])]);
  if (menu.querySelector('.ir-menu-added')) return;
  const added: Element[] = [];
  if (recommended.length) added.push(...section('Recommended', recommended));
  const done = marks.filter((m) => !doing.has(m.name));
  if (done.length) added.push(...section('Marks', done));
  added.forEach((el) => el.classList.add('ir-menu-added'));
  menu.append(...added);
  markCurrent(menu);
}
