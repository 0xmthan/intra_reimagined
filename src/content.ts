// Intra Reimagined: small, incremental tweaks on top of the original intra UI.
// Each tweak gets its own function so it can be reviewed and toggled on its own.
import baseCss from './styles';
import darkCss from './theme/dark.css?inline';

const css = baseCss + darkCss;
import { addSettingsButton } from './pages/settings';
import { isProfilePage } from './pace/timeline';
import { runPaceBridge } from './pace/bridge';
import { V2_ORIGIN, V3_ORIGIN } from './pace/types';
import { initTheme } from './theme/theme';
import { pinLogo } from './nav/logo';
import { mountHero } from './profile/header/hero';
import { applyOwnAvatar } from './profile/header/avatar';
import { addHomePatronages } from './profile/cards/patronages';
import { addFinishedProjects } from './profile/cards/projects';
import { mergeSkillsAndExpertises } from './profile/cards/skills';
import { tidyEvaluations } from './profile/cards/evaluations';
import { layoutHome } from './profile/home-grid';
import { reworkLogtime } from './profile/cards/logtime';
import { reworkAgenda } from './profile/cards/agenda';
import { eventOfPath, initEventHash } from './profile/cards/logtime-events';
import { initFamiliesHash } from './profile/windows/families';
import { renderFamilyTree } from './profile/cards/family';
import { layoutUserPage } from './profile/user-page';
import { mustUpdate } from './core/update';
import { showWhatsNew } from './news/whats-new';
import { initSearchShortcut, setSidebarTools } from './nav/topbar';
import { tidySidebar } from './nav/sidebar-links';
import { isOwnProfilePath, myLogin, rememberLogin, rememberedLogin } from './core/me';
import { addClustersButton } from './clusters/clusters';
import { addShopWindow, confirmPurchase, reworkShopPage } from './pages/shop';
import { initCoalitions } from './coalitions/coalitions';
import { addMilestonesButton } from './milestones/milestones';
import { interceptSlotLinks, reworkSlotsPage } from './pages/slots';
import { initUserTooltips } from './ui/user-tooltip';
import { reworkAchievements } from './profile/cards/achievements';
import { reworkAchievementsPage } from './profile/achievements-page';
import { reworkCorrectionHistory } from './profile/correction-history';
import { initClusterZoom } from './clusters/clusters-zoom';
import { addProjectComments } from './projects/project-comments';
import { foldProjectCharts } from './projects/project-charts';
import { reworkGraphPage } from './projects/holy-graph';
import { explainProjectRules } from './projects/project-rules';
import { addProjectOutstanding } from './projects/project-outstanding';
import { addScaleTeam } from './projects/scale-team';
import { initSideMenu } from './nav/side-menu';
import { initNews, popupImportantNews } from './news/news';
import { addAdminButton } from './news/admin';
import { initFriends } from './pages/friends';
import { fillChatWindow, initChat, isChatWindow, restartChat } from './chat';
import { onChatSwitch } from './chat/prefs';
import { acceptFirst, askTerms } from './core/terms';
import { NEEDS_LOGIN, consumeAuthRedirect, getToken, loginHint, onSignIn, setLoginHint } from './core/auth';
import { turnOnPill } from './core/gate';
import { finishLeavingV3 } from './core/leave-v3';
import { setUpClassic, setUpLogin } from './core/setup';
import { checkOff, setOff } from './core/switches';

const STYLE_ID = 'intra-reimagined-styles';

// Runs at document_start, before <head> exists, so attach to the root element.
function injectStyles() {
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = css;
  (document.head ?? document.documentElement).appendChild(style);
}

const domReady = () =>
  new Promise<void>((resolve) => {
    if (document.readyState !== 'loading') resolve();
    else document.addEventListener('DOMContentLoaded', () => resolve(), { once: true });
  });

async function main() {
  // Inside the hidden profile-v3 frame we only act as the pace-data bridge.
  if (location.origin === V3_ORIGIN) {
    if (window !== window.top) runPaceBridge();
    else {
      consumeAuthRedirect(); // logged in with V3 still on: intra sends the way back here
      if (!(await checkOff()) && !(await mustUpdate()) && (await acceptFirst())) void setUpClassic();
    }
    return;
  }
  // Turned off in settings: intra as it is, with a corner button to turn us back on.
  const off = checkOff();
  if (off && (await off)) {
    // Not on 42's own sign-in pages, like the login button (loggedIn).
    if (window === window.top && !onSignIn()) turnOnPill(() => void setOff(false));
    return;
  }
  if (window !== window.top || document.getElementById(STYLE_ID)) return;
  consumeAuthRedirect();
  if (location.pathname === '/v3_early_access' && (await finishLeavingV3(domReady()))) return;
  if (NEEDS_LOGIN && loginHint()) {
    // Logged in last time on this site: style the page right away, confirm in the background.
    getToken().then((t) => {
      if (t) return;
      setLoginHint(false);
      location.reload(); // signed out since: start over without the redesign (the popup asks again)
    });
  } else if (!(await loggedIn())) return; // skipped the login: leave intra exactly as it is
  if (document.getElementById(STYLE_ID)) return;
  // Stay dark while we leave: intra's page is white until our styles would load.
  const leave = (to: string) => {
    const cover = document.createElement('style');
    cover.textContent = 'html { background: #0b0d11 !important; } body { visibility: hidden !important; }';
    (document.head ?? document.documentElement).appendChild(cover);
    location.replace(to);
  };
  // Your own /users/<you> page: your home page (/) is the full version of it.
  if (location.origin === V2_ORIGIN && isOwnProfilePath(rememberedLogin())) return leave('/');
  // An event's page (/events/<id>, intra's link to it): the home page with the event open on top,
  // where the address goes back to /events/<id> (logtime-events.ts).
  const event = location.origin === V2_ORIGIN ? eventOfPath(location.pathname) : undefined;
  if (event) return leave(`/#event/${event}`);

  injectStyles();
  initTheme();
  // The chat's own window: nothing but the chat.
  if (NEEDS_LOGIN && location.origin === V2_ORIGIN && isChatWindow()) {
    await domReady();
    return fillChatWindow();
  }
  initSearchShortcut();
  // Our header and sidebar tools need the parsed page; hide what they replace until then. The page
  // itself stays hidden too until our layout is in place, so intra's version never flashes (and
  // shows anyway after a few seconds, whatever happens).
  if (location.origin === V2_ORIGIN && isProfilePage()) document.documentElement.classList.add(HERO_PENDING);
  document.documentElement.classList.add(TOOLS_PENDING, PAGE_PENDING);
  let failsafe: ReturnType<typeof setTimeout> | undefined;
  void domReady().then(() => (failsafe = setTimeout(reveal, 3000)));
  let leaving = false;
  try {
    leaving = (await build()) === 'leaving';
  } finally {
    clearTimeout(failsafe);
    if (!leaving) requestAnimationFrame(reveal); // after the layout above has been applied
  }
  if (await mustUpdate()) return;
  // One popup at a time: our terms if they changed, what's new, then important announcements.
  if (leaving || !(await askTerms())) return;
  void showWhatsNew().then(() => (NEEDS_LOGIN && location.origin === V2_ORIGIN ? popupImportantNews() : undefined));
}

/** Shows the page, hidden until our layout is in place. */
function reveal() {
  if (!document.documentElement.classList.contains(PAGE_PENDING)) return;
  document.documentElement.classList.remove(PAGE_PENDING);
  document.documentElement.classList.add(PAGE_SHOWN);
}

/** Everything we do to the page once it has parsed; 'leaving' when it redirects instead. */
async function build(): Promise<'leaving' | void> {
  await domReady();
  reworkGraphPage(); // /projects/graph: our Holy Graph; first, before intra's script draws its own
  // First visit (login not remembered yet): now the page shows who you are.
  if (location.origin === V2_ORIGIN && isOwnProfilePath(rememberLogin())) {
    location.replace('/');
    return 'leaving';
  }
  sendOwnProfileLinksHome();
  pinLogo();
  tidySidebar();
  addClustersButton();
  addShopWindow(); // the sidebar's Shop opens it in a window (#shop)
  reworkShopPage(); // intra's shop page, in the same look as the window
  confirmPurchase(); // the shop, opened from our Shop window's Buy
  interceptSlotLinks();
  initUserTooltips();
  addSettingsButton();
  setSidebarTools(true);
  document.documentElement.classList.remove(TOOLS_PENDING);
  initSideMenu(); // intra's second sidebar column (projects pages) → a panel from the tools
  if (NEEDS_LOGIN) {
    initFriends();
    void initChat().catch(() => {}); // Optional on older or offline servers.
    onChatSwitch(restartChat);
    addMilestonesButton(); // the rings need our server
    initCoalitions(); // /blocs/…: our coalition page
    void addAdminButton(); // admins only
  }
  if (location.origin === V2_ORIGIN && isProfilePage()) {
    mountHero();
    layoutUserPage(); // others' /users/<login>: the home page's card layout
    void reworkAchievements(location.pathname.match(/^\/users\/([a-z0-9-]+)\/?$/i)?.[1]);
    const pane = document.querySelector('#patronages');
    if (pane) renderFamilyTree(pane); // no-op if the layout already made it a card
  }
  document.documentElement.classList.remove(HERO_PENDING); // mounted, or not happening: show intra's banner again
  if (NEEDS_LOGIN) applyOwnAvatar(); // after the hero has read intra's own photo
  if (location.origin === V2_ORIGIN) {
    initNews();
    initEventHash(); // /events/<id>: intra's event modal, our way (Agenda, Logtime, notifications)
    initFamiliesHash(); // #families/<login>: every patronage family
  }
  reworkSlotsPage();
  reworkAchievementsPage();
  reworkCorrectionHistory(); // /users/<login>/correction_point_historics: role and project filters
  initClusterZoom();
  explainProjectRules(); // a project page's conditions, in plain words
  foldProjectCharts(); // a project page's stats charts, folded away
  void addProjectOutstanding(); // ★ for outstanding flags on a student's project page
  addProjectComments(); // student comments on projects.intra.42.fr/projects/<slug>
  addScaleTeam(); // the evaluation form: team links, repo box, "OK all"
  if (location.origin === V2_ORIGIN && location.pathname === '/') {
    addHomePatronages();
    addFinishedProjects();
    mergeSkillsAndExpertises();
    tidyEvaluations();
    layoutHome(); // after the cards above are merged and renamed
    reworkLogtime();
    reworkAgenda();
    void reworkAchievements(myLogin());
  }
}

/** Links to your own /users/<you> page go straight to your home page (no redirect on the way). */
function sendOwnProfileLinksHome() {
  const retarget = (e: Event) => {
    const a = e.composedPath().find((n): n is HTMLAnchorElement => n instanceof HTMLAnchorElement && !!n.href);
    if (!a) return;
    const url = new URL(a.href);
    if (url.origin === V2_ORIGIN && isOwnProfilePath(rememberedLogin(), url.pathname)) a.href = `${V2_ORIGIN}/`;
  };
  // Before the browser follows (or copies, middle-clicks, opens) the link.
  for (const type of ['mousedown', 'click', 'auxclick', 'keydown'] as const) document.addEventListener(type, retarget, true);
}

/** Logged in with 42 and our terms accepted; without a login, a popup helps with that (setup.ts) and intra stays as it is. */
async function loggedIn(): Promise<boolean> {
  if (!NEEDS_LOGIN) return true;
  if (await getToken()) {
    if (!(await acceptFirst())) return false;
    return setLoginHint(true), true;
  }
  if (onSignIn() || (await mustUpdate())) return false;
  void setUpLogin();
  return false;
}

const HERO_PENDING = 'ir-hero-pending';
const TOOLS_PENDING = 'ir-topbar-pending';
const PAGE_PENDING = 'ir-page-pending';
const PAGE_SHOWN = 'ir-page-shown';

main();
