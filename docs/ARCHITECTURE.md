# Architecture

## Stack

| Area | Choice |
|---|---|
| Repo | pnpm + Turborepo monorepo, public GitHub repo `towerdive` |
| Runtime / tooling | Node 26 (`.nvmrc`; `.npmrc` `use-node-version` makes pnpm run scripts on it), pnpm, Biome (lint + format), Vitest, TypeScript 7 strict, Vite 8 (Rolldown), React Compiler on (Babel preset via `@rolldown/plugin-babel`) |
| Desktop | Tauri 2 (Rust shell: LCU client, tray, deep links, updater, overlay window) + React 19 UI, Windows only |
| Website | TanStack Start (React 19, Vite, TanStack Router + Query, SSR optional), Nitro Node server output (`.output/server/index.mjs`) |
| Shared UI | `packages/ui`: React 19, Tailwind 4, shadcn/Radix, Motion; region theme tokens. Charts: Recharts 3 through shadcn's `Chart` (`components/chart.tsx`, themed from the `--color-*` tokens); loaded lazily (`React.lazy`) so only `/admin` and the champion trend panel fetch it. The admin views are the `@towerdive/ui/admin` subpath export |
| API | Hono on Node, Zod validation, Hono RPC typed client used by web + desktop |
| DB | Postgres 17 + Drizzle ORM/migrations (migrations run as a deploy gate) |
| Jobs | BullMQ + Redis 7 (Riot fetches, refreshes, scraping, aggregation, per-region rate limits) |
| Auth | Discord + Google OAuth (arctic), self-issued JWT (jose) carrying a `sessions` row id (revocable) |
| Observability | Sentry (api, web, desktop crash reports), self-hosted Umami (web only; tracking script + admin Visitors embed, see Admin panel) |

## Layout

```
apps/
  api/        Hono server: REST/RPC, OAuth, desktop endpoints
  worker/     BullMQ workers: riot fetch + derive, BuildSource adapters, aggregation
  web/        TanStack Start site; `src/server/*` = thin server fns (validate URL input, call `@towerdive/client` with `API_URL`)
  desktop/    Tauri 2 app (src-tauri/ Rust + React UI); `src/routes.tsx` = code-based TanStack routes mirroring the web paths, hash history
packages/
  shared/     Zod schemas + inferred types (single source for api, web, desktop)
  client/     browser-safe data layer: `createClient({ apiUrl })` = every page's api calls + Data Dragon shaping (`client.ts`, `dd.ts`, pure helpers in `pure.ts`); used by web server fns and directly by desktop
  db/         Drizzle schema + migrations
  ui/         shared React components + themes; `admin/` (admin panel views, `@towerdive/ui/admin`) (design system: DESIGN.md); `search/` (universal search: combobox, index ranking, recents, region, shortcuts), `home/` (Home page), `stats/` (item, rune and shard pages, `/items`, `/runes`), `components/icon-link.tsx`
  riot/       typed Riot API client + region routing + rate limiter
```

Internal packages export TypeScript source (no package build step). `api` and `worker` run their `.ts` directly with Node 26 type stripping (relative imports carry `.ts`); only `web` and `desktop` have a build.

Schema / types / validation stay in lockstep: Drizzle schema in `packages/db`, Zod in `packages/shared`, changed together.

## Data flow

```
League client ──LCU──▶ desktop ──HTTP (@towerdive/client)──▶ api ──▶ Postgres
                                                         │        └──▶ BullMQ ──▶ worker ──▶ Riot API
web server fns ──HTTP (@towerdive/client)────────────────┘                         │    (queues: builds, tiers, profiles, live)
                                                                                    ├──▶ BuildSource adapters (PoC: u.gg, op.gg, Blitz, lolalytics, deeplol)
                                                             ├──▶ TierSource adapters (PoC: u.gg, op.gg, Blitz, lolalytics, deeplol)
                                                             └──▶ ProfileSource adapters (PoC: op.gg, u.gg, Blitz, deeplol, xdx) + Riot gap-fill
```

- `BuildSource` interface (`packages/shared/src/builds.ts`): `fetchChampion(championKey) → BuildCandidate[]`, one candidate per role, each carrying the source's own patch (sources lag differently, see [BUILD_SOURCES.md](BUILD_SOURCES.md)). `apps/worker/src/builds/merge.ts` merges candidates per champion/role: source weight = √games (halved if that source is on an older patch than the newest one), shared per block among sources that have that block, option score = weighted mean pick share, top 6 per block (`itemSlots` entries also carry `minute`: games-weighted average buy minute over sources that have it, else null), except `itemSlots`, `items` and `runeStats` keep every option (per-slot, per-rune tables). Merged builds also carry `history` (lolalytics only, passed through) and `patchGames`/`patchWins` (only sources on the labelled patch; `games`/`wins` include older patches). Caveat: `games` in these blocks and overall = summed source samples, not real games; use for win rate / relative share only. All stored in `merged_builds.data` jsonb (no migration): old rows parse with empty defaults, unreadable rows are skipped with a warning; result upserted into `merged_builds`. The Riot crawler (public launch) is another `BuildSource`.
- Builds queue: own BullMQ queue `builds` (limiter: 1 champion / 2 s). Scheduler `builds-all` runs every 4 h (u.gg CDN cache; ~27 requests per champion (Blitz item stats ~14 of them), one job at a time) → fans out one `builds:champion` job per Data Dragon champion. One source failing still saves the rest; all failing retries (3×, exponential).
- API: `GET /builds/:championKey` → `{ builds: MergedBuild[], patches }`, newest patch per role (empty until the worker has run); `patches` = `[{ role, patch, games, wins }]`, ≤ 2 per role from `patchGames`/`patchWins` (old rows fall back to totals). `GET /stats/items` → `{ items: [{ item, games, wins }], slots: [{ slot, item, games, wins, minute }], patch }` (`minute`: average buy minute, games-weighted over champions, null when no source has it; `patch`: newest stored patch, null before any build) and `GET /stats/runes` → `{ runes: [{ id, shard, games, wins }] }` (`shard`: null | offense | flex | defense): all-champion aggregates over each champion + role's newest stored patch, computed in Postgres. Champion lists for the item / rune / shard pages: `GET /stats/items/:item/champions?slot=1..5` (no slot = overall `items`) and `GET /stats/runes/:id/champions?shard=offense|flex|defense` (no shard = the rune outside any shard row, e.g. keystone/minor) → `{ champions: [{ championKey, role, games, wins }] }`, top 10 by games from each champion + role's newest build; 400 on bad params. The web server calls them at `API_URL`.
- Web routes (`apps/web/src/routes`, data via server functions in `src/server`, which wrap `@towerdive/client`): `/champions/$champion` (builds + patch/trend + item and rune win rates; `getChampionPage` passes the stored `patches` and estimated patch start dates), `/tier-list`, `/champions/$a/vs/$b`, `/profile/...`, **`/runes`** and **`/items`** (`getRunesPage` / `getItemsPage` call `/stats/runes` and `/stats/items`; a row links to its entity page, no drill-down). **`/` (Home)**: loader = `getSearchIndex` + `getHomeSplash` (random champion + random non-chroma skin from its Data Dragon `champion/<Id>.json`, cached per process). **`/items/$id`**, **`/runes/$id`** and **`/runes/shards/$id`** (TanStack `items_` / `runes_` / `runes_.shards` routes, so they don't nest under the list pages): `getItemPage` / `getRunePage` / `getShardPage` (Data Dragon name, cost, description, build path or same-row runes, plus the api stats and top champions via `/stats/items/:id/champions`, `/stats/runes/:id/champions[?shard=]`). The slug (`<id>-<slug>`) is canonical: a bare id redirects; an unknown or non-numeric id is not found (`parseEntityId`). Item shop categories (Attack / Ability power / Defense / Boots) are mapped in the web server from Data Dragon `item.json` tags (`itemCategory` in `packages/client/src/pure.ts`); no DB change. Pick shares on those two pages are computed in the browser: runes out of keystone games, items out of 1st-slot games (the api gives no total). The patch start line on the trend charts is an estimate (two-week cadence from 16.24 on 2026-12-03, season 16 only) until the patch date is stored.
- `TierSource` interface (`packages/shared/src/tiers.ts`): `fetchPatch(patch, championKeys) → { tiers: TierCandidate[], matchups: MatchupCandidate[] } | null` (null = the source has no data for that patch yet). Adapters `apps/worker/src/tiers/{ugg,opgg,blitz,lolalytics,deeplol}.ts`, merge + own tier formula in `merge.ts` ([BUILD_SOURCES.md](BUILD_SOURCES.md)).
- Tiers queue: own BullMQ queue `tiers` (concurrency 1). Scheduler `tiers-all` every 24 h → one `tiers:all` job: for the 2 newest Data Dragon patches, previous first and only while not stored (then frozen), fetch every source (1 request/s shared), merge, replace that patch's `tier_stats` + `matchup_stats` rows in one transaction, delete older patches. One source failing keeps the others; a source with no data for the patch is skipped.
- API: `GET /tiers?role&bracket&region&patch&me` → `{ rows, meta { patch, patches, games, sources, fetchedAt, notFetched, nextRunAt }, you }`; `GET /matchups/:championKey?role&bracket&region&patch&me` → `{ patch, rows, you }`; `GET /matchups/:a/:b?role&…&me` → `{ patch, role, roles, matchup, you { games, wins, matches }, asOf }`. Query params are Zod-validated (`tierQuerySchema` etc.; bad → 400). `me` = `euw/Name-TAG`: resolved to a puuid via `riot_accounts`; "you" is computed on read from stored `match_participants` (ranked Solo/Duo + Flex, season of the shown patch, no remakes). The web asks `role=ALL` once per bracket × region × patch and filters/sorts roles in the browser; `me` requests go from the browser after hydration so server HTML never depends on it.
- `ProfileSource` interface (`packages/shared/src/profile-sources.ts`): `fetchProfile(platform, riotId, { knownMatchIds, renew }) → ProfileCandidate | null` (account, rank, season pool, matches with all 10 players). `apps/worker/src/profiles/riot.ts` asks the Riot API (`packages/riot`, per-host 20/s + 100/2 min limiter) only for what no scraper returned (deeplol's games and xdx's rank don't count); `merge.ts` merges field by field ([PROFILE_SOURCES.md](PROFILE_SOURCES.md#merge-field-by-field)), dedupes matches by start time and computes towerdive's own 1–10 placement; `@towerdive/db` `saveProfile` writes `riot_accounts` / `matches` / `match_participants`, a `rank_history` snapshot when the rank changed, and prunes seasons older than current − 1.
- Profiles queue: BullMQ `profiles` (limiter 1 / 2 s), one job id per player. API: `GET /profiles/:platform/:riotId` (platform = URL slug `euw`, riotId = `Name-TAG`) → `{ profile, refresh }`, queueing a refresh when missing or > 15 min old; `POST /profiles/:platform/:riotId/refresh` (Update; renews op.gg/u.gg; 429 within 2 min); `GET /profiles/:platform/:riotId/matches/:matchId` → `MatchDetail`. The web profile route polls while `refresh = queued`; `Nightlane#EUW` and `?state=` keep the synthetic demo.
- Live game: BullMQ queue `live` (concurrency 2). Job id `live_<game|status>_<platform>_<Name-TAG>`; the finished job is the cache (api `src/live-queue.ts`: fresh 60 s in game, 30 s not in game or failed; stale jobs are removed and re-added; a status check also accepts a fresh full job). API: `GET /live/:platform/:riotId[?full=1]` → `liveResponseSchema` `{ state: queued | ready | not_found | failed, live }` (400 on a bad Riot ID); clients poll while `queued`. Worker `apps/worker/src/live/`: `check.ts` (puuid from `riot_accounts`, else account-v1; spectator-v5; status mode stops there → `liveStatusSchema`), full mode adds Solo/Duo rank per player, the stored season record on that champion (`liveRecords`, `packages/db/src/live.ts`: ranked Solo + Flex, newest stored season, no remakes; read-only, no migration), mastery only where no record, and guessed roles on Summoner's Rift (`roles.ts`: Smite → jungle, rest by the permutation that maximises each champion's `tier_stats` role share via `championRoleGames`) → `liveGameSchema` (`packages/shared/src/live.ts`). No key → the job fails (`failed`). Client: `getLiveStatus` (null on failure), `getLiveGame` (+ Data Dragon art: spells, keystones, trees, champion keys). UI: `packages/ui/src/live/` (`LiveView` fetch/poll shell, `LivePage`, `InGameButton`), routes web `/live/$platform/$riotId` (server fns `getLiveStatus` / `getLiveGame` / `getLiveArt`) and desktop `/live/$platform/$riotId`; `Nightlane#EUW` and `?state=` keep a synthetic demo. "Me" for the navbar link: `useMyAccount()` (`packages/ui/src/lib/my-account.ts`; desktop = League client account, else the signed-in account's primary linked Riot account).
- Search: `GET /search/profiles?platform=euw&q=` → `profileSuggestion[]` (`profileSearchQuerySchema`, q 2–30 chars, 400 on bad input). `searchProfiles` (`packages/db/src/profiles.ts`) prefix-matches `riot_id_key` on one platform (LIKE, escaped), newest `refreshed_at` first, top 5 (the route passes 5). Served by the index `riot_accounts_riot_id_key_prefix` (`platform, riot_id_key text_pattern_ops`, migration `0006_profile_search_index`). Data layer (`packages/client/src/client.ts`; web server fns in `apps/web/src/server/stats.ts` wrap it with `API_URL`, the desktop calls it directly; the lookups never throw): `searchProfiles` (1.5 s timeout), `getMeSuggestion` (exact row for "me", or null), `getSearchIndex` (the static index: champions, shop items, runes, shards, built by `buildSearchIndex` in `pure.ts`; roles from `GET /tiers?role=ALL&bracket=EMERALD_PLUS&region=GLOBAL`, a degraded index without roles is kept 60 s, else 1 h; per-process cache), `getEntityNames` (item names by id for match rows), `getDdVersion` (live Data Dragon version; the root route passes it to `setDdragonVersion` so art URLs track the patch). Shared (`packages/shared`): `profileSuggestionSchema`, `profileSearchQuerySchema`, `searchIndexEntrySchema` (`search.ts`); `SHARDS` (shard names, art, rows; `shards.ts`); `slugify` / `entitySlug` (`slug.ts`, `<id>-<slug>` page segment).
- Riot fetch (public launch): worker pulls match ids, fetches match + timeline, derives participant rows, discards raw JSON.

## Admin panel

Private `/admin` on the web (SPEC §3.1). Access is `ADMIN_USER_IDS` (comma-separated user ids, read by the api at start).

- **Api** (`apps/api/src/app.ts`, helpers in `apps/api/src/admin/`): `.use('/admin/*', authed, admin)`; the `admin` middleware answers **404** (not 403) to anyone not in `ADMIN_USER_IDS`, so the panel doesn't reveal itself. `GET /me` carries `isAdmin`. Routes: `GET /admin/overview` (users, 30-day sign-ups, versions, release series, health + 30-day snapshot series, queue counts, 3 newest releases), `GET /admin/system` (services, queues, 24 h throughput, data counts, last runs, per-source status), `POST /admin/queues/:name/{run,retry-failed,clear-failed}` (`run` only for `builds`, `tiers`: a one-off job with the scheduler's job name, 409 if one is queued/active), `GET /admin/users?q&sort=joined|active&page` (50 a page; q matches display name, OAuth email or Riot ID), `GET /admin/users/:id`, `POST /admin/users/:id/sign-out`, `DELETE /admin/users/:id/links/:puuid`, `DELETE /admin/users/:id` (all three 403 on an admin target and write an audit row), `GET|PATCH /admin/settings` (`?undo=1` marks the audit row as an undo), `GET /admin/visitors` (`{ shareUrl }` from `UMAMI_SHARE_URL`, null = unset), `GET /admin/releases`, `GET /admin/audit?before&limit&target`. Zod contracts live in `packages/shared/src/admin.ts`, queries in `packages/db/src/admin.ts`, calls in `packages/client/src/admin.ts` (`createAdminClient`).
- **Public** `GET /site-config` → `{ banner, maintenance, signIns }` (`siteConfigSchema`), no auth, cached 30 s in memory (dropped on a settings change). Web root loader (`server/site-config.ts`) and desktop (`site-config.tsx`, polls every 60 s while visible) read it; a failed read fails open (no banner, no maintenance). The OAuth callback reads the sign-in mode (SPEC §4).
- **Web**: `/admin` layout route (`routes/admin*.tsx`) calls the api through server fns (`server/admin.ts`, session cookie never reaches browser JS) and turns a 404 / signed-out answer into `notFound()`. The account menu shows "Admin" only when `isAdmin`.
- **Versions**: the root `package.json` `version` is the site/server version (`apps/api/src/admin/version.ts` reads it once at start; "deployed" = api process start). Desktop version = newest `desktop-v*` GitHub release. Bumped per server release ([DEPLOY.md § Releasing](DEPLOY.md#releasing)).
- **Releases**: `GET /admin/releases` fetches `https://api.github.com/repos/LiamMorganDev/towerdive/releases?per_page=30` (public, no token), drops drafts, splits by tag prefix (`site-v`, `desktop-v`), keeps the 10 newest each, parses the notes (`- **Lead.** text` bullets + an optional `Behind the scenes:` line), caches 10 min in memory. GitHub down → 502 and the page's error state.
- **Redis keys** (names in `packages/shared/src/admin.ts`): `td:worker:heartbeat` (JSON `{ startedAt }`, worker sets it every 10 s with a 30 s TTL; gone = worker down); `td:health:snapshots` (list of `<epoch ms>:<services ok>`, one every 5 min from the worker, capped at 30 days; Overview's Health sparkline shows the daily minimum); `td:source:<id>:<YYYY-MM-DD>` (hash per scraper per UTC day: `ok`, `failed`, `lastRunAt`, `lastOkAt`; 8-day TTL; feeds the 7-day bars). Throughput is BullMQ metrics: every worker runs with `metrics: { maxDataPoints: MetricsTime.ONE_WEEK }` and the api reads `queue.getMetrics('completed' | 'failed')`, bucketed per hour for the last 24 h.
- **Worker** (`apps/worker/src/admin.ts`): `sourceControl` reads `site_settings.sources` at the start of every builds / tiers / profiles job and drops switched-off scrapers (all off → the job returns `skipped`), and records each adapter fetch as ok / failed in the day hash; the heartbeat; the health snapshots (compact version of the System page's six checks); a daily prune of `admin_audit` rows older than 1 year.
- **Tables**: `site_settings`, `admin_audit` (Core tables below).
- **Umami**: the web adds `<script defer src=UMAMI_SCRIPT_URL data-website-id=UMAMI_WEBSITE_ID>` to every page when both web env vars are set. The admin Visitors page embeds `UMAMI_SHARE_URL` (read by the api, and by the worker for its Umami health check) in an iframe; Umami must allow framing by the web origin ([DEPLOY.md § Umami](DEPLOY.md#umami-analytics)).

## Core tables (sketch)

| Table | Purpose |
|---|---|
| `users`, `oauth_accounts`, `sessions` | towerdive accounts (Discord/Google identities); sessions = revocable JWT ids |
| `user_settings` | jsonb settings synced across app + site: `theme`, `searchRegion`, `searchRecents`, `autoImport`, `autoOpenLiveGame` |
| `user_riot_links` | auto-linked via desktop LCU; puuid unique (one owner, latest link wins), one `primary` per user = "me" (first link; primary unlinked → the most recently seen link) |
| `user_riot_link_history` | user + puuid ever linked: `POST /me/links` answers `firstTime` from it, so the app shows the "Linked … · Undo" toast once, and an unlinked account relinks silently |
| `favourites` | saved players (= followed; no separate follows table) |
| `site_settings` | one row (id 1): `data` jsonb = `siteSettingsSchema` (banner, maintenance, sign-ins mode, scraper source switches), `updated_at`, `updated_by`; no row = `SITE_SETTINGS_DEFAULTS` (migration 0008) |
| `admin_audit` | every admin action: bigserial id (the list's `before` cursor), admin id, action, target type/id/label (label kept so a deleted user still reads), `details` jsonb (old → new, count, undo), created at; indexes on created at + target id; no FKs; pruned after 1 year (migration 0008) |
| `riot_accounts` | puuid, Riot ID (+ lower-case lookup key; btree `(platform, riot_id_key text_pattern_ops)` for the search prefix match, migration 0006), platform, level, icon, rank jsonb, last season's final rank jsonb (u.gg), season champion pool jsonb, sources, last refreshed (built) |
| `rank_history` | Solo/Duo snapshots: puuid, season (patch major, = newest stored `matches.season`), taken at, tier, division, LP, W/L. PK puuid + taken at. `saveProfile` adds a row only when the rank or W/L changed; no FK (a Riot ID move deletes the account row, not its history). Keeps current + previous season (built) |
| `matches` | Riot match id (or `opgg:<hash>`), platform, queue, patch, season, start, duration, remake, winning side, first dragon (built). Keeps current + previous season |
| `match_participants` | per player per match: Riot ID, profile icon (op.gg / Riot / deeplol; null from u.gg and for rows stored before 2026-12-10), champion, role, side, win, KDA, CS, gold, damage, vision, items, placement (built); runes, spells, @10 values, lane opponent later (CS/gold @10 for Insights need these timeline columns) |
| `merged_builds` | PK champion_key + role + patch; `data` jsonb = `mergedBuildSchema` (built). Keeps only the newest 2 patches per champion + role (current + previous); older rows are deleted on every save |
| `tier_stats` | PK champion_key + role + bracket + region + patch: games, wins, pick/ban rate (op.gg; null without), score, tier, rank, rank change, counters jsonb (3), sources jsonb, updated at (built). Keeps the 2 newest patches |
| `matchup_stats` | PK champion_key + opponent_key + role + bracket + region + patch: games, wins (champion side), gold/XP/CS diff @15 (u.gg per-game mean; null from op.gg only), updated at (built). ≥ 5 games, on-role only. Keeps the 2 newest patches |
| `static_versions` | Data Dragon version / patch map |

Insights and Encounters are computed on read from `match_participants`. Encounters: `getProfile` runs one self-join (the owner's rows × the other 9 players in each match + `matches`, every stored game, no 100-game window) → `encounters()` (`packages/db/src/encounters.ts`, pure) → `profile.encounters` (`encountersSchema`: `games` read, `total` = uncapped All size, `players`). Identity is puuid, else the lowercased Riot ID (u.gg-only rows); a null-puuid row joins the puuid player with the same name; the shown Riot ID is the newest row's, the profile icon the newest non-null one (a row without one falls back to that player's own stored `riot_accounts` icon; none → the UI shows their initial); `rank` is their stored `riot_accounts.rank` (tier/division/LP, null without a towerdive profile; match rows carry no rank). Records are the owner's (against-win = owner won); remakes count as games, not in W–L. Lists All (games ≥ 2) / With (withGames ≥ 2) / Against (againstGames ≥ 2), sorted games desc then last seen, each capped at 50, sent as their union; the UI filters and picks the top tiles. Win levers (first Insight live) are computed on read in `getProfile` → `winLevers` (`packages/db/src/levers.ts`, pure) from the last 100 stored games: deaths ≤ 4, team first dragon, blue side, most-played champion, off main role, game 4+ in a session, games over 30 min, and the worst lane opponent faced 3+ times. Remakes don't count; a lever covering no games or every game is dropped; under 10 games the UI tags it "Low sample". Placement isn't a lever (its score includes a win bonus). Side split, lane matchups (best/worst opponents faced 3+ times, ≤ 3 each, never overlapping), habits & form (streaks, win rate by game in a session), win conditions (average deaths, KDA, CS/min, game length and first-drake share in wins vs losses; first drake only over games where it is known), champions & roles (games and win rate per role in Role Order, and per champion within a role; unlike the season pool sidebar (u.gg per role, else Blitz; op.gg roleless fallback; deeplol and xdx none; whole-season ranked only), this reads the stored games, all queues) and patch drift (games, win rate and KDA per `matches.patch`, newest first; the UI shows the newest 6) are computed the same way in `insights()` (`packages/db/src/insights.ts`, pure) → `profile.insights` (`insightsSchema`): structured facts. The header summary line (SPEC §3.1) is built from them plus the season pool by `summaryLine()` (`packages/db/src/summary.ts`, pure) → `profile.summary` (`summarySchema`: structured parts + text, null without games). The season card is `seasonCard()` (`packages/db/src/season.ts`, pure) → `profile.season` (`seasonCardSchema`): this season's snapshot count, first snapshot (tracking start), peak snapshot, net LP since the first snapshot on Riot's ladder (`ladderPoints`: 400 per tier, 100 per division, Master+ on one LP scale; null under 2 snapshots or unranked now) and last season's final rank; current rank and season W/L come from `profile.rank`. Time of day is bucketed in the browser (`packages/ui/src/lib/time-of-day.ts`), since only the viewer knows their timezone. The synthetic demo (`mockProfile`) keeps its own copy of the same maths. Still a placeholder: playstyle (needs other players' data; check against §5).

## Desktop ↔ server

- Sign-in: system browser → api OAuth (`/auth/:provider/start?client=desktop`) → `towerdive://auth?code=…` deep link (one-time code, 60 s; tauri-plugin-deep-link + single-instance) → `POST /auth/desktop/exchange` → JWT in Windows Credential Manager (keyring). Web: the api callback sets an httpOnly `td_session` cookie on `COOKIE_DOMAIN` (shared by web + api subdomains) and redirects back to the page; web server fns forward it to the api as `Authorization: Bearer`.
- Auto-link: signed in with the League client connected, the desktop sends the client account once per app session to `POST /me/links` (`linkInputSchema`; reply `{ firstTime, primary }`). First time → toast "Linked Name#TAG" with Undo (= `DELETE /me/links/:puuid`).
- Account api (`apps/api/src/app.ts`, auth helpers `auth.ts`): `GET /auth/providers` (`{ providers }` with OAuth keys set; signed-out web + desktop show only those tiles, and disable Sign in when empty), `GET /auth/:provider/start?client=web|desktop&return=` (arctic, PKCE + state in a 10-min `td_oauth` cookie) → `GET /auth/:provider/callback` (web: `td_session` cookie + redirect `?signedIn=<provider>`, failure `?authError=1`; desktop: `towerdive://auth?code=` or `?error=1`); `POST /auth/desktop/exchange`, `POST /auth/sign-out`; `GET`/`DELETE /me`, `GET`/`PATCH /me/settings`, `POST`/`DELETE /me/favourites` (409 at the cap), `POST /me/links`, `PATCH`/`DELETE /me/links/:puuid`. `/me*` takes only `Authorization: Bearer <jwt>` (no cookie, so no CSRF surface); the JWT (HS256, `AUTH_JWT_SECRET`) carries a `sid` checked against `sessions` (90 days, slid at most hourly). Desktop one-time codes live in api memory (single api instance; a restart drops pending sign-ins).
- "Me" (`packages/ui/src/lib/my-account.ts` `useMyAccount`): desktop with the League client connected (or its last account) → that account; else the signed-in account's primary link; else none. Tier list, matchups, vs page and the search You card read it.
- All Riot API calls are server-side; the desktop never holds a Riot key.
- Pages: the desktop webview runs the same `packages/ui` pages as the web, with data from `@towerdive/client` called in the browser: the api at `VITE_API_URL` (repo-root `.env`, baked in by Vite; dev `http://localhost:3000`) and Data Dragon directly. Routes (`apps/desktop/src/routes.tsx`): `/`, `/champions/$champion`, `/champions/$champion/vs/$opponent`, `/tier-list`, `/items`, `/items/$id`, `/runes`, `/runes/$id`, `/runes/shards/$id`, `/profile/$platform/$riotId`, `/live/$platform/$riotId`, on hash history (Tauri production serves static files).
- CORS: the api allows only the desktop webview origins `http://tauri.localhost` (Tauri production) and `http://localhost:1420` (Vite dev), methods GET/POST/PATCH/DELETE, headers `Authorization` + `Content-Type` (`apps/api/src/app.ts`). The web never needs it (its server fns call the api server-side).

## Desktop LCU

Rust module `apps/desktop/src-tauri/src/lcu/` keeps a connection to the local League client (LCU) for the app's lifetime. The UI reads only the `lcu://status` event + `lcu_status` command; the rest is for build import and the automations.

**Connection loop.** Every 2 s: look for `lockfile` in each `associated_client` dir of `C:/ProgramData/Riot Games/RiotClientInstalls.json` + `C:/Riot Games/League of Legends` (`LeagueClient:<pid>:<port>:<token>:https`); every 5th poll also ask WMI for `LeagueClientUx.exe`'s command line (`--app-port`, `--remoting-auth-token`). Found → TLS to `127.0.0.1:<port>` trusting only the bundled `certs/riotgames.pem` → WAMP websocket (basic auth `riot:<token>`), subscribe, then GET the three topics once for initial state. The socket closing, or the lockfile changing/vanishing (checked every 5 s), drops back to discovery (state `connecting`, account/phase/champSelect cleared), so a client restart reconnects by itself and a closed client reads `notRunning` within ~2 s.

**States** (`state`): `notRunning` (no client; also a stale lockfile nothing listens on after 15 s) → `connecting` → `connected`; `error` = a client was found but TLS/auth keeps failing for 15 s (retries continue).

### Commands (`invoke`)

| Command | Args | Returns |
|---|---|---|
| `lcu_status` | – | `LcuStatus` (current; same as the last `lcu://status`) |
| `lcu_reconnect` | – | nothing; drops the connection and rediscovers now |
| `lcu_champ_select` | – | `ChampSelect \| null` (detailed, see below) |
| `lcu_request` | `method`, `path`, `body?` | client JSON, or rejects with `LcuError` |
| `lcu_import_runes` | `page: { name, primaryStyleId, subStyleId, selectedPerkIds }` | `{ replaced: string \| null }` (name of the player's page overwritten because pages were full) |
| `lcu_import_item_set` | `championKey`, `set` (LCU item set JSON) | nothing |
| `lcu_import_spells` | `spell1Id`, `spell2Id` | nothing (champ select only) |
| `lcu_ready_check` | `accept: boolean` | nothing; POST ready-check `accept` / `decline`. `rejected` unless phase `ReadyCheck` and the ready check is `InProgress`; accepting also needs `playerResponse` `None` (you haven't answered in the client) |
| `lcu_hover` | `actionId`, `championId` | nothing; PATCH `/lol-champ-select/v1/session/actions/{actionId}` with exactly `{"championId": n}` (never `completed`, never `/complete`). `rejected` unless phase `ChampSelect`, `championId > 0`, and in a fresh session read the action is your own (`actorCellId == localPlayerCellId`), a `pick` or `ban`, not completed and with nothing hovered (`championId == 0`) |
| `lcu_requeue` | – | nothing. From `PreEndOfGame` / `WaitingForStats` / `EndOfGame`: `rejected` unless `/lol-gameflow/v1/session` says `gameData.isCustomGame: false`, then POST `play-again`; from `Lobby` straight on; any other phase `rejected`. Then polls `/lol-lobby/v2/lobby` (404 = not back yet; 20 × 250 ms) and `rejected` unless `localMember.isLeader` and `gameConfig.isCustom: false`; else POST `lobby/matchmaking/search` (same lobby = same queue) |

`lcu_request` only allows the endpoints in `ALLOWLIST` (`src/lcu/http.rs`, mirrored in SPEC §5); `{id}` = one all-digit segment, no query strings. **Command-only** writes (ready-check accept/decline, play-again, matchmaking search, champ-select `actions/{id}`) are in `ALLOWLIST` but `lcu_request` refuses them with `notAllowed`; only the three automation commands above send them. `LcuError` (tagged by `kind`): `{kind:"notConnected"}`, `{kind:"notAllowed",method,path}`, `{kind:"http",status,body}`, `{kind:"network",message}`, `{kind:"rejected",message}` (an import or automation we won't send: bad payload, no editable rune page, wrong phase, not your action, not party leader…).

**Build import** (`src/lcu/import.rs`). One command per part, so the toast shows each landing and retries only the failed one. The UI maps the build (`packages/ui/src/client/import-map.ts`: `toLcuBuild`, `orderSpells`, `pickBuild`); Rust owns the client rules. Names must start with `towerdive · ` (else `rejected`). Runes: GET pages + inventory → delete towerdive's own page, else (pages full) the selected editable page, else create → POST the page → PUT `currentpage`. Item set: GET the summoner's sets, drop towerdive sets for that champion, append ours, PUT the whole doc back. Spells: PATCH `my-selection`. Desktop wiring: `apps/desktop/src/import.tsx` (`ImportProvider`: Runes-panel Import, champ-select banner, auto-import on lock-in, toast); outside Tauri it fakes the commands (`?fail=itemSet`, `?full=1`, `?nobuild=1`) and `?lcu=champ&pick=<key>&pos=<position>&hover=1` fakes champ select.

**End-game summary** (`apps/desktop/src/game-summary.ts` store + `routes.tsx` `/game/summary`; UI in `packages/ui/src/game-summary/`). Rust GETs ranked stats when the phase turns `InProgress`, then on the end-of-game block emits `lcu://end-of-game` with the LP change. The desktop drops remakes and custom/practice games, keeps the record in localStorage `towerdive:lastGameSummary`, loads the splash (`getChampionArt`, Data Dragon skin list), then refreshes your profile (2-min cooldown) and polls `getMatchDetail` at 0/15/30/60/60/60/60 s until your profile has the match. `useAutoOpenGameSummary` opens the page from Home, your own profile or live page when `autoOpenGameSummary` is on, else shows a toast. The card PNG is html-to-image (`toBlob`, 1080×900; art loads with `crossOrigin=anonymous`, DD/CommunityDragon send `Access-Control-Allow-Origin: *`); Save PNG uses tauri-plugin-dialog `save` + tauri-plugin-fs `writeFile` (capabilities `dialog:allow-save`, `fs:allow-write-file`; fs has no static scope, the dialog scopes the chosen path). `?lcu=eog-win|eog-loss|eog-arena|eog-remake` fakes a game ending (`&debrief=pending|failed` holds that state).

**LCU automations** (SPEC §3.2; `apps/desktop/src/automate.tsx` `useAutomations`, pure decisions in `packages/ui/src/client/automations.ts`: `chooseHover`, `canRequeue`, `countdownAlive`, `toastsHeld`, `hoverToastText`; Rust writes in `src/lcu/automate.rs`). UI decides, Rust executes. Auto-accept: phase turns `ReadyCheck` → 2 s countdown toast (queue name from `/lol-gameflow/v1/session`) → `lcu_ready_check`. Requeue: on a new game in the end-game store (remakes/customs never reach it) of `gameType MATCHED_GAME`, GET `/lol-lobby/v2/lobby` (404 → still offered; not leader / custom → nothing) → 5 s countdown toast → `lcu_requeue`. A countdown closes without sending once its toggle is off or the phase moves on / the client goes. Hover: from the detailed `lcu://champ-select` session + `pickable-champion-ids` / `bannable-champion-ids` (once per champ select; unowned falls back to `owned-champions-minimal`), `chooseHover` → `lcu_hover`, once per action id. Quiet in game: `ToastStack held` empties the stack while phase is `InProgress` (toasts stay in the store, shown again after). Settings: `DesktopNav.autoAccept` / `autoRequeue` / `autoHover` / `quiet` / `hoverLists` (+ setters), localStorage `LOCAL_KEYS` `towerdive.autoAccept`, `towerdive.autoRequeue`, `towerdive.autoHover` (only `'1'` turns on), `towerdive.quietInGame` (on unless `'0'`), `towerdive.hoverLists` (JSON per position `{ picks, bans }` champion keys, ≤ 3 each); never pushed to the account. Fakes outside Tauri (turn the toggle on in the League menu first): `?lcu=ready`, `requeue`, `hover-pick`, `hover-banned`, `hover-ban`, `quiet`.

**Live game auto-open** (`apps/desktop/src/routes.tsx` `useAutoOpenLive`): when the gameflow phase turns `InProgress` (or the app starts mid-game) and `towerdive.autoOpenLiveGame` (localStorage, default on; `DesktopNav.autoOpenLive`, popover toggle) is on, it navigates to your `/live/...` page from Home or your own profile; elsewhere `LiveGameBanner` offers it. `?lcu=ingame` fakes a game in progress.

### Events (`listen`)

| Event | Payload | When |
|---|---|---|
| `lcu://status` | full `LcuStatus` | any field changes |
| `lcu://champ-select` | `ChampSelect \| null` | the champ select session changes (null = left champ select) |
| `lcu://end-of-game` | `EndOfGame` (`lcuEndOfGameSchema`) | once per game when the end-of-game stats block arrives (WAMP event, or a GET on `PreEndOfGame`/`EndOfGame`); re-sent with `lpDelta` if the ranked stats lag (retries every 3 s, 6×) |

```ts
type LcuStatus = {
  state: "notRunning" | "connecting" | "connected" | "error";
  account: {
    gameName: string; tagLine: string; puuid: string;
    platform: string | null;        // Riot platform id (platformSchema: "EUW1", "NA1", …); null if unknown/unsupported
    summonerId: number; summonerLevel: number; profileIconId: number;
  } | null;                         // null = not connected / logged out
  phase: string | null;             // raw gameflow phase: "None" "Lobby" "Matchmaking" "ReadyCheck" "ChampSelect" "InProgress" "EndOfGame" …
  champSelect: {                    // own cell only; non-null only while phase === "ChampSelect"
    championId: number;             // locked, else hovered; 0 = none
    assignedPosition: "top" | "jungle" | "middle" | "bottom" | "utility" | null;
    locked: boolean;
    spell1Id: number; spell2Id: number; // 0 = none
    selectedSkinId: number;         // champion key × 1000 + skin num; 0 = none
  } | null;
};

type EndOfGame = {                  // own numbers only: no other player's identity leaves Rust
  gameId: number; queueId: number | null; gameMode: string; gameType: string;
  durationSec: number; earlySurrender: boolean; win: boolean;
  championId: number; skinNum: number; // skin from champ select (0 = base or unknown)
  position: string; kills: number; deaths: number; assists: number;
  cs: number; damage: number; gold: number; visionScore: number; teamKills: number;
  items: number[];                  // 7 slots, 0 = empty
  placement: number | null;         // Arena only
  endedAt: number;                  // ms
  rank: { tier: string; division: string | null; lp: number; wins: number; losses: number } | null;
  lpDelta: number | null;           // ranked stats before (game start) vs after; null when unknown
};

type ChampSelect = {
  localPlayerCellId: number; assignedPosition: string | null;
  pickIntentChampionId: number | null; championId: number | null; locked: boolean;
  timerPhase: string | null; spell1Id: number | null; spell2Id: number | null;
  queueId: number | null; isCustomGame: boolean;
  allies: { cellId: number; championId: number | null; pickIntentChampionId: number | null; assignedPosition: string | null }[];
  enemies: { cellId: number; championId: number | null }[];
  bans: number[];                   // banned so far, both teams (completed ban actions + session bans), deduped, no 0
  pickAction: MyAction | null;      // your last pick action (what lcu_hover targets)
  banAction: MyAction | null;       // your last ban action
};
type MyAction = { id: number; championId: number /* 0 = none */; isInProgress: boolean; completed: boolean };
```

Champ select data never carries other players' names, puuids or summoner ids (SPEC §5: ranked masks non-party allies).

Dev probe without the window: `cargo run --example lcu_probe` in `apps/desktop/src-tauri` prints every event.
