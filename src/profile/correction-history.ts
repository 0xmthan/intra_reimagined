// The correction point history (/users/<login>/correction_point_historics), with filters on top:
//   - role: All / Evaluator (they evaluated someone) / Evaluated (someone evaluated them) / Other
//   - project: every project that shows up in the history
// Each entry reads "<evaluator> evaluated <evaluated…> on <project> on <date>" (or "missed evaluation
// with"), so the role is where the page's owner is among the links. The history is paginated:
// on open we pull the other pages in (same HTML, our cookies) and drop the pagination.
// Intra's own list stays; filtering only hides entries, and days left empty.
import { el } from './cards/achievements';

type Role = 'evaluator' | 'evaluated' | 'other';
type Entry = { nodes: HTMLElement[]; role: Role; project: string; defense: string };
type RoleTab = 'all' | Role;

const PATH = /^\/users\/([a-z0-9-]+)\/correction_point_historics\/?$/i;
const ROLES: [RoleTab, string][] = [
  ['all', 'All'],
  ['evaluator', 'Evaluator'],
  ['evaluated', 'Evaluated'],
  ['other', 'Other'],
];

const loginOf = (a: Element) =>
  (a.getAttribute('data-tooltip-login') || a.getAttribute('href')?.match(/\/users\/([a-z0-9-]+)\/?$/i)?.[1] || '').toLowerCase();

/** "on CPP Module 01" / "on Aralık 04, 2026 17:00": the text after the last link, before the <br>. */
function tail(content: HTMLElement) {
  const lines: string[] = [];
  const links = content.querySelectorAll('a');
  let n = links.length ? links[links.length - 1].nextSibling : null;
  for (; n && n.nodeName !== 'BR'; n = n.nextSibling) lines.push(...(n.textContent ?? '').split('\n'));
  return lines.map((l) => l.trim()).filter(Boolean);
}

function parse(list: Element, owner: string): Entry[] {
  const out: Entry[] = [];
  for (const title of list.querySelectorAll<HTMLElement>('.changelog-main > p.title')) {
    const content = title.nextElementSibling as HTMLElement | null;
    if (!content?.matches('p.content')) continue;
    const nodes = [title, content];
    const spacer = content.nextElementSibling as HTMLElement | null;
    if (spacer?.matches('p:not([class])') && !spacer.textContent?.trim()) nodes.push(spacer);
    const who = [...content.querySelectorAll('a')].map(loginOf);
    // A team project lists every member it evaluated: "<evaluator> evaluated <a> <b> on …".
    const role: Role = who[0] === owner ? 'evaluator' : who.slice(1).includes(owner) ? 'evaluated' : 'other';
    const [on, when] = tail(content).filter((l) => l.startsWith('on '));
    const project = who.length >= 2 && on ? on.slice(3) : '';
    out.push({ nodes, role, project, defense: project && `${who.join(',')}|${project}|${when ?? ''}` });
  }
  return out;
}

/** Last page number in intra's pagination (1 when there's none). On the last page there's no
 *  "Last" link and the active page links to javascript:void(0), so start from the URL's page. */
function pageCount(doc: ParentNode) {
  let max = Math.max(1, Number(new URLSearchParams(location.search).get('page')) || 1);
  for (const a of doc.querySelectorAll<HTMLAnchorElement>('.pagination a[href*="page="]')) {
    const n = Number(new URL(a.href, location.href).searchParams.get('page'));
    if (n > max) max = n;
  }
  return max;
}

async function fetchPage(login: string, page: number) {
  const res = await fetch(`/users/${encodeURIComponent(login)}/correction_point_historics?page=${page}`, {
    credentials: 'include',
    headers: { Accept: 'text/html' },
  });
  if (!res.ok) throw new Error(String(res.status));
  return new DOMParser().parseFromString(await res.text(), 'text/html');
}

const dayOf = (item: Element) => item.querySelector('.changelog-left [data-date]')?.getAttribute('data-date') ?? '';

export function reworkCorrectionHistory() {
  const login = location.pathname.match(PATH)?.[1];
  if (!login) return;
  const list = document.querySelector<HTMLElement>('.changelogs-list');
  if (!list || list.dataset.irDone) return;
  list.dataset.irDone = '1';
  const owner = login.toLowerCase();
  const pages = pageCount(document);
  const current = Math.min(pages, Math.max(1, Number(new URLSearchParams(location.search).get('page')) || 1));

  let entries = parse(list, owner);
  let role: RoleTab = 'all';
  let project = '';
  
  const bar = el('div', 'ir-ap-tools ir-cph');
  const tabs = el('div', 'ir-ap-tabs');
  tabs.setAttribute('role', 'tablist');
  const select = el('select', 'ir-ap-search ir-cph-project');
  select.setAttribute('aria-label', 'Project');
  const status = el('span', 'ir-cph-status');
  bar.append(tabs, select, status);
  list.before(bar);

  /** Distinct defenses rather than entries: a defense is planned (−1) and may be refunded (+1). */
  const count = (match: (e: Entry) => boolean) => {
    const seen = new Set<string>();
    let n = 0;
    for (const e of entries) {
      if (!match(e)) continue;
      if (!e.defense) n++;
      else if (!seen.has(e.defense)) seen.add(e.defense), n++;
    }
    return n;
  };

  const renderTabs = () => {
    tabs.replaceChildren(
      ...ROLES.map(([key, label]) => {
        const b = el('button', '', label);
        b.type = 'button';
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-selected', String(role === key));
        b.append(el('span', '', String(count((e) => (key === 'all' || e.role === key) && (!project || e.project === project)))));
        b.onclick = () => choose(key, project);
        return b;
      }),
    );
  };

  const renderSelect = () => {
    const per = new Map<string, number>();
    for (const e of entries) if (e.project && (role === 'all' || e.role === role)) per.set(e.project, 0);
    for (const p of per.keys()) per.set(p, count((e) => e.project === p && (role === 'all' || e.role === role)));
    if (project && !per.has(project)) per.set(project, 0);
    const all = el('option', '', 'All projects');
    all.value = '';
    select.replaceChildren(
      all,
      ...[...per.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([p, n]) => {
          const o = el('option', '', `${p} (${n})`);
          o.value = p;
          return o;
        }),
    );
    select.value = project;
  };

  const apply = () => {
    for (const e of entries) {
      const show = (role === 'all' || e.role === role) && (!project || e.project === project);
      for (const n of e.nodes) n.hidden = !show;
    }
    for (const item of list.querySelectorAll<HTMLElement>('.changelog-item')) {
      item.hidden = !item.querySelector('.changelog-main > p.title:not([hidden])');
    }
    renderTabs();
    renderSelect();
  };

  /** Every other page, in order, into this list; days split across two pages become one again. */
  const loadAll = () =>
    (async () => {
      if (pages <= 1) return;
      const docs = new Map<number, Document>();
      for (let p = 1; p <= pages; p++) {
        if (p === current) continue;
        status.textContent = `Loading page ${p} of ${pages}…`;
        docs.set(p, await fetchPage(login, p));
      }
      const items: Element[] = [];
      for (let p = 1; p <= pages; p++) {
        if (p === current) items.push(...list.querySelectorAll(':scope > .changelog-item'));
        else items.push(...(docs.get(p)?.querySelectorAll('.changelogs-list > .changelog-item') ?? []));
      }
      const merged: Element[] = [];
      for (const item of items) {
        const prev = merged[merged.length - 1];
        const main = item.querySelector('.changelog-main');
        if (prev && main && dayOf(prev) && dayOf(prev) === dayOf(item)) prev.querySelector('.changelog-main')?.append(...main.childNodes);
        else merged.push(item.ownerDocument === document ? item : document.adoptNode(item));
      }
      list.replaceChildren(...merged);
      for (const nav of document.querySelectorAll<HTMLElement>('.pagination')) nav.hidden = true;
      entries = parse(list, owner);
      status.textContent = '';
    })().catch(() => {
      status.textContent = `Could not load the other pages: counting page ${current} only.`;
    });

  const choose = (r: RoleTab, p: string) => {
    role = r;
    project = p;
    apply();
  };

  select.onchange = () => choose(role, select.value);
  apply();
  // Counts mean the whole history from the start, not just this page.
  if (pages > 1) void loadAll().then(apply);
}
