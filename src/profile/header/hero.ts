// The new profile header ("Sleek" design). Replaces intra's banner on v2 profile pages; intra's
// original banner stays in the page (hidden) so its interactive controls keep working and we can
// drive them: title picker, cursus select and "give points".
//
// Built in layers so animated backgrounds can drop in later without touching the rest:
//   .bg (cover image today; canvas/video later) → .scrim (keeps text readable) → .inner (content)
import css from './hero.css?inline';
import { DEFAULT_BANNER_POSITION, checkBannerPosition, checkBannerUrl, fetchAvatar, fetchBanner, fetchStatus, fetchTitles, fetchCoalition, fetchEvalStats, fetchGoals, fetchIrUser, fetchLogtimeDays, fetchLogtimeWeeks, fetchPiscine, fetchPiscineFromProfile, fetchProfile, readHero, shortTitle, type ApiPiscine, type Badge, type CustomBanner, type EvalStats, type Goals, type HeroData, type IrUser, type ProfilePart, type ProfileStatus, type ServerTitle, type Week, lastWeeks } from '../data';
import { PACES } from '../../pace/types';
import { rememberCoalitionColor, syncOwnTheme, showVisitedTheme } from '../../theme/theme';
import { bindPaceTooltips, fmtIsoDate, loadPace, paceSegments, paceTrackHtml } from '../../pace/timeline';
import type { PaceProfile } from '../../pace/types';
import { addTooltip } from '../../ui/tooltip';
import { myLogin } from '../../core/me';
import { openPiscineList } from '../windows/piscine-list';
import { openTitleHolders } from '../windows/title-holders';
import { NEEDS_LOGIN, connect } from '../../core/auth';
import { openBannerEditor } from './banner';
import { clearsIn, openStatusEditor } from './status';
import { cacheAvatar, cachedAvatar, openAvatarEditor } from './avatar';
import { cacheProfile, cachedProfile } from '../profile-cache';
import { setHTML } from '../../core/html';
import { openClusters } from '../../clusters/clusters';
import { bindFriendButton } from '../../pages/friends';
import { attachBlackhole } from './blackhole';

export const HERO_ID = 'ir-hero';
const ON_CLASS = 'ir-hero-on';
const DAY_MS = 86_400_000;

/** Every pace as a chip (beside the next milestone's date): the student's highlighted, faster ones
 * crossed out, slower ones dimmed.
 * Your own profile (the pace API leaves `pace` out, null, for anyone else), or anyone on probation
 * (always pace 24). */
function pacesHtml(mine: number, own = true) {
  const all = [...new Set([...PACES, mine])].sort((a, b) => a - b);
  const chip = (p: number) => {
    const kind = p < mine ? 'gone' : p === mine ? 'mine' : 'slower';
    const tip = p === mine
      ? own ? `Your pace: common core in ${p} months` : `On probation: pace ${p}, common core in ${p} months`
      : p < mine ? `Pace ${p}: faster than ${own ? 'yours' : 'theirs'}` : `Pace ${p}`;
    return `<span class="pace ${kind}" data-tip="${tip}">${p}</span>`;
  };
  return `<div class="paces">${all.map(chip).join('')}</div>`;
}


const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

interface State {
  data: HeroData;
  goals?: Goals;
  /** Set once the goals request finished, so cards can tell "loading" from "nothing to show". */
  goalsLoaded?: boolean;
  /** Official piscine from our API server, preferred over the month guessed from projects. */
  piscine?: ApiPiscine;
  /** Fallback label found on the full profile page (your home page doesn't list piscine projects). */
  piscineLabel?: string;
  /** As-evaluator stats from our API server; null = unavailable (no server / request failed),
   * 'auth' = needs login with 42 first. */
  evals?: EvalStats | null | 'auth';
  /** Attendance from our server's logtime sessions: preferred over intra's (often glitchy) numbers. */
  serverWeeks?: Week[];
  /** Attendance from intra's raw logtime, when neither the server nor goals have it. */
  logWeeks?: Week[];
  pace?: PaceProfile;
  coal?: Awaited<ReturnType<typeof fetchCoalition>>;
  /** Custom banner from our server; null = none (coalition cover), undefined = not known yet. */
  banner?: CustomBanner | null;
  /** Custom profile photo from our server; null = none (intra's), undefined = not known yet. */
  avatar?: string | null;
  /** intra's own photo, kept from before we swap in a custom one (for the editor's "default"). */
  intraPhoto?: string;
  /** When the custom photo came up (performance.now()): the intra photo fades in and out once after it. */
  peekAt: number;
  /** Their status bubble above the photo (status.ts); null = none, undefined = not known (yet). */
  status?: ProfileStatus | null;
  /** The status just changed: its bubble pops in on the next paint only, not on every repaint. */
  statusPop?: boolean;
  /** Their titles from our server. (On your own profile the list is intra's, in `data`: those can be picked.) */
  titles?: ServerTitle[];
  /** They use Intra Reimagined (and didn't hide it): shows the badge next to the name. */
  irUser?: boolean;
  /** …and helped build it (contributors.json links their GitHub): the badge turns gold. */
  irContributor?: boolean;
}

/** The header's parts the server answers in one request (data.ts fetchProfile). */
const PROFILE_PARTS: readonly ProfilePart[] = ['banner', 'avatar', 'status', 'ir', 'titles', 'piscine'];

// Last known custom banner per login, so it shows from the first paint instead of swapping in
// after the request (the URL only; the image itself is cached by the browser).
const BANNER_CACHE = 'intra-reimagined:banner:';
const cachedBanner = (login: string) => {
  try {
    // intra's own scripts can write this page's storage too: only accept one of our image URLs.
    const raw = localStorage.getItem(BANNER_CACHE + login);
    if (!raw) return undefined;
    // Older versions stored the bare URL; now { url, position }.
    const j = raw.startsWith('{') ? (JSON.parse(raw) as { url?: unknown; position?: unknown }) : { url: raw };
    const url = checkBannerUrl(j.url);
    return url ? { url, position: checkBannerPosition(j.position) ?? DEFAULT_BANNER_POSITION } : undefined;
  } catch {
    return undefined;
  }
};
const cacheBanner = (login: string, banner: CustomBanner | null) => {
  try {
    if (banner) localStorage.setItem(BANNER_CACHE + login, JSON.stringify(banner));
    else localStorage.removeItem(BANNER_CACHE + login);
  } catch {
    /* ignore */
  }
};

export function mountHero() {
  const banner = document.querySelector('.profile-item .profile-banner');
  const data = readHero();
  if (!banner || !data || document.getElementById(HERO_ID)) return;

  const host = document.createElement('div');
  host.id = HERO_ID;
  const root = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = css;
  const hero = document.createElement('header');
  hero.className = 'hero';
  root.append(style, hero);
  banner.before(host);
  document.documentElement.classList.add(ON_CLASS);

  // Your coalition's color, for the Coalition accent (42cursus wins over the piscine; see theme.ts).
  if (data.own) rememberCoalitionColor(data.coalition?.color, data.cursus.value);

  const state: State = { data, intraPhoto: data.avatar, avatar: cachedAvatar(data.login), peekAt: performance.now() };
  const paint = () => {
    // Every paint makes new elements: a list that was open opens again.
    const open = hero.querySelector<HTMLElement>('[popover]:popover-open');
    const act = (open?.previousElementSibling as HTMLElement | null)?.dataset.act;
    const scrolled = open?.scrollTop ?? 0;
    render(hero, state);
    const button = act ? hero.querySelector<HTMLElement>(`[data-act="${act}"]`) : null;
    if (!button) return;
    togglePopover(button);
    (button.nextElementSibling as HTMLElement | null)?.scrollTo(0, scrolled);
  };
  paint();

  let req = 0;
  const refresh = async () => {
    const mine = ++req;
    state.goalsLoaded = false;
    const [goals, coal] = await Promise.all([
      fetchGoals(state.data.login, state.data.cursus.value),
      fetchCoalition(state.data.login, state.data.cursus.value),
    ]);
    if (mine !== req) return; // a newer cursus was picked meanwhile
    if (state.data.own) rememberCoalitionColor(coal?.color, state.data.cursus.value);
    // Re-read intra's banner too: by now intra has finished its own cursus switch.
    state.data = readHero() ?? state.data;
    Object.assign(state, { goals, coal, goalsLoaded: true });
    paint();
    if (!state.serverWeeks && !goals?.edtrax_weeks?.length && !state.logWeeks && !(await serverWeeks)) {
      state.logWeeks = (await fetchLogtimeWeeks(state.data.login)) ?? [];
      paint();
    }
  };
  // Attendance from our server (all time), when it has them.
  const serverWeeks = fetchLogtimeDays(data.login).then((logtime) => {
    if (!logtime) return false;
    state.serverWeeks = lastWeeks(logtime.today, (day) => logtime.days.get(day) ?? 0);
    paint();
    return true;
  }, () => false);
  refresh();
  // Each part shows from the cache right away, then from the server, painted as it comes and only if it
  // changed. One request asks for the parts the server can answer without waiting on 42 (fetchProfile);
  // whatever it leaves out (not known yet, an older server, offline) is asked of its own route.
  const showPiscine = async (piscine: ApiPiscine | null | undefined) => {
    if (piscine) state.piscine = piscine;
    else if (!data.piscine) state.piscineLabel = (await fetchPiscineFromProfile(data.login))?.label;
    if (state.piscine || state.piscineLabel) paint();
  };
  const showBanner = (banner: CustomBanner | null | undefined) => {
    if (banner === undefined) return; // unknown (offline / signed out): keep what we have
    cacheBanner(data.login, banner);
    if (JSON.stringify(banner) !== JSON.stringify(state.banner)) {
      state.banner = banner;
      paint();
    }
  };
  const showAvatar = (avatar: string | null | undefined) => {
    if (avatar === undefined) return; // unknown (offline / signed out): keep what we have
    cacheAvatar(data.login, avatar);
    if (avatar !== state.avatar) {
      state.avatar = avatar;
      state.peekAt = performance.now();
      paint();
    }
  };
  // Status: hide it when it expires while the page is open.
  let statusTimer: number | undefined;
  const setStatus = (s: ProfileStatus | null) => {
    state.status = s;
    state.statusPop = true;
    clearTimeout(statusTimer);
    if (s?.expiresAt != null) statusTimer = window.setTimeout(() => setStatus(null), Math.min(2 ** 31 - 1, Math.max(0, s.expiresAt - Date.now())));
    paint();
    state.statusPop = false;
  };
  const showStatus = (s: ProfileStatus | null | undefined) => {
    if (s !== undefined && JSON.stringify(s) !== JSON.stringify(state.status)) setStatus(s);
  };
  const showTitles = (titles: ServerTitle[] | undefined) => {
    if (!titles?.length || JSON.stringify(titles) === JSON.stringify(state.titles)) return;
    state.titles = titles;
    paint();
  };
  const showBadge = (ir: IrUser | undefined) => {
    // Your own badge shows unless you hid it in settings.
    const on = !!ir?.user && !ir.hidden;
    const gold = on && !!ir?.contributor;
    if (on !== !!state.irUser || gold !== !!state.irContributor) {
      state.irUser = on;
      state.irContributor = gold;
      paint();
    }
  };
  const showIr = (ir: IrUser | undefined) => {
    // Theme: yours follows you across devices; someone else's shows on their profile if they share it.
    if (data.own) syncOwnTheme(ir?.theme);
    else if (ir?.theme) showVisitedTheme(ir.theme, data.coalition?.color);
    showBadge(ir);
  };

  // Last time's status, titles, badge and piscine (the banner and photo have their own caches, above).
  // The theme waits for the server: it's applied to the whole page.
  const cached = cachedProfile(data.login);
  if (cached.status !== undefined) showStatus(cached.status);
  showTitles(cached.titles);
  if (cached.ir) showBadge(cached.ir);
  if (cached.piscine) state.piscine = cached.piscine;
  if (cached.piscine) paint();

  state.banner = cachedBanner(data.login);
  fetchProfile(data.login, PROFILE_PARTS).then((p) => {
    if (p) cacheProfile(data.login, p.raw);
    const got = p?.parts ?? {};
    const has = (f: ProfilePart) => Object.hasOwn(got, f);
    if (has('banner')) showBanner(got.banner);
    else fetchBanner(data.login).then(showBanner);
    if (has('avatar')) showAvatar(got.avatar);
    else fetchAvatar(data.login).then(showAvatar);
    if (has('status')) showStatus(got.status);
    else fetchStatus(data.login).then(showStatus);
    if (has('ir')) showIr(got.ir);
    else fetchIrUser(data.login).then(showIr);
    if (has('titles')) showTitles(got.titles);
    else fetchTitles(data.login).then(showTitles);
    if (has('piscine')) void showPiscine(got.piscine);
    else fetchPiscine(data.login).then(showPiscine);
  });
  fetchEvalStats(data.login).then((evals) => {
    state.evals = evals ?? null;
    paint();
  });
  loadPace(data.login, (pace) => {
    state.pace = pace;
    paint();
  });

  // Firefox restores intra's cursus select to the last choice only after we have read it (and intra
  // may switch it itself), so follow the select whenever it no longer matches what we show.
  const followSelect = () => {
    if (!state.data.cursus.el || state.data.cursus.el.value === state.data.cursus.value) return;
    state.data = readHero() ?? state.data;
    paint();
    refresh();
  };
  if (document.readyState === 'complete') followSelect();
  else window.addEventListener('load', followSelect, { once: true });
  state.data.cursus.el?.addEventListener('change', () => setTimeout(followSelect, 50));


  // Piscine chip → everyone from that piscine; "Connect" → login with 42 for our server.
  hero.addEventListener('click', (e) => {
    if ((e.target as Element).closest('[data-act="connect"]')) return void connect();
    const together = (e.target as Element).closest<HTMLElement>('[data-act="together"]');
    if (together) return void togglePopover(together);
    const stack = (e.target as Element).closest<HTMLElement>('[data-act="titles"]');
    if (stack) return void togglePopover(stack);
    const holders = (e.target as Element).closest<HTMLElement>('[data-act="holders"]');
    if (holders) {
      holders.closest<HTMLElement>('[popover]')?.hidePopover();
      const d = state.data;
      const titles = (state.titles ?? []).map((t) => ({ id: t.id, name: shortTitle(t.label, d.login), active: d.own ? d.title === t.label : t.active }));
      return void openTitleHolders(titles, { login: d.login });
    }
    const pick = (e.target as Element).closest<HTMLElement>('[data-title]');
    if (pick) {
      const d = state.data;
      const title = d.titles[Number(pick.dataset.title)];
      pick.closest<HTMLElement>('[popover]')?.hidePopover();
      if (!title || title.active) return;
      title.el.click(); // intra's own remote link selects the title server-side
      d.titles.forEach((t) => (t.active = t === title));
      d.title = title.label;
      paint();
      hero.querySelector<HTMLElement>('[data-act="titles"]')?.focus();
      return;
    }
    if ((e.target as Element).closest('[data-act="banner"]')) {
      // The header's shape with a custom banner (taller on wide screens), so the crop frame shows
      // exactly what will be visible, also while the coalition cover is still up.
      const custom = hero.classList.contains('custom-banner');
      hero.classList.add('custom-banner');
      const frame = hero.getBoundingClientRect();
      const avatar = hero.querySelector('.avatar')?.getBoundingClientRect();
      hero.classList.toggle('custom-banner', custom);
      return void openBannerEditor({
        current: state.banner ?? null,
        coalCover: state.coal?.cover ?? state.data.cover,
        editHref: state.data.links.edit,
        frame,
        avatar,
        onSaved: (banner) => {
          state.banner = banner;
          cacheBanner(state.data.login, banner);
          paint();
        },
      });
    }
    if ((e.target as Element).closest('[data-act="status"]') && state.data.own) {
      return void openStatusEditor({ current: state.status ?? null, onSaved: (st) => (setStatus(st), cacheProfile(state.data.login, { status: { status: st } })) });
    }
    if ((e.target as Element).closest('[data-act="photo"]') && state.data.own) {
      return void openAvatarEditor({
        current: state.avatar ?? null,
        intraPhoto: state.intraPhoto,
        onSaved: (url) => {
          state.avatar = url;
          state.peekAt = performance.now();
          cacheAvatar(state.data.login, url);
          paint();
        },
      });
    }
    const avatar = (e.target as Element).closest<HTMLImageElement>('img.avatar');
    if (avatar) return void openAvatar(avatar, state.avatar ? state.intraPhoto : undefined);
    if (!(e.target as Element).closest('[data-act="piscine"]') || !state.piscine) return;
    openPiscineList(state.piscine, { campus: state.data.campus, current: state.data.login });
  });

  // Cursus picker drives intra's own select, then we re-read what intra updated.
  hero.addEventListener('change', (e) => {
    const sel = e.target as HTMLSelectElement;
    if (!sel.matches('[data-cursus]') || !state.data.cursus.el) return;
    state.data.cursus.el.value = sel.value;
    state.data.cursus.el.dispatchEvent(new Event('change', { bubbles: true })); // followSelect picks it up
  });
}

/** The extension's logo (public/icon.svg), for the "uses Intra Reimagined" badge. */
export const IR_MARK = `<svg viewBox="0 0 128 128" aria-label="Intra Reimagined user"><rect width="128" height="128" rx="30" fill="#14171d"/><g transform="translate(64 64) scale(.88) rotate(-22) translate(-64 -64)" fill="none" stroke-linecap="round"><path d="M12 64A52 14 0 0 1 116 64" stroke="#fff" stroke-width="7"/><circle cx="64" cy="64" r="27" fill="#ff7a6b" stroke="none"/><path d="M98 74.6A52 14 0 0 1 30 74.6" stroke="#14171d" stroke-width="15" stroke-linecap="butt"/><path d="M116 64A52 14 0 0 1 12 64" stroke="#fff" stroke-width="7"/></g></svg>`;

/** The same mark in gold, for people who helped build it: a dark planet on gold (white on gold washes out). */
export const IR_MARK_GOLD = IR_MARK.replace('Intra Reimagined user', 'Intra Reimagined contributor')
  .replaceAll('#14171d', '#e4a72c')
  .replaceAll('#ff7a6b', '#3a2604')
  .replaceAll('#fff', '#3a2604');

/** The bubble above the photo: someone's status, or on your own profile (once we know you have
 * none) a faint "Set a status" one. Text is shown as is but always escaped; the server only
 * accepts plain one-line text. */
function statusHtml(s: ProfileStatus | null | undefined, own: boolean, pop?: boolean) {
  const cls = `status${pop ? ' pop' : ''}`;
  if (!s) {
    return own && s === null
      ? `<button class="${cls} empty" data-act="status" data-tip="Set a status">${icon('plus')}<span>Status</span></button>`
      : '';
  }
  const tip = [s.text ?? '', clearsIn(s.expiresAt) ?? '', own ? 'Click to edit' : ''].filter(Boolean).join('\n');
  const body = `${s.emoji ? `<span class="status-emoji">${esc(s.emoji)}</span>` : ''}${s.text ? `<span class="status-text">${esc(s.text)}</span>` : ''}`;
  return own
    ? `<button class="${cls}${s.text ? '' : ' only-emoji'}" data-act="status" data-tip="${esc(tip)}">${body}</button>`
    : `<div class="${cls}${s.text ? '' : ' only-emoji'}"${tip ? ` data-tip="${esc(tip)}"` : ''}>${body}</div>`;
}

function badgeHtml(b: Badge) {
  const vars = [
    b.background && `--badge-bg:url('${b.background}')`,
    b.fill && `--badge-fill:${b.fill}`,
    b.color && `--badge-color:${b.color}`,
    b.stroke && `--badge-stroke:${b.stroke}`,
  ].filter(Boolean);
  return `<span class="badge" style="${esc(vars.join(';'))}">${esc(b.text)}</span>`;
}

/** Profile picture, big and centered (like Instagram). Click it to zoom in more (and back);
 * click outside it or press Escape to close. Its own layer on <html>, above intra's sidebar.
 * `old`: the intra photo behind a custom one, small at the top left; clicking it swaps the two. */
function openAvatar(img: HTMLImageElement, old?: string) {
  if (document.querySelector('ir-avatar-zoom')) return;
  const host = document.createElement('ir-avatar-zoom');
  const root = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = ZOOM_CSS;
  const zoom = document.createElement('div');
  zoom.className = 'avatar-zoom';
  zoom.setAttribute('role', 'dialog');
  zoom.setAttribute('aria-label', img.alt);
  const photos = document.createElement('div');
  photos.className = 'photos';
  const big = document.createElement('img');
  big.className = 'big';
  big.src = img.currentSrc || img.src;
  big.alt = img.alt;
  big.addEventListener('click', (e) => {
    e.stopPropagation();
    zoom.classList.toggle('more');
  });
  photos.append(big);
  if (old) {
    const swap = document.createElement('button');
    swap.className = 'swap';
    const small = document.createElement('img');
    small.src = old;
    small.alt = '';
    swap.append(small);
    let showsOld = false;
    const label = () => swap.setAttribute('aria-label', showsOld ? 'Show the custom photo' : 'Show the intra photo');
    label();
    swap.addEventListener('click', (e) => {
      e.stopPropagation();
      [big.src, small.src] = [small.src, big.src];
      showsOld = !showsOld;
      label();
      photos.classList.remove('swapped');
      void photos.offsetWidth; // restart the animation
      photos.classList.add('swapped');
    });
    photos.append(swap);
  }
  zoom.append(photos);
  const close = () => {
    document.removeEventListener('keydown', onKey, true);
    zoom.classList.add('closing');
    setTimeout(() => host.remove(), 150);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };
  zoom.addEventListener('click', close);
  document.addEventListener('keydown', onKey, true);
  root.append(style, zoom);
  document.documentElement.append(host);
}

const ZOOM_CSS = `
:host { all: initial; }
.avatar-zoom {
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(0, 0, 0, 0.72);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  cursor: zoom-out;
  animation: zoom-fade 160ms ease-out;
}
.photos {
  position: relative;
  width: min(420px, 82vw, 82vh);
  aspect-ratio: 1;
  transition: width 220ms cubic-bezier(0.2, 0.9, 0.3, 1);
  animation: zoom-pop 200ms cubic-bezier(0.2, 0.9, 0.3, 1.2);
}
.avatar-zoom.more .photos {
  width: min(760px, 94vw, 94vh);
}
.photos img {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: 50%;
  object-fit: cover;
  background: #1c2030;
}
.big {
  box-shadow: 0 24px 80px rgba(0, 0, 0, 0.6);
  cursor: zoom-in;
}
.more .big {
  cursor: zoom-out;
}
.swap {
  position: absolute;
  top: 0;
  left: 0;
  width: 27%;
  aspect-ratio: 1;
  padding: 0;
  border: 4px solid var(--ir-accent, #00babc);
  border-radius: 50%;
  background: #1c2030;
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.55);
  cursor: pointer;
  transition: transform 150ms;
}
.swap:hover {
  transform: scale(1.07);
}
.swap:focus-visible {
  outline: 3px solid #fff;
  outline-offset: 2px;
}
.swapped img {
  animation: photo-swap 260ms ease-out;
}
.avatar-zoom.closing {
  opacity: 0;
  transition: opacity 150ms;
}
@keyframes zoom-fade {
  from { opacity: 0; }
}
@keyframes zoom-pop {
  from { transform: scale(0.4); opacity: 0; }
}
@keyframes photo-swap {
  from { transform: scale(0.85); opacity: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .avatar-zoom,
  .photos,
  .photos img,
  .swap {
    animation: none;
    transition: none;
  }
}
`;

/** Hide intra's banner (CSS keyed on html.ir-hero-on) and show it again. */
export function unmountHero() {
  attachBlackhole(null);
  document.getElementById(HERO_ID)?.remove();
  document.documentElement.classList.remove(ON_CLASS);
}

// ---------- rendering ----------

const ICON = {
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  graph: '<g fill="currentColor" stroke="none"><circle cx="17.7" cy="5.3" r="2.4"/><circle cx="15" cy="20.3" r="2.4"/><circle cx="3.3" cy="10.5" r="2.4"/><circle cx="12" cy="12" r="2.7"/></g><path d="M20.3 9.1A8.8 8.8 0 0 1 18.8 17.5M10.3 20.6A8.8 8.8 0 0 1 3.8 15.2M5.4 6.2A8.8 8.8 0 0 1 13.4 3.3"/>', // Libft in the middle, and projects on their circle
  resume: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3.5"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
  pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11Z"/><circle cx="12" cy="10" r="2.5"/>',
  seat: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-3.6 3-5.5 6.5-5.5s6 1.9 6.5 5.5"/><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.9c1.8.8 2.8 2.5 3 5.1"/>',
  wallet: '<path d="M3 7a2 2 0 0 1 2-2h13v4"/><rect x="3" y="7" width="18" height="13" rx="2"/><circle cx="16.5" cy="13.5" r="1.5"/>',
  eval: '<path d="m9 11 3 3 8-8"/><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  hole: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  snow: '<path d="M12 2v20M4.9 7l14.2 10M4.9 17 19.1 7"/><path d="m9 4 3 2 3-2M9 20l3-2 3 2M3.5 10.5l1.4-3.5 3.6.5M15.5 16.5l3.6.5 1.4-3.5M3.5 13.5l1.4 3.5 3.6-.5M15.5 7.5l3.6-.5 1.4 3.5"/>',
  wave: '<path d="M2 8c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2M2 14c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2M2 20c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2"/>',
};
const icon = (name: keyof typeof ICON) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON[name]}</svg>`;

/** dd.mm.yyyy → epoch ms */
const parseDmy = (s?: string) => {
  const m = s?.match(/(\d{2})\.(\d{2})\.(\d{4})/);
  return m ? new Date(`${m[3]}-${m[2]}-${m[1]}T00:00:00`).getTime() : undefined;
};

/** Calendar distance between two dates as big-number HTML: "3y 10m", "5m 12d", or "9 days". */
function spanHtml(fromMs: number, toMs: number) {
  const [a, b] = fromMs <= toMs ? [new Date(fromMs), new Date(toMs)] : [new Date(toMs), new Date(fromMs)];
  let months = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
  if (b.getDate() < a.getDate()) months--;
  const anchor = new Date(a);
  anchor.setMonth(a.getMonth() + months);
  const days = Math.floor((b.getTime() - anchor.getTime()) / DAY_MS);
  const y = Math.floor(months / 12);
  const m = months % 12;
  if (y) return `${y}<small>y</small> ${m}<small>m</small>`;
  if (m) return `${m}<small>m</small> ${days}<small>d</small>`;
  return `${days}<small> days</small>`;
}

/** "You and ybarut had 4 evaluations together", with the split on hover. */
function togetherHtml(login: string, t?: EvalStats['together']) {
  if (!t) return '';
  const n = t.youEvaluatedThem + t.theyEvaluatedYou;
  if (!n) return `<div class="together muted">You and ${esc(login)} haven't evaluated each other yet</div>`;
  const times = (k: number) => (k === 1 ? 'once' : k === 2 ? 'twice' : `${k} times`);
  const you = t.youEvaluatedThem ? `You evaluated them ${times(t.youEvaluatedThem)}` : 'You never evaluated them';
  const they = t.theyEvaluatedYou ? `they evaluated you ${times(t.theyEvaluatedYou)}` : 'they never evaluated you';
  const when = (at: number) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const me = myLogin();
  // The evaluated one is them when you were the evaluator, you otherwise.
  const href = (e: NonNullable<EvalStats['together']>['evals'][number]) => {
    const who = e.you ? login : me;
    return e.slug && who ? `https://projects.intra.42.fr/${encodeURIComponent(e.slug)}/${encodeURIComponent(who)}` : '';
  };
  const rows = t.evals.map((e) => {
    const url = href(e);
    const inner = `<span class="tg-proj">${esc(e.project)}</span><span class="tg-dir">${e.you ? 'you evaluated them' : 'they evaluated you'}</span><span class="tg-when">${when(e.at)}</span>`;
    return url ? `<a class="tg-row" href="${esc(url)}" target="_blank" rel="noopener">${inner}</a>` : `<div class="tg-row">${inner}</div>`;
  });
  const line = `You and <b>${esc(login)}</b> had <b>${n}</b> evaluation${n === 1 ? '' : 's'} together`;
  // No rows (the server couldn't name every project): just the line, nothing to unfold.
  if (!rows.length) return `<div class="together" data-tip="${esc(`${you} · ${they}`)}">${line}</div>`;
  // The list floats over the page (a popover, in the top layer) instead of stretching the card.
  return `<button type="button" class="together btn-plain" data-act="together" aria-expanded="false" data-tip="${esc(`${you} · ${they}`)}">${line} <span class="tg-caret">▾</span></button><div class="tg-pop" popover>${rows.join('')}</div>`;
}

/** The title under the name. With more of them, it's the top card of a stack that opens into the whole
 * list: on your own profile, picking one there shows it. */
function titlesHtml(d: HeroData, theirs: State['titles']) {
  const all = (d.own ? d.titles : (theirs ?? [])).map((t, i) => ({ ...t, i, short: shortTitle(t.label, d.login) }));
  const more = all.filter((t) => t.short && !t.active).length;
  if (!more) return `<span class="title-btn">${esc(d.title)}</span>`;
  // The one shown first; the plain login (yours only: to show no title) last.
  const rank = (t: (typeof all)[number]) => (t.active ? 0 : t.short ? 1 : 2);
  const rows = all.sort((a, b) => rank(a) - rank(b)).map((t) => {
    const text = `<span class="tt-name">${t.short ? esc(t.short) : 'No title'}</span>${t.active ? '<span class="tt-on">Shown</span>' : ''}`;
    return d.own
      ? `<button type="button" class="tt-row" data-title="${t.i}"${t.active ? ' aria-current="true"' : ''}>${text}</button>`
      : `<div class="tt-row"${t.active ? ' aria-current="true"' : ''}>${text}</div>`;
  });
  const label = d.own ? 'Change your title' : `${d.login}'s titles`;
  return `<button type="button" class="title-btn stack${more > 1 ? ' deep' : ''}" data-act="titles" aria-expanded="false" aria-label="${esc(`${d.title}. ${label}`)}"><span class="title-text">${esc(d.title)}</span><span class="title-more">+${more}</span></button><div class="tg-pop tt-pop" popover>${rows.join('')}${theirs ? `<button type="button" class="tt-who" data-act="holders">${icon('users')} Who has these titles?</button>` : ''}</div>`;
}

/** Opens (under its button) or closes the list right after `button`: evaluations together, titles. */
function togglePopover(button: HTMLElement) {
  const minWidth = button.dataset.act === 'titles' ? 260 : 340;
  const pop = button.nextElementSibling as HTMLElement | null;
  if (!pop?.classList.contains('tg-pop')) return;
  if (pop.matches(':popover-open')) return pop.hidePopover();
  const r = button.getBoundingClientRect();
  const width = Math.min(Math.max(r.width, minWidth), window.innerWidth - 16);
  pop.style.width = `${width}px`;
  // Placed on the page, not the screen: it scrolls along with its button.
  pop.style.left = `${Math.min(Math.max(8, r.left), window.innerWidth - width - 8) + window.scrollX}px`;
  pop.style.top = `${r.bottom + 6 + window.scrollY}px`;
  pop.style.maxHeight = `${Math.max(280, window.innerHeight - r.bottom - 20)}px`; // longer: scrolls inside
  // It sits above everything (the search overlay too), so a key pressed outside it (e.g. the search
  // shortcut) closes it; so does a new window width, which moves
  // its button (not a new height: a phone's address bar hides while scrolling).
  const openedAt = window.innerWidth;
  const close = (e: Event) => {
    if (e.type === 'resize' && window.innerWidth === openedAt) return;
    if (e.composedPath().includes(pop)) return; // keys inside the list itself
    pop.hidePopover();
  };
  const events = ['keydown', 'resize'] as const;
  if (!pop.dataset.wired) {
    pop.dataset.wired = '1';
    // Closed by a click elsewhere or Escape too: keep the caret in step.
    pop.addEventListener('toggle', (e) => {
      const open = (e as ToggleEvent).newState === 'open';
      button.setAttribute('aria-expanded', String(open));
      const caret = button.querySelector('.tg-caret');
      if (caret) caret.textContent = open ? '▴' : '▾';
    });
  }
  const done = (e: Event) => {
    if ((e as ToggleEvent).newState !== 'closed') return; // 'toggle' fires on opening too
    pop.removeEventListener('toggle', done);
    for (const t of events) window.removeEventListener(t, close, true);
  };
  pop.addEventListener('toggle', done);
  for (const t of events) window.addEventListener(t, close, true);
  pop.showPopover();
  pop.querySelector<HTMLElement>('button')?.focus({ focusVisible: false } as FocusOptions); // keys go to the list
}

// The intra photo shows over a custom one for a moment, this long after it came up. A negative delay
// picks the fade up where it was: every paint makes new elements.
const PEEK_AFTER_MS = 300;

function render(hero: HTMLElement, { data: d, goals, goalsLoaded, serverWeeks, logWeeks, pace, coal, piscine, piscineLabel, evals, banner, avatar, intraPhoto, peekAt, status, statusPop, titles, irUser, irContributor }: State) {
  // Coalition look for the selected cursus. Until that cursus's data has loaded, keep showing the
  // previous one as a whole (intra's banner may be half-switched), never a mix of the two.
  const c = goalsLoaded
    ? coal
    : (coal ?? (d.coalition ? { name: d.coalition.name, color: d.coalition.color, score: d.coalition.score, rank: d.coalition.rank } : undefined));
  const cover = banner?.url || (coal?.cover ?? (goalsLoaded || !coal ? d.cover : undefined));
  hero.style.setProperty('--coal', c?.color ?? '#00babc');
  hero.classList.toggle('custom-banner', !!banner);
  const pos = banner?.position ?? DEFAULT_BANNER_POSITION;
  hero.style.setProperty('--cover-pos', `${pos.x}% ${pos.y}%`);
  hero.style.setProperty('--cover-zoom', String(pos.zoom));
  if (cover || goalsLoaded) hero.style.setProperty('--cover', cover ? `url("${cover}")` : 'none');

  // ── deadline: next milestone (or blackhole while on probation) ──
  const deadlineAt = parseDmy(goals?.next_milestone);
  const daysLeft = goals?.next_milestone_days ?? (deadlineAt ? Math.ceil((deadlineAt - Date.now()) / DAY_MS) : undefined);
  // Old blackhole system: days left until the blackhole, negative once the student was absorbed.
  const bhDays = goals?.singularity;
  const absorbed = bhDays !== undefined && bhDays < 0;
  const blackhole = !!goals?.probationary_period || bhDays !== undefined;
  const frozen = goals?.agu !== undefined && goals.agu !== null;
  // Pace system: a milestone deadline in the past means it was missed (blackholed while on probation).
  const missed = !frozen && daysLeft !== undefined && daysLeft < 0;
  const blackholed = absorbed || (missed && blackhole); // no common core ahead: no ETA/timeline
  const ccDone = !!goals?.cc_validated; // common core already validated: nothing left to time
  // Once it is, 42 counts down to alumnization (alumni-management, via the pace bridge).
  const alumniAt = ccDone && pace?.alumni?.deadline ? new Date(`${pace.alumni.deadline}T00:00:00`).getTime() : undefined;
  const alumniDays = alumniAt !== undefined ? Math.ceil((alumniAt - Date.now()) / DAY_MS) : undefined;
  // Red only where a deadline can blackhole you (probation / old blackhole); a regular pace
  // milestone, even a close or missed one, isn't one.
  const danger = !frozen && blackhole;
  // The pace API only gives your own pace; anyone on probation is on pace 24, whoever's profile it is.
  const paceNum = pace?.pace ?? (goals?.probationary_period && !frozen ? 24 : undefined);
  // The blackhole itself (blackhole.ts), closer the fewer days are left; swallowing the card once blackholed.
  const bhLeft = daysLeft ?? bhDays;
  const bh = danger && (blackholed || bhLeft !== undefined) ? { days: blackholed ? 0 : bhLeft!, gone: blackholed } : undefined;
  const current = pace ? paceSegments(pace).find((s) => s.level === pace.milestone) : undefined;
  const used = current ? Math.min(1, Math.max(0, (Date.now() - current.from) / (current.to - current.from))) : undefined;
  const C = 2 * Math.PI * 18;

  // ── attendance: W-4 … last week ──
  // Ours (from the server's sessions) first; intra's attendance, then its raw logtime, otherwise.
  const weeks = [...(serverWeeks ?? (goals?.edtrax_weeks?.length ? goals.edtrax_weeks : (logWeeks ?? [])))].reverse();
  const weeksPending = !weeks.length && !(goalsLoaded && logWeeks);
  const maxW = Math.max(40, ...weeks.map((w) => w.hours));
  const wkLabel = (n: string) => (/last/i.test(n) ? 'Last' : n);

  const coalName = c?.name;
  const score = c?.score;
  const rank = c?.rank;
  const coalHref = d.coalition && d.coalition.name === coalName ? d.coalition.href : undefined;
  const ev = evals && evals !== 'auth' ? evals : undefined;
  // Grade (Cadet, Pisciner, ...) belongs to the cursus, so it sits in the cursus chip.
  const grade = d.grade ? `<span class="grade-sep">·</span>${esc(d.grade)}` : '';
  const passed = ev ? ev.total - ev.failed : 0;
  const failRate = ev?.total ? Math.round((ev.failed / ev.total) * 100) : 0;
  const etaDays = goals?.cc_eta ? Math.ceil(((parseDmy(goals.cc_eta) ?? 0) - Date.now()) / DAY_MS) : undefined;

  setHTML(hero, `
    <div class="bg"><div class="cover"></div></div>
    <div class="scrim"></div>
    <div class="inner">
      <section class="identity${status || (d.own && NEEDS_LOGIN) ? ' has-status' : ''}">
        <div class="avatar-wrap">
          ${d.level ? `<svg class="lvl-ring" viewBox="0 0 100 100"><circle class="bg" cx="50" cy="50" r="47"/><circle class="fg" cx="50" cy="50" r="47" pathLength="100" stroke-dasharray="${d.level.pct} 100"/></svg>` : ''}
          ${avatar || intraPhoto || d.avatar ? `<img class="avatar" src="${esc(avatar || intraPhoto || d.avatar!)}" alt="${esc(d.login)}">` : `<div class="avatar"></div>`}
          ${avatar && intraPhoto ? `<img class="avatar-old" src="${esc(intraPhoto)}" alt="" style="animation-delay:${Math.round(PEEK_AFTER_MS + peekAt - performance.now())}ms">` : ''}
          ${d.own && NEEDS_LOGIN ? `<button class="photo-btn" data-act="photo" data-tip="Change photo" aria-label="Change photo">${icon('camera')}</button>` : ''}
          ${statusHtml(status, d.own, statusPop)}
          <span class="presence ${d.location.available ? 'on' : ''}" data-tip="${d.location.available ? `At ${esc(d.location.text)}` : 'Not on campus right now'}"></span>
          ${d.level ? `<a class="lvl-chip" href="${esc(d.level.href ?? '#')}" data-tip="${d.level.pct}% to level ${d.level.level + 1}">Level <b>${d.level.level}</b> · ${d.level.pct}%</a>` : ''}
        </div>

        <div class="who">
          ${coalName ? `<${coalHref ? `a href="${esc(coalHref)}"` : 'div'} class="coal-line">
            <span class="coal-flag">${coal?.icon ? `<img src="${esc(coal.icon)}" alt="">` : ''}</span>
            <span class="coal-name">${esc(coalName)}</span>
            ${score != null ? `<span class="dot"></span><span class="stat" data-tip="Coalition score">${icon('trophy')} ${score.toLocaleString()}</span>` : ''}
            ${rank != null ? `<span class="dot"></span><span class="stat" data-tip="Rank in coalition">#${rank}</span>` : ''}
          </${coalHref ? 'a' : 'div'}>` : ''}
          <div class="name-row">
            <h1 class="name">${esc(d.name)}</h1>
            ${d.badges.map(badgeHtml).join('')}
            ${irUser
              ? irContributor
                ? `<span class="ir-user-badge gold" data-tip="Helped build Intra Reimagined">${IR_MARK_GOLD}</span>`
                : `<span class="ir-user-badge" data-tip="Uses Intra Reimagined">${IR_MARK}</span>`
              : ''}
          </div>
          <div class="title-wrap">
            ${titlesHtml(d, titles)}
            <button type="button" class="copy-login" data-act="copy" data-tip="Copy login" aria-label="Copy login">${icon('copy')}<span class="copied" role="status"></span></button>
          </div>
          <div class="chips">
            ${piscine?.campusId != null
              ? `<button class="chip btn" data-act="piscine" data-tip="Piscine">${icon('wave')} ${esc(piscine.label)}</button>`
              : piscine || piscineLabel || d.piscine
                ? `<span class="chip" data-tip="Piscine">${icon('wave')} ${esc(piscine?.label ?? piscineLabel ?? d.piscine!.label)}</span>`
                : ''}
            ${d.cursus.options.length > 1
              ? `<label class="chip btn pick-cursus" data-tip="Cursus and grade">${esc(d.cursus.options.find((o) => o.value === d.cursus.value)?.label ?? d.cursus.value)}${grade} ▾<select data-cursus aria-label="Cursus">${d.cursus.options.map((o) => `<option value="${esc(o.value)}" ${o.value === d.cursus.value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select></label>`
              : `<span class="chip" data-tip="Cursus and grade">${esc(d.cursus.value)}${grade}</span>`}
            ${d.location.available
              ? `<button class="chip btn" data-act="seat" data-tip="Show on the clusters map">${icon('seat')} ${esc(d.location.text)}</button>`
              : ''}
            ${d.campus ? `<span class="chip">${icon('pin')} ${esc(d.campus)}</span>` : ''}
            ${d.email ? `<a class="chip btn" href="mailto:${esc(d.email)}">${icon('mail')} ${esc(d.email)}</a>` : ''}
            ${d.phone ? `<a class="chip btn" href="tel:${esc(d.phone.replace(/\s+/g, ''))}">${icon('phone')} ${esc(d.phone)}</a>` : ''}
          </div>
        </div>

        <div class="actions">
          ${d.links.graph ? `<a class="icon-btn" href="${esc(d.links.graph)}" data-tip="Holy graph">${icon('graph')}</a>` : ''}
          ${d.links.resume ? `<a class="icon-btn" href="${esc(d.links.resume)}" data-tip="Resume">${icon('resume')}</a>` : ''}
          ${d.own && NEEDS_LOGIN
            ? `<button class="icon-btn" data-act="banner" data-tip="Change banner">${icon('edit')}</button>`
            : d.links.edit ? `<a class="icon-btn" href="${esc(d.links.edit)}" data-tip="Edit profile">${icon('edit')}</a>` : ''}
          ${!d.own && NEEDS_LOGIN ? `<button class="icon-btn friend-btn" data-act="friend" data-tip="Friends">${icon('edit')}</button>` : ''}
          ${!d.own && d.email ? `<a class="icon-btn" href="mailto:${esc(d.email)}" data-tip="Send email">${icon('mail')}</a>` : ''}
        </div>
      </section>

      <section class="stats">
        <div class="card">
          <h3>${icon('wallet')} Points</h3>
          <div class="pair">
            <div><div class="big">${esc(d.wallet ?? '—')} <small>₳</small></div><div class="sub">Wallet</div></div>
            <div><div class="big">${esc(d.evalPoints ?? '—')}</div><div class="sub">Eval points</div></div>
          </div>
          ${d.own && d.giveEl ? '<button class="mini-btn corner" data-act="give" data-tip="Give eval points to the pool">Give</button>' : ''}
        </div>
        <div class="card">
          <h3>${icon('clock')} Attendance</h3>
          ${weeks.length ? `<div class="pair">
            <div><div class="big">${weeks.at(-1)!.hours}<small>h</small></div><div class="sub">last week</div></div>
            <div class="att">
              <div class="bars">${weeks.map((w) => `<div data-tip="${esc(wkLabel(w.name))}: ${w.text.startsWith(`${w.hours}h`) ? esc(w.text) : `${w.hours}h · ${esc(w.text)}`}"><span style="height:${(w.hours / maxW) * 100}%"></span></div>`).join('')}</div>
              <div class="bars-x">${weeks.map((w) => `<span>${esc(wkLabel(w.name))}</span>`).join('')}</div>
            </div>
          </div>` : weeksPending ? '<div class="skeleton"></div>' : '<div class="big muted">—</div><div class="sub">No logtime available</div>'}
        </div>
        <div class="card">
          <h3>${icon('eval')} As evaluator</h3>
          <a class="mini-btn corner" href="https://projects.intra.42.fr/users/${esc(encodeURIComponent(d.login))}/feedbacks" data-tip="Feedbacks logs">Feedbacks</a>
          ${evals === 'auth' ? '<button class="chip btn" data-act="connect">Connect with 42</button><div class="sub">to see evaluator stats and your piscine</div>' : evals ? `<div class="pair">
            <div><div class="big">${evals.total}</div><div class="sub">evaluations</div></div>
            ${evals.total ? `<div class="ev">
              <div class="evbar" data-tip="${passed} passed · ${evals.failed} failed (${failRate}% fail rate)">
                <span class="pass" style="flex:${passed}"></span><span class="fail" style="flex:${evals.failed}"></span>
              </div>
              <div class="evlegend">
                <span><i class="pass"></i>${passed} passed</span>
                <span><i class="fail"></i>${evals.failed} failed</span>
                <span class="star" data-tip="Outstanding flags given">★ ${evals.outstanding} outstanding</span>
              </div>
            </div>` : ''}
          </div>
          ${togetherHtml(d.login, evals.together)}` : evals === null ? '<div class="big muted">—</div><div class="sub">Not available right now</div>' : '<div class="skeleton"></div>'}
        </div>
        <div class="card deadline ${danger ? 'danger' : ''}${frozen ? ' frozen' : ''}${bh ? ' bh' : ''}">
          ${bh ? `<canvas class="bh-canvas" aria-hidden="true" data-days="${bh.days}" data-gone="${bh.gone ? 1 : 0}"></canvas>` : ''}
          <h3>${icon(frozen ? 'snow' : blackhole ? 'hole' : 'flag')} ${frozen ? 'Freeze' : absorbed || (missed && blackhole) ? 'Blackholed' : missed ? 'Deadline passed' : blackhole ? 'Blackhole' : ccDone && daysLeft === undefined ? (alumniAt !== undefined ? 'Alumnization' : 'Common core') : 'Next deadline'}</h3>
          ${missed ? `
            <div class="big" data-tip="${-daysLeft!} days">${spanHtml(Date.now() + daysLeft! * DAY_MS, Date.now())}<small> ago</small></div>
            <div class="sub">Missed ${pace ? `Milestone ${pace.milestone}` : 'deadline'}${blackhole ? '<br>' : ' · '}${esc(goals?.next_milestone ?? '')}</div>
          ` : frozen ? `
            <div class="big">${goals!.agu}<small> day${goals!.agu === 1 ? '' : 's'} left</small></div>
            <div class="sub">Ends ${esc(goals!.agu_date ?? '')}${goals?.next_milestone ? ` · next milestone ${esc(goals.next_milestone)}` : ''}</div>
          ` : bhDays !== undefined && daysLeft === undefined ? `
            <div class="big" data-tip="${Math.abs(bhDays)} days">${spanHtml(Date.now(), Date.now() + bhDays * DAY_MS)}${absorbed ? '<small> ago</small>' : ''}</div>
            <div class="sub">${absorbed ? 'Absorbed on' : 'Blackhole on'} ${esc(goals?.bh_date ?? '')}</div>
          ` : daysLeft !== undefined ? `
            <div class="big"${bh && used !== undefined ? ` data-tip="${Math.round(used * 100)}% of this milestone's time used"` : ''}>${daysLeft}<small> days</small></div>
            ${paceNum
              ? `<div class="sub-row${d.own ? '' : ' stacked'}"><div class="sub"${pace ? ` data-tip="Milestone ${pace.milestone} deadline"` : ''}>${esc(goals?.next_milestone ?? '')}</div>${pacesHtml(paceNum, d.own)}</div>`
              : `<div class="sub">${pace ? `Milestone ${pace.milestone} · ` : ''}${esc(goals?.next_milestone ?? '')}</div>`}
            ${used !== undefined && !bh ? `<svg class="ring" viewBox="0 0 46 46" data-tip="${Math.round(used * 100)}% of this milestone's time used"><circle class="bg" cx="23" cy="23" r="18"/><circle class="fg" cx="23" cy="23" r="18" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - used)}"/></svg>` : ''}
          ` : ccDone && alumniDays !== undefined && alumniDays > 0 ? `
            <div class="big" data-tip="${alumniDays} days">${spanHtml(Date.now(), alumniAt!)}<small> left</small></div>
            <div class="sub" data-tip="Common core validated${pace?.alumni?.counter_begin_at ? ` on ${fmtIsoDate(pace.alumni.counter_begin_at)}` : ''}">Alumni on ${fmtIsoDate(pace!.alumni!.deadline)}</div>
          ` : ccDone && alumniDays !== undefined ? `
            <div class="big">Alumni</div>
            <div class="sub">Since ${fmtIsoDate(pace!.alumni!.deadline)}</div>
          ` : ccDone ? `
            <div class="big">Done</div>
            <div class="sub">Common core validated</div>
          ` : goalsLoaded ? `
            <div class="big muted">—</div>
            <div class="sub">No deadline in ${esc(d.cursus.options.find((o) => o.value === d.cursus.value)?.label ?? d.cursus.value)}</div>
          ` : '<div class="skeleton"></div>'}
        </div>
      </section>

      ${!blackholed && !ccDone && (goals?.cc_eta || pace?.eta_end_of_cursus) ? `<section class="timeline">
        <div class="tl-eta">
          <span class="label">Common Core ETA</span>
          <span class="date">${esc(pace?.eta_end_of_cursus ? fmtIsoDate(pace.eta_end_of_cursus) : (goals?.cc_eta ?? ''))}</span>
          <span class="sub">${etaDays !== undefined ? `${etaDays} days` : ''}${pace?.end_of_cursus_max_deadline ? ` · max <b class="max" data-tip="Pace 24 max deadline · ${Math.ceil((new Date(pace.end_of_cursus_max_deadline).getTime() - Date.now()) / DAY_MS)} days">${fmtIsoDate(pace.end_of_cursus_max_deadline)}</b>` : ''}</span>
        </div>
        <div class="tl-scroll"><div class="tl-track">${pace ? paceTrackHtml(pace, { yearMarks: true }) : '<div class="skeleton tall"></div>'}</div></div>
      </section>` : ''}
    </div>`);

  bind(hero, d);
  attachBlackhole(hero.querySelector<HTMLCanvasElement>('.bh-canvas'));
}

function bind(hero: HTMLElement, d: HeroData) {
  for (const el of hero.querySelectorAll<HTMLElement>('[data-tip]')) addTooltip(el, el.dataset.tip!.split('\n'), { placement: 'bottom', style: 'v3' });
  bindPaceTooltips(hero);

  const copy = hero.querySelector<HTMLElement>('[data-act="copy"]');
  copy?.addEventListener('click', async () => {
    const ok = await navigator.clipboard.writeText(d.login).then(() => true, () => false);
    copy.classList.toggle('done', ok);
    setHTML(copy, `${icon(ok ? 'check' : 'copy')}<span class="copied" role="status">${ok ? 'Copied' : 'Couldn’t copy'}</span>`);
    setTimeout(() => {
      copy.classList.remove('done');
      setHTML(copy, `${icon('copy')}<span class="copied" role="status"></span>`);
    }, 1500);
  });
  hero.querySelector('[data-act="seat"]')?.addEventListener('click', () => openClusters(d.location.text));
  hero.querySelector('[data-act="give"]')?.addEventListener('click', () => d.giveEl?.click());
  const friendBtn = hero.querySelector<HTMLButtonElement>('[data-act="friend"]');
  if (friendBtn) bindFriendButton(friendBtn, d.login);
}
