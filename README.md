<p align="center">
  <img src="docs/img/home.png" alt="towerdive home page: the tower mark and wordmark over a champion splash, with search" width="100%">
</p>

<h1 align="center">towerdive</h1>

<p align="center"><strong>The League of Legends companion app.</strong><br>
Fast, ad-free stats, champion builds, tier lists and live-game scouting, as a Windows desktop app and a website.</p>

<p align="center">
  <a href="docs/SPEC.md">Spec</a> ·
  <a href="docs/ARCHITECTURE.md">Architecture</a> ·
  <a href="docs/DEPLOY.md">Deploy &amp; release</a> ·
  <a href="PRODUCT.md">Product</a> ·
  <a href="DESIGN.md">Design</a>
</p>

---

## Why towerdive

Most League stats sites are slow, ad-heavy and built around the meta. towerdive is built around you. It stays out of the way while you play and gives you the information you need between two games: your profile, the build to take, who you're facing, and what your own games say about your habits.

- **Lean.** No ads, no Overwolf, no bloat. Pages answer their question at a glance.
- **About you.** Your patterns get the prime spot. Global stats support them.
- **Within Riot's rules.** Nothing that needs hidden information ships. The app is not endorsed by Riot Games (see the [disclaimer](#disclaimer)).

## Screenshots

<p align="center">
  <img src="docs/img/search.png" alt="Universal search: typing a champion name shows a result" width="100%">
</p>

<p align="center">
  <img src="docs/img/home-phone.png" alt="towerdive home page on a phone" width="300">
</p>

## Features

### Website and desktop app

- **Summoner search and profile.** Look up any Riot ID (`name#tag`) on every platform region. Shows Solo/Duo and Flex rank with LP, season champions and recent form, plus a favourite toggle when signed in.
- **Match history.** Every 5v5 PvP queue: Summoner's Rift queues, ARAM and its variants, URF, One for All, and more.
- **Champion builds.** Runes, items (start, core and situational), skill order and summoner spells, per role and per patch.
- **Matchups.** Best and worst opponents per role, with your own win-loss record against each.
- **Tier lists.** Filter by role, rank bracket, region and patch, with the state kept in the URL so you can share it.
- **Champions, items and runes.** Browse every champion, item and rune with win rates. Each has its own page.
- **Universal search.** One box finds champions, items, runes, shards and profiles you've already looked up.
- **Insights.** A season card per queue and a playstyle radar, built from your own post-game stats.
- **Encounters.** Post-game records of the players you've shared games with, on the profile.
- **Duo partners and Squads.** See who you win and lose with. Build public, linkable squads of 2–10 accounts.
- **Live game.** A loading-screen view of a live game for a profile.
- **Accounts.** Sign in with Discord or Google. Favourites, linked accounts and a customisable public profile.
- **Themes.** The default *towerdive* theme plus 16 Runeterra region themes, picked in Settings.
- **Installable website.** A PWA with home-screen install, maskable icons and shortcuts for the tier list, champions, items and runes.

### Desktop app (Windows)

- **Client connection.** Finds the League client on its own and reads the account you're playing.
- **One-click import.** Runes, item sets and summoner spells go straight into the client from the champion page.
- **Champ select companion.** Your build, the team composition and your team and enemy team side by side while you draft.
- **In-game skill overlay.** A small overlay with your skill order and level-up prompts over the game.
- **End-game summary.** A debrief after each game, with a shareable card.
- **LCU automations.** Optional auto-accept, auto-requeue and hover-to-pick, each behind its own toggle.
- **System tray.** Close hides the window to the tray. Custom window frame and title bar.
- **Auto-update and installer.** Signed updates from GitHub Releases, and a per-user installer.

## Dev

### Setup

Requirements: Node 26 (see `.nvmrc`; pnpm fetches it for scripts), pnpm, Docker for local Postgres and Redis. The desktop app also needs Rust and WebView2 on Windows.

```sh
pnpm install                              # also sets core.hooksPath to .githooks
cp .env.example .env                      # then fill in the secrets you need
docker compose up -d                      # dev Postgres 17 + Redis 7
pnpm --filter @towerdive/db db:migrate
pnpm --filter @towerdive/api dev
pnpm --filter @towerdive/worker dev
pnpm --filter @towerdive/web dev          # http://localhost:3001
pnpm --filter desktop tauri dev           # Windows desktop app
```

### Quality gate

```sh
pnpm check                                # lint + typecheck + test + build
pnpm --filter desktop check:rust          # cargo fmt / clippy / test (pre-push and CI run it)
```

### Layout

| Path | What |
| --- | --- |
| `apps/api` | Hono API on Node (exports `AppType` for the typed RPC client) |
| `apps/worker` | BullMQ worker: Riot calls and scraping jobs |
| `apps/web` | TanStack Start website (Nitro server) |
| `apps/desktop` | Tauri 2 Windows app with a React UI |
| `packages/ui` | Shared React components and the Tailwind theme |
| `packages/client` | Browser-safe data layer shared by web and desktop |
| `packages/shared` | Zod schemas and inferred types |
| `packages/db` | Drizzle schema and migrations |
| `packages/riot` | Typed Riot API client (server only) |

### Docs

- [SPEC](docs/SPEC.md): product features, phases and the Riot policy gate.
- [ARCHITECTURE](docs/ARCHITECTURE.md): stack, layout and data model.
- [DEPLOY](docs/DEPLOY.md): branches, CI, the server and desktop releases.
- [BUILD_SOURCES](docs/BUILD_SOURCES.md) and [PROFILE_SOURCES](docs/PROFILE_SOURCES.md): scraper endpoints, payload shapes and profile merge rules.
- [PRODUCT](PRODUCT.md) and [DESIGN](DESIGN.md): users, brand, and the visual system.
- [CLAUDE.md](CLAUDE.md): contributor rules for working in this repo.

### Things to know

- **Branches.** `main` is development and runs `pnpm check` on push. `release` is production: pushing it runs CI and, on green, the desktop release.
- **Docs are the source of truth.** Change behaviour and its doc in the same commit.
- **Schema, types and validation move together.** Drizzle, Zod and the generated migration change in one commit.
- **`.env` and `.env.example` stay identical in structure.** Only real values differ.
- **Riot calls are server-side only**, through BullMQ. The desktop app never holds a Riot key.
- **Storage keeps derived rows only.** Raw match JSON and timelines are not stored.
- **The PoC scrapes competitor sites.** Those adapters run only on a private or unlisted deploy and must be switched off before any public launch or production-key application; the Riot crawler and API supplement them until then ([docs/DATA_SOURCES.md](docs/DATA_SOURCES.md)).

## Disclaimer

towerdive isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
