<h1 align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/icon-dark.svg" /><img src="public/icon.svg" alt="" width="64" height="64" align="center" /></picture>
  &nbsp;Intra Reimagined
</h1>

<p align="center">
  <strong>The 42 intra, redesigned.</strong>
</p>

<p align="center">
  A browser extension that gives the intra a new look and adds what it's missing.<br />
  For Chrome and Firefox.
</p>

<p align="center">
  <a href="https://github.com/0xmthan/intra_reimagined/actions/workflows/ci.yml"><img src="https://github.com/0xmthan/intra_reimagined/actions/workflows/ci.yml/badge.svg?branch=master" alt="CI status" /></a>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/github/package-json/v/0xmthan/intra_reimagined?label=version&amp;color=00babc" alt="Version" /></a>
  <a href="#chrome"><img src="https://img.shields.io/badge/Chrome-install-00babc?logo=googlechrome&amp;logoColor=white" alt="Install for Chrome" /></a>
  <a href="#firefox"><img src="https://img.shields.io/badge/Firefox-install-00babc?logo=firefoxbrowser&amp;logoColor=white" alt="Install for Firefox" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/0xmthan/intra_reimagined?color=00babc" alt="MIT license" /></a>
</p>

<p align="center">
  <a href="#install">Install</a>
  &nbsp;·&nbsp;
  <a href="CHANGELOG.md">What's new</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/0xmthan/intra_reimagined/issues">Report a bug</a>
  &nbsp;·&nbsp;
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/readme/home-light.webp" />
    <img src="docs/screenshots/readme/home-dark.webp" alt="The redesigned home page, with strips showing it in dark and light mode with teal and green accents" />
  </picture>
</p>

## Profile

A new header puts your level, coalition, attendance, evaluations, next deadline and milestone timeline in one place. Add your own banner, photo and status, and everyone using the extension sees them. Pick dark or light mode, with an accent color that can follow your coalition. People who share their theme show it on their profile, or you can choose to always see yours.

## A home page worth opening

<img src="docs/screenshots/readme/agenda.webp" align="right" width="38%" alt="Searching every campus event in the Agenda" />

- **Agenda:** search every event at your campus, even past ones, and see who's subscribed and what people thought of it.
- **Logtime:** your hours since day one, with streaks, a heatmap and a calendar that shows campus events.
- **Projects:** your marks with retries and outstanding stars, and what to do next.
- **And more:** pinned achievements, and your patronage family tree.

<br clear="all" />

## Patronage families

<img src="docs/screenshots/readme/patronages.webp" align="left" width="36%" alt="A patronage family tree, with made-up students" />

Your patron, the others they took on, and your own patronees, drawn as a **family tree** on your home page and on everyone's profile.

Follow the branches to see where the family goes on, or open **All families** to see every family at your campus and find someone in it.

<br clear="all" />

## Your whole campus

<img src="docs/screenshots/readme/milestones.webp" align="right" width="52%" alt="The Milestones window, with a campus's students on one ring per milestone, all made up" />

**Milestones** shows where everyone at your campus is in the Common Core.

**Friends** is a private list with everyone's seat, level, logtime and deadline.

**Clusters, shop and slots** open in windows over the page, so you never lose your place. You can move, resize and maximize them.

<br clear="all" />

## Everywhere else

Search students, projects and pages with <kbd>⌘K</kbd> or <kbd>Ctrl+K</kbd>, read tips from other students under project pages, and enjoy small fixes to the evaluation form, the correction point history and more.

Miss the original intra? Turn the extension off in its settings, and back on with one click.

## Install

### Firefox

Also for Zen, Floorp, LibreWolf and Firefox for Android.

1. **[Install for Firefox](https://intra.mthan.dev/firefox/latest.xpi)**: open this link in Firefox, allow the installation, then click **Add**.
2. Open the [intra](https://profile.intra.42.fr) and log in with 42.

### Chrome

Also for Brave, Edge, Arc, Vivaldi and other Chromium browsers.

1. **[Download for Chrome](https://intra.mthan.dev/chrome/latest.zip)** and unzip it into a folder you'll keep. The browser loads it from there, so don't delete it.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the unzipped folder.
4. Open the [intra](https://profile.intra.42.fr) and log in with 42.

### Update

**Firefox** updates it by itself, about once a day. To get a new version right away, click **Update** on the "Update available" card. If it asks you to approve an update, accept it to get the new version.

**Chrome** doesn't, so the extension shows that card when there's a new version. Then:

1. [Download it](https://intra.mthan.dev/chrome/latest.zip) and unzip it.
2. Delete the files in your **old folder** and move the new ones in. Keeping the same folder keeps you logged in, with your settings.
3. In `chrome://extensions`, click **↻** on Intra Reimagined, then reload your intra tabs.

It works on the classic intra (`profile.intra.42.fr`), not on the new profile v3.

## Your data

- You log in on 42's own page, so the extension never sees your password.
- Our server keeps what you add, like your friends list, comments, status, photo, banner, theme and settings. Some 42 data is cached to keep things fast.
- Only you can see your friends list, and adding someone doesn't notify them.
- All the code is in this repo, including the server.

The [Privacy Policy](https://intra.mthan.dev/privacy) has the details, and the [Terms of Service](https://intra.mthan.dev/terms) the rules.

## Development

```sh
pnpm install
pnpm build    # builds the extension to dist/
```

The extension is in `src/`, written in TypeScript without a framework. The server is in `server/`: Node and Postgres, between the extension and the 42 API, so the app's secret never ends up in the extension. Its endpoints are listed at the top of [`server/index.ts`](server/index.ts).

[CONTRIBUTING.md](CONTRIBUTING.md) explains how to run both, and how to send a pull request.

## Contributors

<p>
  <a href="https://github.com/0xmthan"><img src="docs/contributors/0xmthan.webp" width="64" height="64" alt="0xmthan" title="0xmthan" /></a>
  <a href="https://github.com/abdkayaa"><img src="docs/contributors/abdkayaa.webp" width="64" height="64" alt="abdkayaa" title="abdkayaa" /></a>
  <a href="https://github.com/Aeztrest"><img src="docs/contributors/Aeztrest.webp" width="64" height="64" alt="Aeztrest" title="Aeztrest" /></a>
  <a href="https://github.com/Ayssoz"><img src="docs/contributors/Ayssoz.webp" width="64" height="64" alt="Ayssoz" title="Ayssoz" /></a>
  <a href="https://github.com/murmurlab"><img src="docs/contributors/murmurlab.webp" width="64" height="64" alt="murmurlab" title="murmurlab" /></a>
  <a href="https://github.com/Restilov"><img src="docs/contributors/Restilov.webp" width="64" height="64" alt="Restilov" title="Restilov" /></a>
</p>

## License

[MIT](LICENSE). This is a student project.

## Backend servers and global chat

### Choose a backend

Open **Settings > Intra Reimagined > Backend server** to choose Production, Localhost, or a custom server. The choice applies immediately, and each server keeps its own login. Localhost (`127.0.0.1:8787`) is reachable only from the computer running the extension. To connect to a server on another device, use an HTTPS address; browsers block insecure HTTP requests from secure 42 pages.

Run the local preview with Docker. The preview starts its own PostgreSQL instance, uses disposable test identities and stores dependencies, build output and database files in Docker volumes.

```sh
docker compose -f tests/compose.yml up -d
docker compose -f tests/compose.yml logs -f preview
```

Open [the preview](http://127.0.0.1:4387/) and choose another account to open a second tab. The preview uses the real chat UI and Socket.IO service with a local signing key and a simulated 42 directory. Only the preview accepts the loopback origin. Restart the preview service to reload source changes. Stop it with `docker compose -f tests/compose.yml down`. Its database persists between runs.

Run the integration suite in an isolated database schema while the preview is up. Set `CHAT_LOAD=1` on the test process to include 500 additional clients.

```sh
docker compose -f tests/compose.yml exec -T -e CHAT_TEST_DATABASE_URL=postgres://postgres:preview@preview-db/preview preview node --test tests/chat.mjs
```

### Production

Chat uses the existing 42 OAuth session and requires PostgreSQL. Forward HTTPS and WebSocket upgrades for `/socket.io/` to the same single server as `/v1/chat/`. Keep the polling fallback enabled. Set `CHAT_ENABLED=false` and recreate the app container to disable chat without deleting data. Verify room access and reconnect through the public tunnel before releasing the extension.

All signed-in accounts across campuses can read and write in `#general`. Messages and moderation records have no expiry. Hiding a message removes the body from normal history and quotes. The owner can review the original in the moderation history. The server seeds `ahmbasar` once. Only `mtaheri` can grant or revoke chat admin access. Project comment permissions remain separate.

### Backups

Include the chat tables in the daily database backup. Run the following pipeline from the production Compose directory with a configured age public recipient and a private off-host storage destination. Keep the decryption key separately. Require a successful pipeline and monitor backup age and disk usage.

```bash
set -euo pipefail
docker compose exec -T db sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' \
  | age -r "$BACKUP_RECIPIENT" \
  | rclone rcat "$BACKUP_REMOTE/intra-$(date -u +%F).dump.age"
```

Test recovery against an empty, isolated PostgreSQL database. Verify room membership, message counts and hidden-message behavior before using a restored database.

```bash
set -euo pipefail
rclone cat "$BACKUP_REMOTE/intra-$BACKUP_DATE.dump.age" \
  | age -d -i "$BACKUP_IDENTITY" \
  | pg_restore --exit-on-error --no-owner --no-privileges -d "$RESTORE_TEST_URL"
```
