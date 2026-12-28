// The achievements page (/users/<login>/achievements, also what our Achievements window shows), rebuilt
// from what intra puts in it, after Minecraft's advancements screen (all drawn here, in the theme's colours):
//   - an XP bar: earned of total, with tier counts as copper, iron, gold and diamond
//   - a tab per category on a window's edge, Earned / Locked / All, and a search
//   - per category a tree: each series (Bonus Hunter 1–4, CodinGame Challenger: Fall/Summer/…) is a branch
//     of item frames, one per level; achievements without levels are loose frames under it
//   - a frame's shape says how hard it is, its colour the tier, and one not earned yet has a durability
//     bar for how far along it is, when intra counts it; hover, focus or tap it for the rest,
//     with its icon large
// It replaces intra's list and filters (nothing of ours depends on their scripts).
import { ago, el, parseAchievements, type Ach } from './cards/achievements';

const KINDS: [string, string][] = [
  ['project', 'Project'],
  ['social', 'Social'],
  ['scolarity', 'Scolarity'],
  ['pedagogy', 'Pedagogy'],
];
const TIERS: [string, string][] = [
  ['platinum', 'Platinum'],
  ['gold', 'Gold'],
  ['silver', 'Silver'],
  ['bronze', 'Bronze'],
];
const STATUSES = ['all', 'earned', 'locked'] as const;
type Status = (typeof STATUSES)[number];

type Group = { title: string; levels: Ach[]; earned: number; latest: number; kind: string };

/** Series: intra's own (same data-name), or names sharing what comes before a colon. Latest earned first. */
function groups(all: Ach[]): Group[] {
  const map = new Map<string, Ach[]>();
  const key = (a: Ach) => (a.name.includes(':') ? a.name.split(':')[0].trim() : a.series);
  for (const a of all) map.set(key(a), [...(map.get(key(a)) ?? []), a]);
  return [...map.entries()]
    .map(([k, levels]): Group => {
      // By level; those that share one (CodinGame's seasons), earned first.
      levels.sort((a, b) => a.level - b.level || Number(b.done) - Number(a.done) || (a.date ?? 0) - (b.date ?? 0));
      // 42 has no icon for some levels (Fast & Studious 2–4): they get the closest one before, or else after.
      const icons = levels.map((a) => a.img);
      levels = levels.map((a, i) => (a.img ? a : { ...a, img: icons.slice(0, i).reverse().find(Boolean) ?? icons.find(Boolean) }));
      return {
        title: levels.length > 1 ? k : levels[0].name,
        levels,
        earned: levels.filter((a) => a.done).length,
        latest: Math.max(0, ...levels.map((a) => (a.done && a.date) || 0)),
        kind: levels[0].kind ?? '',
      };
    })
    .sort((a, b) => Number(b.earned > 0) - Number(a.earned > 0) || b.latest - a.latest || a.title.localeCompare(b.title));
}

function icon(src: string | undefined) {
  if (!src) return [el('span', 'ir-mc-noicon', '?')];
  const img = el('img');
  img.src = src;
  img.alt = '';
  img.loading = 'lazy';
  return [img];
}

/** How far along one that isn't earned yet is; nothing for one-step ones, where it would only say 0 of 1. */
const progressOf = (a: Ach) => (!a.done && a.progress && a.progress[1] > 1 ? { text: a.progress.join(' / '), part: Math.min(1, a.progress[0] / a.progress[1]) } : undefined);

const stateOf = (a: Ach) => (a.done ? (a.date ? `Earned ${ago(a.date)}` : 'Earned') : 'Locked');

function frame(a: Ach) {
  const f = el('button', `ir-mc-frame ${a.done ? 'done' : 'locked'} ${a.tier ?? ''}`);
  f.type = 'button';
  const p = progressOf(a);
  f.setAttribute('aria-label', [a.name, a.desc, stateOf(a), p?.text].filter(Boolean).join('. '));
  f.append(...icon(a.img));
  if (p && p.part > 0) {
    const bar = el('i', 'ir-mc-durability');
    bar.style.setProperty('--p', String(p.part));
    f.append(bar);
  }
  return f;
}

/** The hovered frame's box: its name over a bar as full as its progress, then what it asks and gives. */
function tooltip(root: HTMLElement, of: WeakMap<Element, Ach>) {
  const tip = el('div', 'ir-mc-tip');
  tip.setAttribute('aria-hidden', 'true'); // the frames' labels say the same
  tip.hidden = true;
  let on: HTMLElement | undefined;

  const hide = () => {
    on?.classList.remove('on');
    on = undefined;
    tip.hidden = true;
  };
  const show = (f: HTMLElement) => {
    const a = of.get(f);
    if (!a || f === on) return;
    hide();
    on = f;
    f.classList.add('on');
    const p = progressOf(a);
    const head = el('div', 'ir-mc-tiphead');
    head.style.setProperty('--p', String(a.done ? 1 : (p?.part ?? 0)));
    head.append(el('b', '', a.name));
    if (p) head.append(el('span', '', p.text));
    const foot = el('div', 'ir-mc-tipfoot');
    foot.append(el('span', a.done ? 'done' : '', stateOf(a)));
    const tier = TIERS.find(([t]) => t === a.tier);
    if (tier) foot.append(el('span', `ir-mc-ore ${tier[0]}`, tier[1]));
    if (a.wallet) foot.append(el('span', 'ir-ap-wallet', `+${a.wallet}`));
    if (a.title) foot.append(el('span', 'ir-ap-title', a.title));
    const body = el('div', 'ir-mc-tipbody');
    const text = el('div');
    text.append(el('p', '', a.desc), foot);
    body.append(...(a.img ? icon(a.img) : []), text);
    tip.replaceChildren(head, body);
    tip.className = `ir-mc-tip right${a.done ? ' done' : ''}`; // measured with room for the frame
    tip.hidden = false;

    // The frame sits on the title's start, or its end when there's no room to the right; under it on phones.
    const r = root.getBoundingClientRect();
    const b = f.getBoundingClientRect();
    const [x, width] = [b.left - r.left, tip.offsetWidth];
    const side = x - 8 + width <= r.width ? 'right' : x + b.width + 8 - width >= 0 ? 'left' : 'under';
    tip.classList.replace('right', side);
    tip.style.left = `${side === 'right' ? x - 8 : side === 'left' ? x + b.width + 8 - width : Math.max(0, Math.min(x + b.width / 2 - width / 2, r.width - width))}px`;
    // The rest goes above the title when it doesn't fit below (phones have our bar at the bottom).
    const [y, height] = [(b.height - head.offsetHeight) / 2, tip.offsetHeight];
    const bottom = b.top + (side === 'under' ? b.height + 8 : y) + height;
    const above = side === 'under' ? -8 - height : y + head.offsetHeight - height;
    const up = bottom > window.innerHeight - (window.innerWidth < 768 ? 64 : 4) && b.top + above > 0;
    tip.classList.toggle('up', up);
    tip.style.top = `${b.top - r.top + (up ? above : side === 'under' ? b.height + 8 : y)}px`;
  };

  const frameOf = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>('.ir-mc-frame') : null);
  root.addEventListener('pointerover', (e) => {
    const f = frameOf(e.target);
    if (f) show(f);
    else hide();
  });
  root.addEventListener('pointerleave', hide);
  root.addEventListener('focusin', (e) => {
    const f = frameOf(e.target);
    if (f) show(f);
  });
  root.addEventListener('focusout', hide);
  root.addEventListener('keydown', (e) => e.key === 'Escape' && hide());
  window.addEventListener('resize', hide); // the frames move
  root.append(tip);
  return hide;
}

/** Intra's achievements page: ours in place of its list. */
export function reworkAchievementsPage() {
  if (!/^\/users\/[a-z0-9-]+\/achievements\/?$/i.test(location.pathname)) return;
  const host = document.querySelector<HTMLElement>('.achievements-container');
  if (!host || host.dataset.irDone) return;
  const all = parseAchievements(document);
  if (!all.length) return;
  host.dataset.irDone = '1';
  document.documentElement.classList.add('ir-achp-page');
  host.replaceChildren(buildAchievements(all));
}

/** The whole screen, for the page above and for our Achievements window (slots.ts). */
export function buildAchievements(all: Ach[]): HTMLElement {
  const gs = groups(all);
  const earned = all.filter((a) => a.done);
  const kinds = [...KINDS];
  if (gs.some((g) => !KINDS.some(([k]) => k === g.kind))) kinds.push(['other', 'Other']);
  const kindOf = (g: Group) => (KINDS.some(([k]) => k === g.kind) ? g.kind : 'other');

  const root = el('section', 'ir-mc');

  // The XP bar.
  const xp = el('header', 'ir-mc-xp');
  const pct = Math.round((earned.length / all.length) * 100);
  const bar = el('div', 'ir-mc-xpbar');
  bar.style.setProperty('--p', String(earned.length / all.length));
  const ores = el('div', 'ir-mc-ores');
  for (const [t, label] of TIERS) {
    const s = el('span', `ir-mc-ore ${t}`);
    s.append(el('b', '', String(earned.filter((a) => a.tier === t).length)), ` ${label}`);
    ores.append(s);
  }
  const wallet = earned.reduce((x, a) => x + (a.wallet ? Number.parseInt(a.wallet, 10) : 0), 0);
  if (wallet) ores.append(el('span', 'ir-ap-wallet', `+${wallet}₳`));
  xp.append(el('span', 'ir-mc-of', `${pct}% of ${all.length}`), el('b', 'ir-mc-level', String(earned.length)), ores, bar);

  // The window: tabs on its edge, a title bar with the filters, the trees.
  let kind = '';
  let st: Status = 'all';
  const tabs = el('div', 'ir-mc-tabs');
  tabs.setAttribute('role', 'tablist');
  const tabButtons = [['', 'All'], ...kinds].map(([k, label]) => {
    const inKind = gs.filter((g) => !k || kindOf(g) === k);
    const levels = inKind.flatMap((g) => g.levels);
    const b = el('button', 'ir-mc-tab');
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.append(el('b', '', label), el('span', '', `${levels.filter((a) => a.done).length}/${levels.length}`));
    b.addEventListener('click', () => {
      kind = k;
      update();
    });
    return { k, b };
  });
  tabs.append(...tabButtons.map((t) => t.b));

  const status = el('div', 'ir-mc-status');
  status.setAttribute('role', 'radiogroup');
  const statusButtons = STATUSES.map((v) => {
    const b = el('button', '', v[0].toUpperCase() + v.slice(1));
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.addEventListener('click', () => {
      st = v;
      update();
    });
    return b;
  });
  status.append(...statusButtons);
  const search = el('input', 'ir-mc-search');
  search.type = 'search';
  search.placeholder = 'Search';
  search.setAttribute('aria-label', 'Search achievements');
  search.addEventListener('input', () => update());
  const title = el('div', 'ir-mc-title');
  title.append(el('h2', '', 'Achievements'), status, search);

  const of = new WeakMap<Element, Ach>();
  const framed = (a: Ach) => {
    const f = frame(a);
    of.set(f, a);
    return f;
  };
  const trees = kinds.map(([k, label]) => {
    const mine = gs.filter((g) => kindOf(g) === k);
    const box = el('section', 'ir-mc-tree');
    const head = el('h3', '', label);
    const branches = el('div', 'ir-mc-branches');
    const loose = el('div', 'ir-mc-loose');
    const nodes = mine.map((g) => {
      if (g.levels.length === 1) return { g, into: loose, node: framed(g.levels[0]) as HTMLElement };
      const node = el('div', 'ir-mc-branch');
      const name = el('div', 'ir-mc-name', g.title);
      name.append(el('span', g.earned === g.levels.length ? 'full' : '', `${g.earned}/${g.levels.length}`));
      const chain = el('div', 'ir-mc-chain');
      chain.append(
        ...g.levels.map((a) => {
          const link = el('div', `ir-mc-link${a.done ? ' done' : ''}`);
          link.append(framed(a));
          return link;
        }),
      );
      node.append(name, chain);
      return { g, into: branches, node };
    });
    box.append(head, branches, loose);
    return { k, box, branches, loose, nodes };
  });
  const ground = el('div', 'ir-mc-ground');
  const empty = el('p', 'ir-mc-empty', 'Nothing matches.');
  ground.append(...trees.map((t) => t.box), empty);
  const win = el('div', 'ir-mc-window');
  win.append(title, ground);
  root.append(xp, tabs, win);
  const hideTip = tooltip(root, of);

  function update() {
    hideTip();
    for (const { k, b } of tabButtons) b.setAttribute('aria-selected', String(k === kind));
    statusButtons.forEach((b, i) => b.setAttribute('aria-checked', String(STATUSES[i] === st)));
    const q = search.value.trim().toLowerCase();
    const matches = (g: Group) =>
      (st === 'all' || (st === 'earned' ? g.earned > 0 : g.earned < g.levels.length)) &&
      (!q || g.levels.some((a) => a.name.toLowerCase().includes(q) || a.desc.toLowerCase().includes(q)));
    let shown = 0;
    for (const t of trees) {
      const on = !kind || t.k === kind ? t.nodes.filter((n) => matches(n.g)) : [];
      // Only what's shown is in the tree: its lines end at the last branch.
      for (const into of [t.branches, t.loose]) {
        const nodes = on.filter((n) => n.into === into).map((n) => n.node);
        into.replaceChildren(...nodes);
        into.hidden = !nodes.length;
        into.style.setProperty('--n', String(nodes.length));
      }
      t.box.hidden = !on.length;
      shown += on.length;
    }
    empty.hidden = shown > 0;
  }
  update();
  return root;
}
