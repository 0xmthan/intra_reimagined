// Our styles for intra's pages, one file per feature, next to its code. They're joined in this order,
// which matters: where two rules are equally specific, the later one wins (a few files hold bits of
// other features for that reason). theme/dark.css comes after them all (content.ts).

import themeTokens from './theme/tokens.css?inline'; // the theme tokens (colours, accents, light and dark)
import navLogo from './nav/logo.css?inline'; // the 42 logo pinned to the sidebar
import uiTooltip from './ui/tooltip.css?inline'; // profile-v3's tooltip look
import pagesSettings from './pages/settings.css?inline'; // our settings section
import paceTimeline from './pace/timeline.css?inline'; // the pace milestone timeline
import corePage from './core/page.css?inline'; // what's hidden until our layout is in place
import navTopbar from './nav/topbar.css?inline'; // the sidebar tools, in place of the top bar
import navSidebarLinks from './nav/sidebar-links.css?inline'; // Meta's menu links; no scrolling under the search
import clustersEmbed from './clusters/embed.css?inline'; // the Clusters button
import profileCardsCards from './profile/cards/cards.css?inline'; // the Projects, Skills and Patronages cards
import profileCardsEvaluations from './profile/cards/evaluations.css?inline'; // the Evaluations card
import profileHomeGrid from './profile/home-grid.css?inline'; // the card grid of the home page and profiles
import profileCardsAgenda from './profile/cards/agenda.css?inline'; // the Agenda card
import newsEventPopup from './news/event-popup.css?inline'; // intra's event and exam popup
import pagesSlots from './pages/slots.css?inline'; // the Manage slots page, then a few popup bits
import navSidebar from './nav/sidebar.css?inline'; // intra's sidebar, themed
import profileCardsAchievements from './profile/cards/achievements.css?inline'; // the Achievements card
import profileAchievementsPage from './profile/achievements-page.css?inline'; // the achievements page
import profileCorrectionHistory from './profile/correction-history.css?inline'; // the correction point history filters
import profileCardsAchievementsShort from './profile/cards/achievements-short.css?inline'; // short Achievements cards; the page behind the grid
import navPhones from './nav/phones.css?inline'; // phones: the bottom tab bar
import clustersZoom from './clusters/zoom.css?inline'; // the clusters map zoom
import profileCardsMarks from './profile/cards/marks.css?inline'; // marks: retries and outstanding flags
import clustersSeat from './clusters/seat.css?inline'; // the seat a Clusters window opened for, and the floor's name
import themeLight from './theme/light.css?inline'; // light mode fixes for the header and event colours
import newsEventPeople from './news/event-people.css?inline'; // who's subscribed to an event, and their feedback
import projectsProjectCharts from './projects/project-charts.css?inline'; // project pages' folded stats charts
import projectsHolyGraph from './projects/holy-graph.css?inline'; // the Holy Graph
import navSideMenu from './nav/side-menu.css?inline'; // the Projects panel
import projectsScaleTeam from './projects/scale-team.css?inline'; // the evaluation form
import pagesShop from './pages/shop.css?inline'; // the shop in its window
import chatHost from './chat/host.css?inline'; // hides the chat under full-screen panels on phones

export default [
  themeTokens,
  navLogo,
  uiTooltip,
  pagesSettings,
  paceTimeline,
  corePage,
  navTopbar,
  navSidebarLinks,
  clustersEmbed,
  profileCardsCards,
  profileCardsEvaluations,
  profileHomeGrid,
  profileCardsAgenda,
  newsEventPopup,
  pagesSlots,
  navSidebar,
  profileCardsAchievements,
  profileAchievementsPage,
  profileCorrectionHistory,
  profileCardsAchievementsShort,
  navPhones,
  clustersZoom,
  profileCardsMarks,
  clustersSeat,
  themeLight,
  newsEventPeople,
  projectsProjectCharts,
  projectsHolyGraph,
  navSideMenu,
  projectsScaleTeam,
  pagesShop,
  chatHost,
].join('');
