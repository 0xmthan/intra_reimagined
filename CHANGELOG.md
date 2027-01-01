# Changelog

What changed in each version of Intra Reimagined.

## 1.0.8 - 2027-01-01

[All commits](https://github.com/0xmthan/intra_reimagined/compare/v1.0.7...v1.0.8)

### Added

- **Campus chat (beta)**: talk with everyone at your campus from any intra page, or in its own window. Don't want it? Turn it off in Settings → Intra Reimagined.
- **New coalition pages**: the tournament's scores and chart, each coalition's members, every point, and how you're doing. Prefer intra's? Switch at the bottom of the page.
- **All campuses** in the Milestones window: the Intra Reimagined filter can show who uses the extension at every campus. It starts on your own.
- **Kickoff and piscine filter** in the Milestones window: show only the students from one kickoff or one piscine.
- **Level on the hover card**: hovering a student shows their level too.

### Changed

- The "Update available" card is gone: your browser's store now keeps the extension up to date.
- The Intra Reimagined filter in the Milestones window counts everyone who uses the extension, also anonymous users who aren't drawn because their milestone has too few students.
- The hover card no longer shows whether a student is online, or their seat.

### Fixed

- Students who got extra days were missing from the Milestones window, as if they were blackholed.
- The piscine window showed those students as blackholed too.
- Opening an event from its "days left to feedback" reminder on the home page didn't show everyone's feedback.

### Code

- The new `GET /v1/coalitions` sends your campus's running tournament, and `PUT /v1/me/ir` takes `intraCoalitions`.
- `GET /v1/milestones` sends how many use the extension in all (`irTotal`), and the new `GET /v1/milestones/users` sends the users of every campus.
- Pushing a change to the extension submits the new version to the Chrome Web Store and Firefox Add-ons (`scripts/submit.mjs`), instead of releasing it on our server.
- `/install` leads to the browser's store.

## 1.0.7 - 2026-12-29

[All commits](https://github.com/0xmthan/intra_reimagined/compare/v1.0.6...v1.0.7)

### Changed

- The first version made for the Chrome Web Store and Firefox Add-ons. It works the same as 1.0.6.

### Fixed

- The Privacy Policy and Terms pages show the email address again.

## 1.0.6 - 2026-12-29

[All commits](https://github.com/0xmthan/intra_reimagined/compare/v1.0.5...v1.0.6)

### Added

- **Terms and Privacy Policy**: they say what we store and who can see it. You accept them once, and again only if they change. Both are linked in the settings.
- **One setup popup** for new users: it switches Profile V3 off for you, then logs you in with 42.
- **You stay logged in**: your login renews itself, so you no longer have to log in again every month. If you're signed out of the intra when it runs out, you log in again as before. On Chrome, this only works in the Web Store version, which isn't out yet.

### Changed

- **New Holy Graph**: it opens in the same window as Milestones, with a button to switch between them, and it's much faster. It starts zoomed in on the Common Core and only shows your own version of it. The intra's keyboard shortcuts for it are gone.
- **New logo**..
- **The Clusters, Shop, Manage slots and Achievements windows** are now our own instead of the intra's pages in a frame.
- Firefox now lists all the kinds of data the extension sends, like your login and your comments. That's why it can ask you to approve this update.
- If a version ever gets too old to work, a popup asks you to update.

### Fixed

- Images in a comment are deleted along with it, and so are ones you uploaded but never posted.

### Code

- The extension no longer removes the intra's security headers to show its pages in our windows, so it doesn't need the `declarativeNetRequestWithHostAccess` permission. The background script reads the few pages they need (`src/core/intra-page.ts`).
- New `identity` permission, to renew logins in the background (`src/core/renew.ts`). Chrome's Web Store id is set on the server (`CHROME_EXTENSION_ID`); copies loaded by hand have another id, so they can't renew.
- The Holy Graph is drawn by us as an SVG (`src/projects/holy-graph*.ts`), from the intra's own data. The Common Core's places are in `holy-graph-core.ts`; a project we don't know goes in a row at the bottom. `page.js` is gone.
- The logo is read from one file, `public/icon.svg`, by the extension and the server.
- `pnpm package` also makes a zip for addons.mozilla.org, without our `update_url`. Copies from a store don't show our update card (`fromStore` in `src/core/update.ts`).
- `scripts/screenshots.mjs` makes the README's and the stores' images, with made-up students (`scripts/made-up.mjs`).
- `/privacy` and `/terms` are written in `server/web/legal/*.md`. The newer "Last updated" date is the version people accept (`GET|PUT /v1/me/terms`); changing it asks everyone again.
- New `GET /versions.json`: the newest version and the oldest allowed one for each browser (`REQUIRED` in `server/web/releases.ts`). `/updates.json` and `/chrome/latest.json` stay for 1.0.5 and older.
- Unknown pages on our server lead to GitHub.
- Browsers and Cloudflare keep comment images for a day instead of a year.

## 1.0.5 - 2026-12-22

[All commits](https://github.com/0xmthan/intra_reimagined/compare/v1.0.4...v1.0.5)

### Added

- **Holy Graph details**: each project has its XP on a tag, and team projects have an icon with how many people they take. Long names are easier to read. Projects you can't take say why, and what to do first. Point at a project, or click it, for its language, how long it takes, a short summary and its XP, at 100 and at your own mark.

### Changed

- **New Holy Graph layout**: the projects after the Common Core are on five tidy branches, grouped by topic. Projects you pick one of (like cub3d and miniRT) share a "PICK 1" outline instead of covering each other.
- Project pages say in plain words what you need before you can take a project. Point at it for intra's own text.
- New icon for the Holy Graph button on profiles.
- **New achievements page**, styled like Minecraft's advancements.
- Unfinished achievements show your progress (5 / 7).
- Logtime days follow the student's campus time zone.
- The Logtime calendar on someone else's profile only shows the events they subscribed to.

### Fixed

- The Holy Graph page no longer slides sideways when you zoom.
- The achievements list on profiles no longer slides sideways.
- Windows no longer show intra's own page for a moment while they load.
- Logtime could show far too many hours for some students.
- Achievements without their own icon now use the icon of another level in their series.

### Code

- New `GET /v1/users/:login/logtime/days` route: seconds per day in the student's campus time zone (`server/lib/zone-days.ts`). Campus time zones come from 42 and are kept in a new `campus_zones` table (`server/services/campus-zones.ts`). `GET /v1/users/:login/logtime` stays for 1.0.4 and older.
- Sessions still open after two days are looked up on 42 again now and then (`/v2/locations/:id`), and count as nothing until 42 closes them.
- `GET /v1/users/:login/events` answers with every event at your campus for yourself, and someone else's subscribed events (`/v2/users/:login/events`) for others.
- A page in one of our windows tells the window when it can be shown (`embedReady`, `src/clusters/clusters.ts`).
- `src/styles.css` (2,587 lines) is split into 30 CSS files, one per feature, joined in order by `src/styles.ts`.
- The Holy Graph's languages, summaries and known team sizes are a list in `src/projects/holy-graph-info.ts`. A team size that isn't in it is read from the project's page when you stop on the project, and kept in `localStorage` for a month (`src/projects/team-size.ts`).
- The Holy Graph's layout is a list of places in `src/projects/holy-graph-layout.ts`. A project that isn't in it goes in a row at the bottom.
- New `page.js` (`src/page.ts`), which runs in the page's own world on `/projects/graph`: the Holy Graph's objects are out of the content script's reach in Chrome.

## 1.0.4 - 2026-12-21

[All commits](https://github.com/0xmthan/intra_reimagined/compare/v1.0.3...v1.0.4)

### Added

- **Always use my theme** in the settings: every profile shows in your own mode and accent, even when its owner shares a theme. It's saved to your account, so it follows you to your other devices.
- **Turn off Intra Reimagined** in the settings: go back to the original intra in this browser. A round button in the bottom right corner turns it back on.

### Changed

- The piscine and titles windows can now be moved, resized and maximized, like the Milestones and Clusters windows.
- Profiles you've opened before show their status, titles, badge and piscine right away, then update if something changed.

### Code

- New `GET /v1/users/:login/profile?fields=…` route: the banner, photo, status, pins, badge, titles and piscine in one request. It never waits on 42; what it doesn't know yet is left out, and the extension asks that part's own route.
- The last answer for the 100 most recently opened profiles is kept in `localStorage` (`src/profile/profile-cache.ts`).
- "Always use my theme" is saved through `PUT /v1/me/ir` (`ownThemeOnly`, new `own_theme_only` column in `ir_users`); the server then leaves other people's themes out of its answers.
- `GET /v1/users/:login/evaluations` takes who's asking from the sign-in; `?with=` is ignored.
- The server's in-memory caches have a size limit, and JSON bodies that are too big get a 413.
- The files in `src/` are sorted into folders by feature (see [CONTRIBUTING.md](CONTRIBUTING.md#where-things-are)).

## 1.0.3 - 2026-12-18

[All commits](https://github.com/0xmthan/intra_reimagined/compare/v1.0.2...v1.0.3)

### Added

- **Intra Reimagined filter** in the Milestones window: see who else uses the extension. If you hide your badge in the settings, you're only an anonymous dot there, without your name, photo or level.
- **Title stack**: someone's other titles are stacked under the one they show. Click it to see them all, and on your own profile to pick another.
- **Who has these titles?** under that list opens a window with everyone at your campus who has each title. It can also list every title at your campus, with how many have it.
- **Changelog** button in the settings, with what changed in every version.

### Changed

- The copy login button on profiles is now a small icon next to the title, and says when it copied.

### Fixed

- The phone number was missing from profiles. It's now next to the email, when intra shows one: click it to call.
- Frozen students were missing from the Milestones window. They're now shown at their milestone.
- The list of your evaluations together no longer closes when you scroll.

### Code

- New `GET /v1/users/:login/titles`, `GET /v1/titles` and `GET /v1/titles/:id/holders` routes, with new `user_titles` and `title_holders` tables. Someone's titles are kept 6 hours; a campus's titles are gathered from its active students, one every 6 seconds, the first time someone there opens them, and checked again after a month.
- `GET /v1/milestones` marks who uses the extension (`ir`) and counts the anonymous ones per milestone (`anon`).
- The settings' changelog and the update popup share `src/whats-new.ts`; the changelog now has every released version.

## 1.0.2 - 2026-12-16

[All commits](https://github.com/0xmthan/intra_reimagined/compare/v1.0.1...v1.0.2)

### Added

- **Announcements** from Intra Reimagined, the student council, coalition leaders and others. They're in the announcements bar and drawer on your home page, after intra's own, and go away when they end.
- They can have a poster, and a button that opens an event or a link. An event's poster peeks out from behind its panel: click it to bring it to the front, and again to put it back.
- Important announcements also pop up once. You can turn these popups off in the settings.
- **What's new**: after an update, a popup shows what changed in the new version.

### Code

- Admin panel for the logins in `ADMIN_LOGINS`, opened from the sidebar: write, preview, schedule and delete announcements, and choose who gets them.
- New `GET /v1/announcements` and `/v1/admin` routes, with new `announcements` and `announcement_images` tables. The popup setting is saved through `PUT /v1/me/ir`.
- The Agenda's event search is shared with the admin panel (`liveSearch`).
- The update popup's text comes from this file at build time, without the "Code" part.

## 1.0.1 - 2026-12-15

[All commits](https://github.com/0xmthan/intra_reimagined/compare/v1.0.0...v1.0.1)

### Added

- **Event search** in the Agenda card. It looks through every event at your campus, past ones too, by name and then by description, and highlights what matched.

### Code

- Campus events are kept in Postgres with their descriptions, so the full history no longer has to be fetched again after every server restart.
- New `GET /v1/events/search` with its own rate limit. Case, accents and the Turkish ı don't matter.

## 1.0.0 - 2026-12-15

[All commits](https://github.com/0xmthan/intra_reimagined/compare/v0.1.28...v1.0.0)

### Added

- **Profile status** above your photo: an emoji, a short text or both, with an optional time to clear it. Everyone using the extension sees it.
- **Emoji picker** for the status, with search, categories, recent picks and skin tones.
- **Your own profile photo**, shown to everyone using the extension. Intra's photo fades in for a moment, and you can swap between the two in the big view. Intra itself doesn't change.
- **Banner positioning**: drag and zoom your custom banner in a frame shaped like your header.

### Changed

- The announcements bar always shows on your home page, even with nothing new.
- Photos are turned upright and shrunk before they upload.

### Fixed

- An event's subscriber list is fetched again when intra's count says it's outdated.

### Code

- New server routes for statuses, avatars and banner positions, with new `statuses` and `avatars` tables.
- Emoji data comes from `unicode-emoji-json`, trimmed at build time, so nothing is fetched while the picker runs.
- The release script waits for AMO itself, retries when AMO fails, and reuses a version AMO already signed after checking that it's the same build.

## 0.1.28 - 2026-12-11

[All commits](https://github.com/0xmthan/intra_reimagined/compare/v0.1.27...v0.1.28)

### Added

- Friends who subscribed to an event get their own row at the top of its subscriber list.
- A "Copy link" button in the event panel.

### Changed

- Event links (`/events/<id>`) open your home page with the event's panel on top, and the address stays the event's own.

## 0.1.27 - 2026-12-11

[All commits](https://github.com/0xmthan/intra_reimagined/compare/v0.1.26...v0.1.27)

Server cleanup only, nothing changed in the extension.

### Code

- Server files moved into `db`, `http`, `lib`, `routes`, `services` and `web`. The big `index.ts` and `db.ts` are split into smaller modules.
- Overrode `css-what` to fix a dependency audit warning.

## 0.1.26 - 2026-12-09

[All commits](https://github.com/0xmthan/intra_reimagined/compare/v0.1.25...v0.1.26)

### Changed

- The animated blackhole uses much less CPU.

### Fixed

- The time left on a patronage review stays with its review.

### Code

- The blackhole is drawn with WebGL in one instanced draw call, at 30 fps. Without WebGL2 you get one still frame.
- The dark theme pass skips our own UI and tooltips.

## 0.1.25 - 2026-12-08

[All commits](https://github.com/0xmthan/intra_reimagined/compare/v0.1.24...v0.1.25)

### Added

- **Shop window**: the shop opens over the page with cleaner product cards, and you can browse other campuses' products.
- The friends panel shows when a friend who isn't on campus was last there.

### Changed

- Notifications moved from the sidebar bell into the announcements drawer.
- The patronage families window can be moved, resized and maximized.
- Friends, clusters, achievements, families, the shop and events are kept in the address, so a refresh or a shared link reopens them and Back closes them.
- The friends panel closes when a window opens over it.
- Bigger feedback text, and no more glow on the gold badge.

### Code

- New `GET /v1/shops`. The server collects every campus's products about once a day and keeps them in Postgres.

## 0.1.24 - 2026-12-08

[All commits](https://github.com/0xmthan/intra_reimagined/compare/676c01d1e9...v0.1.24)

### Added

- Zoom the clusters map with the mouse wheel.
- Move, resize and maximize the Clusters window, like Milestones.

### Code

- The move and resize code is shared by both windows in `window-frame.ts`.

## 0.1.23 - 2026-12-08

[All commits](https://github.com/0xmthan/intra_reimagined/compare/v0.1.21...676c01d1e9)

Includes 0.1.22, which has no release commit of its own.

### Added

- **Correction point history filters**: by role (evaluator, evaluated, other) and by project, over the whole history instead of one page.
- **Contributors** in the settings, and a gold badge on the profiles of people who helped build the extension.

### Fixed

- Read notifications stay dark in dark mode.

### Code

- The project is now under the MIT license.
- Contributors come from GitHub, and `contributors.json` links them to their intra logins.
- The release script waits up to 3 hours for AMO.

## 0.1.21 - 2026-12-03

[All commits](https://github.com/0xmthan/intra_reimagined/compare/v0.1.20...v0.1.21)

### Changed

- Passed evaluations are always green, whatever your accent color.
- The achievements progress bar is a plain accent color.

### Code

- Campus coalitions are kept in Postgres, so event coalitions survive server restarts.

## 0.1.20 - 2026-12-03

[All commits](https://github.com/0xmthan/intra_reimagined/compare/v0.1.19...v0.1.20)

### Added

- Pisciners and alumni in the Milestones window, and a Friends filter.
- Move, resize and maximize the Milestones window. It opens zoomed in on you, then zooms out, and it's kept in the address.
- Hover cards for pisciners, which intra refuses to show.
- Coalitions for pisciners and students from other campuses in event subscriber lists.

### Changed

- Students in a milestone are placed by level, with the highest near the top.

### Fixed

- Today's logtime comes from intra, because 42's API is late with sessions that just started.
- Patronage reviews waiting on the other person are grouped with the rest.

### Code

- New `GET /v1/users/:login/card` for the students intra won't show.

## 0.1.19 - 2026-12-02

[All commits](https://github.com/0xmthan/intra_reimagined/compare/v0.1.18...v0.1.19)

### Added

- **Milestones window**: your campus's active students on nested rings, one ring per milestone. You can zoom, pan, search for a login and filter by Python or C/C++ Common Core.
- Coalition colors and a legend in event subscriber lists.

### Code

- The server works out which Common Core a student is on from their projects, then from their start date.
- Overrode `cross-spawn` and `node-forge` to fix dependency audit warnings.

## 0.1.18 - 2026-11-29

[All commits](https://github.com/0xmthan/intra_reimagined/compare/v0.1.17...v0.1.18)

### Added

- On the evaluation form: "OK all" answers Yes to every question, team photos link to their profiles, and the Git repository has a copy button.

### Fixed

- Dark theme fixes on the evaluation form.

## 0.1.17 - 2026-11-28

[All commits](https://github.com/0xmthan/intra_reimagined/compare/v0.1.16...v0.1.17)

### Added

- **Project comments** under project pages, with Markdown, images, replies and "Helpful" votes. Each comment shows how its author did on the project and how often they evaluated it.
- **Projects panel**: the Projects icon opens your projects next to the sidebar on every page.
- "Evaluations together" opens into a list, and each evaluation links to its project.
- Hover a project's stars to see who gave the outstanding flags. The stars are on project pages too.
- The timeline shows how long your current milestone has taken so far.
- Drag to move around the campus family trees.
- A "Switch to V2" link in the profile v3 popup.

### Changed

- The charts on project pages are folded under "Useless random graphs".
- Taller achievements card.

### Fixed

- Missing feedback photos in event panels.

### Code

- Markdown is rendered straight to DOM nodes, never as HTML, so a comment can't inject anything.
- New server APIs for comments and campus milestones. The milestones one is for the window that came in 0.1.19.
- CI releases and deploys only from the main repo.

## 0.1.16 - 2026-11-27

[All commits](https://github.com/0xmthan/intra_reimagined/compare/22563d3423...v0.1.16)

Build and release work only, nothing changed in the extension.

### Code

- New CI pipeline: every push and pull request is checked, and pushes to master release the extension and deploy the server.
- A server deploy that isn't healthy within 90 seconds is rolled back.
- Your own `web-ext` settings go in `web-ext-config.mjs`, which git ignores.

## 0.1.15 - 2026-11-25

[All commits](https://github.com/0xmthan/intra_reimagined/compare/ac4c82062b...22563d3423)

Includes 0.1.13 and 0.1.14, which have no release commits of their own.

### Added

- **Coalition accent**: a theme color taken from your coalition.

### Changed

- Attendance is worked out from our server's logtime instead of intra's numbers, which were often wrong.
- Milestones you haven't reached are grey on the timeline.
- Black background behind the blackhole.

### Fixed

- Exams in the Agenda open intra's popup again.

### Code

- Evaluator stats refresh every hour and only ask for new evaluations. The full history is read again once a day.

## 0.1.12 - 2026-11-24

[All commits](https://github.com/0xmthan/intra_reimagined/compare/6e62eb39de...ac4c82062b)

### Added

- **Animated blackhole** on the deadline card for students on probation. It grows as the deadline gets closer.
- Hover "evaluations together" to see each project.
- Pace 24 chips on the profiles of students on probation.

### Changed

- Friends refresh every 30 seconds.
- The logtime calendar shows one dot per day with events. Hover for the count, click for the list.

### Fixed

- Students blackholed under the pace system show as blackholed in the piscine list.
- Sidebar icons are centered.

### Code

- Friends refreshes have a budget, so they can't use up the app's 42 API limit.

## 0.1.11 - 2026-11-24

[All commits](https://github.com/0xmthan/intra_reimagined/compare/ca77be149b...6e62eb39de)

Includes 0.1.10, which has no release commit of its own.

### Added

- **Campus events** on the logtime calendar.
- **Event panel** from the calendar or the Agenda, with who's subscribed and, once it's over, everyone's feedback.
- Countdown to becoming an alumnus once the Common Core is done.
- The friends panel and the `/friends` page show when friends were last on campus.
- Add and remove friends on the `/friends` page, which is full screen on phones.
- Siblings in the patronage family tree.

### Changed

- The family tree shows one generation each way, with "+N" where the family goes on. It's centered and fits its card.
- The skills chart and expertises follow your theme.
- The achievements progress scrolls with the list.

### Code

- New server routes for campus events, event subscribers and event feedback.

## 0.1.9 - 2026-11-22

[All commits](https://github.com/0xmthan/intra_reimagined/compare/8e6429f58c...ca77be149b)

Includes 0.1.8, which has no release commit of its own.

### Added

- **Themes**: dark or light mode, and a default or green accent. Your theme follows you to other devices, and you can let visitors see it on your profile.
- **`/friends` page** on our server, to check on your friends from a phone.
- Update cards in Firefox too, and an install guide for each browser.

### Changed

- The whole friends list updates at once instead of one friend at a time.

### Code

- Friends' stats come from our server in one batched request. Before, the extension loaded each friend's profile page.

## 0.1.7 - 2026-11-21

[All commits](https://github.com/0xmthan/intra_reimagined/compare/86ae86d5e8...8e6429f58c)

### Added

- **Friends panel** with each friend's seat, level, wallet, evaluation points, logtime and deadline. The list is private, and adding someone doesn't notify them. Profiles have an add friend button.
- **All-time logtime**, and a calendar view next to the heatmap.
- A badge on the profiles of people who use the extension. You can hide yours in the settings.
- Pace chips on your deadline card.

### Changed

- Reworked piscine list, with ranks, filters and a summary.
- Panels are full screen on phones.
- The deadline card is only red when a deadline can blackhole you.
- New colors for the families page, and a message when someone has no patronages.

### Fixed

- Hover cards open from our own panels too.
- Short milestones no longer grow past their place on the timeline.

### Code

- The server stores each student's full logtime once, then only asks 42 for newer sessions.

## 0.1.6 - 2026-11-20

[All commits](https://github.com/0xmthan/intra_reimagined/compare/4809b61604...86ae86d5e8)

### Added

- **New home page layout**, with cards sized to what they hold. Other people's profiles use it too.
- **Custom banners**: upload an image or GIF for your profile header.
- **Patronage family tree**, and a page with every family at your campus.
- **Logtime card** with stats, streaks, a heatmap and weekly hours.
- **Achievements**: a reworked card where you can pin up to two, and a new achievements page with progress, filters and search.
- Your finished projects on the home page, with retries, outstanding stars and recommended projects.
- Hover cards with a student's photo and where they are.
- Manage slots in a window, and an "Open 1h slot" button.
- Zoom and drag the clusters map. A seat on a profile opens the map at that seat.
- A bottom bar on phones instead of the sidebar.

### Changed

- The extension is always dark, and the dark mode setting is gone.
- Skills and Expertises share one card.
- Reworked Agenda, with events grouped by week and month.
- Patronage reviews are folded away in the Evaluations card.
- The profile v3 popup takes you to the setting that turns v3 off.
- Glass look for the cards.

### Fixed

- The Clusters window opens from every intra page.

### Code

- The server checks uploaded images by their content, limits their size and removes metadata such as GPS.
- Only the tab that opens one of our windows may frame that intra page, instead of a fixed rule for all tabs.

## 0.1.5 - 2026-11-19

[All commits](https://github.com/0xmthan/intra_reimagined/compare/d702ea2328...4809b61604)

### Added

- **Log in with 42**, which the extension now needs. If you skip it, intra stays as it was.
- **Chrome support**, with an install page and a message when a new version is out.
- A patronages card on the home page.
- Click a profile picture to see it bigger.
- A notice on profile v3 that the extension only works on the classic intra.
- A planet icon for the extension, and its version in the settings.

### Changed

- The new header and the sidebar tools are always on, so their settings are gone.
- The profile header shows all of a student's badges, with the grade next to the cursus.
- The whole coalition line is clickable, with a bigger crest.

### Fixed

- The old intra no longer flashes while a page loads.
- ⌘K / Ctrl+K always opens our search, even while the page is loading.
- The header is right for students who finished the Common Core.

### Code

- Every `/v1` route needs a token signed by our server, and the rate limit is per login instead of per IP.

## 0.1.4 - 2026-11-19

[All commits](https://github.com/0xmthan/intra_reimagined/compare/5884a175db...d702ea2328)

Only the version number changed.

## 0.1.3 - 2026-11-19

[All commits](https://github.com/0xmthan/intra_reimagined/compare/ae9320d625...5884a175db)

### Added

- **Search** with ⌘K / Ctrl+K for students, projects and pages.
- **Clusters window**: the clusters map opens over the page from a new sidebar icon.
- **Piscine list**: click the piscine on a profile to see everyone from it, with levels, sorting and who was frozen or blackholed.
- Real evaluator stats in the header, and how many evaluations you had together.
- Freeze and blackhole states on the deadline card.

### Changed

- The top bar is gone on desktop. Search, notifications and the account menu are in the sidebar, and a setting brings the top bar back.
- Dark mode recolors the page instead of inverting it, so pictures and colors stay true.
- Announcements are a slim bar that opens a drawer, instead of a long block.
- E-learning, Forum and Companies moved into Meta's menu.

### Fixed

- The header shows the coalition of the cursus you picked.

### Code

- First version of our API server: Node and Postgres in Docker, talking to the 42 API so the extension never holds a secret.
- Updates are hosted on our own server instead of the AMO listing, and the extension asks for them every hour.

## 0.1.2 - 2026-11-19

[All commits](https://github.com/0xmthan/intra_reimagined/compare/2a974955a5...ae9320d625)

Release tooling only, nothing changed in the extension.

### Code

- `pnpm package` writes the extension and source zips for a manual AMO upload.
- A failed release puts the old version number back.

## 0.1.1 - 2026-11-19

[All commits](https://github.com/0xmthan/intra_reimagined/compare/84520caf08...2a974955a5)

### Added

- **New profile header** with your level, coalition, points, attendance, next deadline and milestone timeline in one place. A setting brings intra's banner back.

The evaluator stats and the piscine date in it were sample data until 0.1.3.

### Code

- The header lives in a shadow root. Intra's own banner stays hidden in the page, so its title, cursus and points controls keep working.
- `pnpm release` bumps the version, builds and submits to AMO.
- The minimum Firefox version is now 140, or 142 on Android.

## 0.1.0 - 2026-11-18

[All commits](https://github.com/0xmthan/intra_reimagined/commit/84520caf08)

The first version.

### Added

- **Milestone timeline** under the banner on every profile, like the one on profile v3. It shows each milestone, today's date and the Common Core ETA. Hover a milestone for its start date, end date and duration.
- **Pace 24 max deadline** in the milestone box, with the days left on hover.
- **Dark mode** on every intra page. It's off by default, and switching it updates all your open intra tabs.
- **Settings** for the extension, inside intra's own settings page. A new gear in the sidebar takes you there.

### Changed

- The 42 logo stays at the top of the sidebar when you scroll.
- Intra's own floating button that opens the announcements is now hidden.

### Code

- Manifest v3 extension in TypeScript, built with Vite. Each feature has its own file, started from `content.ts`.
- The timeline data comes from the 42 pace API. A hidden profile v3 frame makes the request with v3's own login, and the token never leaves that frame.
- Timeline data is cached for 6 hours per user.
- Dark mode is a CSS filter that inverts the page, then flips pictures and already dark areas back.
- Settings are kept in the extension's storage, so they apply on every intra subdomain.
