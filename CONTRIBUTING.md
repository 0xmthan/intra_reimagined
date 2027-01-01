# Contributing

Thanks for helping out! Bug fixes, new features and small polish are all welcome.

For anything big, [open an issue](https://github.com/0xmthan/intra_reimagined/issues) first so we can agree on the idea before you spend time on it. Small fixes can go straight to a pull request.

## Setup

You need [pnpm](https://pnpm.io), Firefox and Node 22 or newer (23.6 or newer to run the server).

Fork the repo, clone your fork, then:

```sh
pnpm install
pnpm --dir server install                            # the typecheck covers the server too
cp web-ext-config.example.mjs web-ext-config.mjs     # your own browser settings, ignored by git
```

## Run it

```sh
pnpm dev            # builds to dist/ and rebuilds when you save
pnpm run:desktop    # in a second terminal: opens Firefox with the extension loaded
```

`pnpm dev` only watches the content script. If you change `src/background.ts`, or `src/page.ts` and what it uses (the Holy Graph), start it again.

> **Your local build uses the live server.** The address is in `.env`, so comments, statuses, banners and photos you post while testing are real, and other students can see them. Clean up after yourself.

### The server

You only need this if you're changing something in `server/`.

```sh
cp server/.env.example server/.env    # fill in a 42 API app's FT_UID and FT_SECRET, PUBLIC_URL and AUTH_SECRET
pnpm server                           # http://127.0.0.1:8787
VITE_IR_API=http://127.0.0.1:8787 pnpm dev
```

Set `PUBLIC_URL` to `http://127.0.0.1:8787`, and give your 42 app the redirect URI `http://127.0.0.1:8787/auth/callback`. Set `DATABASE_URL` too if your change stores anything.

## Where things are

| Path | What's there |
| --- | --- |
| `src/content.ts` | The entry point: decides what runs on which page |
| `src/profile/` | Profiles and the home page: `header/`, `cards/` and `windows/` |
| `src/clusters/`, `src/milestones/`, `src/news/`, `src/projects/` | One folder per feature; news has the announcements and the admin panel |
| `src/pages/` | Friends, shop, slots and settings |
| `src/nav/` | The sidebar, its tools and search |
| `src/theme/` | Dark and light mode, accents |
| `src/ui/` | Shared popups, tooltips and windows |
| `src/core/` | Login, updates and small helpers |
| `src/styles.ts` | Our styles for intra's pages, from a `.css` file next to each feature, in the order they're joined |
| `server/routes/` | The API's endpoints |
| `server/services/` | Data from 42, and how it's cached |
| `server/db/` | Postgres tables and queries |

## Writing code

- **One feature, one file**, with a short comment at the top saying what it does and why.
- **Never put someone else's text into HTML as it is.** Use `textContent`, or escape it and go through `setHTML`. Don't use `innerHTML`: Mozilla's linter warns about it, and a warning fails CI.
- **Keep intra working.** If something fails to load, the page should still be usable. Move or hide intra's own elements instead of copying them, so its scripts keep working.
- **Use the theme colors** (the `--ir-*` variables), and check both dark and light mode.
- **Don't trust the extension on the server.** Check every input there, and take who the user is from their token, never from the request.
- **Go easy on the 42 API.** The limit is shared by everyone, so cache what you can.
- **Never commit secrets.** They go in `server/.env` or `.env.release`, which git ignores.

## Pull requests

1. Make a branch in your fork. Keep it to one thing, as small PRs get reviewed faster.
2. Run the checks:

   ```sh
   pnpm typecheck
   pnpm build
   pnpm exec web-ext lint -s dist --self-hosted --warnings-as-errors
   ```

3. Try it in the browser. There are no automated tests, so this matters.
4. Open the PR against `master` and fill in the template. You can add screenshots if it changes how something looks.

Keep commit messages short and lowercase, and say what the commit does: `clusters: zoom the map with the mouse wheel`.

**Don't change the version number.** When a PR that touches the extension is merged, CI picks the next version and submits it to the Chrome Web Store and Firefox Add-ons, which review it and then update everyone. Server changes are deployed the same way.

**You don't need to change [`CHANGELOG.md`](CHANGELOG.md) either.** Just write one line under "Changelog" in the PR, and we'll add it for you.

## Get your gold badge

Add yourself to `contributors.json` in your first PR:

```json
{ "github": "your-github-name", "intra": "your-intra-login" }
```

Once it's merged, you show up under Contributors in the settings, and your profile badge turns gold. It can take a few hours. Your commits need to use an email that's linked to your GitHub account.

## License

The project is under the [MIT license](LICENSE), and so is anything you contribute.
