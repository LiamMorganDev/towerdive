# Architecture

Routes, queries and payload shapes live in code: api routes `apps/api/src/app.ts`, Zod contracts `packages/shared/src/`, queries `packages/db/src/`, schema `packages/db/src/schema.ts`, client calls `packages/client/src/`. This doc keeps decisions, rules and invariants.

## Stack

| Area | Choice |
|---|---|
| Repo | pnpm + Turborepo monorepo, public GitHub repo `towerdive` |
| Tooling | Node 26 (`.nvmrc`; `.npmrc` `use-node-version`), pnpm, Biome, Vitest, TypeScript 7 strict, Vite 8 (Rolldown), React Compiler (Babel preset via `@rolldown/plugin-babel`) |
| Desktop | Tauri 2 (Rust shell: LCU client, tray, deep links, updater, overlay window) + React 19 UI, Windows only |
| Website | TanStack Start (React 19, Router + Query, SSR optional), Nitro Node server (`.output/server/index.mjs`); installable PWA (`public/sw.js`, `PwaProvider` in `packages/ui/src/pwa/`) |
| Shared UI | `packages/ui`: Tailwind 4, shadcn/Radix, Motion, region theme tokens. Recharts 3 via shadcn `Chart`, lazy so only `/admin` and the champion trend panel fetch it. Admin views = `@towerdive/ui/admin` |
| API | Hono on Node, Zod, Hono RPC typed client for web + desktop |
| DB | Postgres 17 + Drizzle (migrations run as a deploy gate) |
| Jobs | BullMQ + Redis 7 |
| Auth | Discord + Google OAuth (arctic), self-issued JWT (jose) carrying a revocable `sessions` row id |
| Observability | Sentry (web, desktop, API, workers, DB errors), self-hosted Umami (web only) |

## Layout

```
apps/
  api/        Hono server: REST/RPC, OAuth, desktop endpoints
  worker/     BullMQ workers: Riot fetch + derive, source adapters, aggregation, crawler
  web/        TanStack Start site; `src/server/*` = thin server fns (validate URL input, call `@towerdive/client` with `API_URL`)
  desktop/    Tauri 2 app (src-tauri/ Rust + React UI); `src/routes.tsx` = code-based routes mirroring the web paths, hash history
packages/
  shared/     Zod schemas + inferred types (single source for api, web, desktop)
  client/     browser-safe data layer `createClient({ apiUrl })`: every page's api calls + Data Dragon shaping (`pure.ts` = pure helpers); used by web server fns and directly by desktop
  db/         Drizzle schema + migrations
  ui/         shared React components + themes (design system: DESIGN.md); `client/` = desktop-only UI
  riot/       typed Riot API client + region routing + rate limiter
```

Internal packages export TypeScript source (no package build step). `api` and `worker` run `.ts` directly (Node type stripping, relative imports carry `.ts`); only `web` and `desktop` build. Schema / types / validation stay in lockstep (Drizzle in `packages/db`, Zod in `packages/shared`).

## Data flow

```
League client ──LCU──▶ desktop ──HTTP (@towerdive/client)──▶ api ──▶ Postgres
                                                         │        └──▶ BullMQ ──▶ worker ──▶ Riot API
web server fns ──HTTP (@towerdive/client)────────────────┘                         │    (queues: builds, tiers, profiles, live, crawl)
                                                                                    ├──▶ BuildSource / TierSource adapters (PoC: u.gg, op.gg, Blitz, lolalytics, deeplol)
                                                                                    └──▶ ProfileSource adapters (PoC: op.gg, u.gg, Blitz, deeplol, xdx) + Riot (primary)
```

Riot calls happen only in the worker. The api reads Postgres and enqueues. `SCRAPERS_ENABLED=false` (read at worker start) makes `sourceControl.enabled` return no adapters for builds, tiers and profiles regardless of admin settings; Riot jobs stay on. With no source supplying a champion pool, `saveProfile` derives it from the owner's stored ranked `source = 'riot'` rows in the same transaction.

### Builds

- `BuildSource` (`packages/shared/src/builds.ts`): one candidate per role, each with the source's own patch (sources lag differently, [BUILD_SOURCES.md](BUILD_SOURCES.md)).
- Merge (`apps/worker/src/builds/merge.ts`): source weight = √games (halved if on an older patch than the newest), shared per block among sources having it, option score = weighted mean pick share, top 6 per block (`itemSlots`, `items`, `runeStats` keep every option). `history` (lolalytics only) is passed through; `patchGames`/`patchWins` count only sources on the labelled patch. **`games` = summed source samples, not real games**: use for win rate / relative share only. Stored in `merged_builds.data` jsonb; old rows parse with empty defaults, unreadable rows are skipped with a warning.
- Riot crawler = a `riot` source built from its own match rows (`builds/riot.ts`, no network, newest crawled patch). Counting is SQL (`crawledBuildAggregates`, `packages/db/src/crawl-aggregates.ts`, no whole-row reads; item kinds from the worker's Data Dragon fetch, so it works with every scraper off). Primary per block at ≥ 200 crawled games on the label patch, else one more source. Tier/matchup aggregates are in the same file. Rules: [DATA_SOURCES.md](DATA_SOURCES.md#riot-crawler-rules).
- Queue `builds` (limiter 1 champion / 2 s). Scheduler `builds-all` every 4 h (~27 requests per champion, one job at a time) → one `builds:champion` job per Data Dragon champion. One source failing still saves the rest; all failing retries 3× exponential.
- `/stats/items` and `/stats/runes` aggregate every champion + role's newest stored patch in Postgres, **normalised**: each option counts its stored `score` × 1000, so a 300-game crawler build weighs the same as a 30,000-game scraper one (win rate unchanged). The `…/champions` drill-downs stay raw.
- Web entity pages: slug `<id>-<slug>` is canonical (bare id redirects, unknown/non-numeric id = not found, `parseEntityId`); `items_` / `runes_` / `runes_.shards` route names keep them from nesting under the list pages. Item shop categories come from Data Dragon tags in the web server (`itemCategory`). Pick shares there are computed in the browser (the api gives no total). The trend charts' patch start line is an estimate (two-week cadence from 16.24 on 2026-12-03, season 16 only) until the patch date is stored.

### Tiers

- `TierSource` (`packages/shared/src/tiers.ts`): `fetchPatch` returns null when the source has no data for that patch yet. Adapters `apps/worker/src/tiers/*`, merge + own tier formula in `merge.ts` ([BUILD_SOURCES.md](BUILD_SOURCES.md)).
- Queue `tiers` (concurrency 1). Scheduler every 24 h → one job: for the 2 newest Data Dragon patches (previous first, only while not stored, then frozen) fetch every source (1 request/s shared), merge, replace that patch's `tier_stats` + `matchup_stats` in one transaction, delete older patches. A failing or data-less source is skipped.
- `me` = `euw/Name-TAG`, resolved via `riot_accounts`; "you" is computed on read from stored `match_participants` (ranked Solo/Duo + Flex, season of the shown patch, no remakes). The web asks `role=ALL` once per bracket × region × patch and filters roles in the browser; `me` requests go from the browser after hydration so server HTML never depends on it. `GET /profiles/…/vs-champions` is your record vs each enemy champion (never refreshes; empty when the profile isn't stored).

### Profiles

- `ProfileSource` (`packages/shared/src/profile-sources.ts`). `profiles/riot.ts` asks the Riot API first on every refresh (per-host 20/s + 100/2 min limiter; `riot.lowPriority` calls, the crawler's, wait behind on-demand calls and use at most 85% of each window, `LOW_SHARE`) for puuid, level, icon, ranks and the match ids no scraper detailed ([PROFILE_SOURCES.md](PROFILE_SOURCES.md#riot-api-gap-fill-packagesriot)). `merge.ts` merges field by field ([PROFILE_SOURCES.md](PROFILE_SOURCES.md#merge-field-by-field)), dedupes matches by start time, computes towerdive's own 1–10 placement.
- `saveProfile` writes `riot_accounts` / `matches` / `match_participants`, a `rank_history` snapshot when rank changed, and prunes seasons older than current − 1. Participants upsert on (match, slot), so a refresh never drops crawler columns (coalesced from the stored row of the same player: match + champion + team); a stored Riot puuid is kept unless the incoming puuid has a stored profile. An op.gg puuid differing from Riot's (`aliases`) moves its rows to the account's puuid and drops its `riot_accounts` row (PROFILE_SOURCES.md, Stored puuid and aliases). An op.gg-only game the crawler already stored lands on that row (`sameGameIds`).
- Queue `profiles` (limiter 1 / 2 s), one job id per player; a user request replaces a waiting live-triggered (`light`) job (`replacesJob`, `apps/api/src/profile-queue.ts`). `GET /profiles/:platform/:riotId` (platform = slug `euw`) queues a refresh when missing or > 15 min old; `POST …/refresh` (Update; renews op.gg/u.gg) is 429 within 2 min. `Nightlane#EUW` and `?state=` keep the synthetic demo (profile, live, squads). `owner` (look + alts) is added only when the profile's link has Look on.

### Live game

- Queue `live` (concurrency 2), job id `live_<game|status>_<platform>_<Name-TAG>`; the finished job is the cache (`apps/api/src/live-queue.ts`: fresh 60 s in game, 30 s not in game or failed; stale jobs removed and re-added; a status check also accepts a fresh full job). Clients poll while `queued`. No Riot key → job fails.
- `client` in the response = public phase from desktop presence (`statusPuuid`: link with that platform + Riot ID and Status on; only `champSelect` / `inGame` with `since`, else null). While it says `inGame`, a cached "not in a game" answer counts only 10 s (`LIVE_LOADING_CACHE_MS`); the UI re-checks every 5–10 s while `client` is set and Riot lists no game.
- Worker `apps/worker/src/live/`: our key's puuid per Riot ID is cached in Redis `live_puuid_<platform>_<name#tag>` for `LIVE_PUUID_TTL_SEC` = 1 h so repeat polls skip account-v1 (a cached puuid spectator rejects falls back to a fresh lookup); status mode stops after spectator-v5. Full mode adds Solo/Duo rank, the stored season record on that champion (`liveRecords`, `packages/db/src/live.ts`; players found by Riot ID via `findPuuid` since stored rows use the scraped puuid; read-only), mastery only where no record, and guessed Summoner's Rift roles (`roles.ts`: unique Smite → jungle, then maximise team role shares from stored ranked games on that champion plus five games weighted by global `tier_stats` shares; ties leave lanes unknown). Only games and wins leave the worker in the record.
- A found game (full mode) queues a `renew` + `light` profile refresh for every visible player once per game (`refreshGamePlayers`: Redis `live_refreshed_<platform>_<gameId>` NX, 3 h; light = no backfill, no timelines, normal Riot lane, `lifo` so they run ahead of other waiting profile jobs, [PROFILE_SOURCES.md § Refresh](PROFILE_SOURCES.md#refresh)); `LiveView` re-checks once 2 min later.
- "Me" = `useMyAccount()` (`packages/ui/src/lib/my-account.ts`): desktop with the League client connected (or its last account) → that account; else the signed-in account's primary link; else none. Tier list, matchups, vs page, search You card, navbar read it. Spell/rune art loads once via `KitArtSource` (web `getLiveArt` server fn, desktop `api.getLiveArt()`); without it no cluster is drawn.

### Search

`GET /search/profiles?platform=&q=` (q 2–30 chars): `searchProfiles` (`packages/db/src/profiles.ts`) matches `riot_id_key` by escaped prefix or fuzzily (pg_trgm word similarity ≥ 0.6), prefix first, then closest, then newest `refreshed_at`, top 5; backed by the prefix + GIN trigram indexes (migration `0009` creates `pg_trgm`). Client lookups never throw (`searchProfiles` 1.5 s timeout). `getSearchIndex` (champions, items, runes, shards; roles from `GET /tiers?role=ALL&bracket=EMERALD_PLUS&region=GLOBAL`): a degraded index without roles is kept 60 s, else 1 h, per process. The root route passes the live Data Dragon version to `setDdragonVersion` so art URLs track the patch.

### Squads

Contracts `packages/shared/src/squads.ts` (`SQUADS_CAP = 5`, members 2–10), queries `packages/db/src/squads.ts`. Name/tagline pass `bio-filter.ts`. `GET /squads/:slug` is public and queues stale (> 15 min) member refreshes; "Update all" respects the 2-min per-player limit. **How squad games are read:** `getMatches` reads stored games on the squad's platform where **2+ members** were on the same `team`, matching by `puuid` or, for null-puuid scraped rows, lowercased `riot_id_key` (same fallback as Encounters). `squadStats` computes everything on read (remakes excluded from win rates; best pair needs ≥ 3 decided games, toughest enemies faced ≥ 3).

### Riot crawler

Queue `crawl` (concurrency 6; started only when `RIOT_API_KEY` is set; `apps/worker/src/crawl/`; `CRAWL_PLATFORMS` = every platform in `platformSchema`). Supplements the scrapers ([DATA_SOURCES.md](DATA_SOURCES.md)).

- `crawl:ladder` per platform, daily, 20 min apart: syncs Emerald IV → Challenger Solo/Duo into `crawl_players` (`LADDER_PAGES` = 20 per division; one transaction; a failed fetch keeps the old snapshot). At start it runs only for a platform with no rows, and only for the first two.
- `crawl:tick` every 3 min: per regional host up to 5 players (`PLAYERS_PER_REGION`, ≤ 105 calls / 3 min = 70 / 2 min). Platforms in a region take turns (rotating start); those with their own tier-list region (EUW1, EUN1, NA1, KR) get two turns per round, others one. Within a platform the least recently crawled sampled player of each tier goes first. A region with `crawl:player` jobs waiting or active is skipped.
- `crawl:player`: up to 10 newest ranked-solo (`queue=420`) game ids since `match_cursor`, stored ids skipped; each new game fetches match + timeline and stores derived rows only (`source` riot, `crawled` true, `tier_bracket` = the player's tier). The cursor moves to the newest game handled; a player is always rotated even when Riot errors.
- `crawl:prune` daily (see `matches`).
- **Ladder retry**: a failed `crawl:ladder` queues one delayed retry (`attempt` + 1) after 15, 30, 60, 120, 240, then 360 min (6 max; `LADDER_*` in `crawl/jobs.ts`); none while one is pending or the platform is paused. A good sync or admin "Sync now" removes it. Panel `retryAt` = its due time.
- **Pause** (`crawl_platforms.paused`): out of sampling; `crawl:ladder` returns `{ paused: true }` without a Riot call; queued jobs finish.
- **Errors**: failed crawl jobs stay 24 h (`CRAWL_FAILED_KEEP_SEC`; `crawl:player` job ids carry the tick number so a kept failure never blocks requeueing); every error is also pushed to `td:crawl:errors:<PLATFORM>` (masked, newest first, 500 kept).
- **Same-game dedupe**: a crawled Riot-id game replaces a stored `opgg:` copy (same platform, start within 60 s, ≥ 1 shared Riot ID); the op.gg row's profile puuid carries over.

## Admin panel

Private `/admin` on web and desktop (SPEC §3.1). Access = `ADMIN_USER_IDS` (comma-separated user ids, read by the api at start).

- **Api** (`apps/api/src/app.ts`, helpers `apps/api/src/admin/`): `.use('/admin/*', authed, admin)`; the middleware answers **404** (not 403) to non-admins so the panel doesn't reveal itself. `GET /me` carries `isAdmin`. Contracts `packages/shared/src/admin.ts`, queries `packages/db/src/admin.ts`, calls `packages/client/src/admin.ts` (`createAdminClient`). Every mutating action writes `admin_audit`.
- **Users**: sign-out, session revoke (`key` = first 16 hex of the session id's SHA-256, so ids never leave the api), unlink and delete are all **403 on an admin target** and audited.
- **Queues**: `run` only for `builds` and `tiers` (one-off job with the scheduler's job name, 409 if one is queued/active). `POST /admin/profiles/:platform/:riotId/full-refresh` queues a `history: 'full'` refresh ([PROFILE_SOURCES.md § Refresh](PROFILE_SOURCES.md#refresh)).
- **Crawler panel** (`GET /admin/crawler`, `POST /admin/crawler/:platform/{pause,resume,sync,retry-failed}`): per-platform stats, per-host current 2-min Riot window + 24 h crawler vs on-demand series, coverage per tier-list region (rows and pairings with ≥ 200 crawled games). Caches: stored figures 30 s, coverage 10 min (served stale while refreshing, never holds the page past the read budget), Redis part 4 s; Redis down → `redisOk: false`, Redis-backed fields null. `sync` is 409 while paused or already queued. `retry-failed` is 409 while paused, collapses all failed ladder jobs into one sync and re-runs only the newest `PLAYERS_PER_REGION` failed `crawl:player` jobs (a post-outage retry must not flood the worker). `resume` also queues a ladder sync when the last is over 30 h old. A platform **needs you** when its newest failed ladder sync (`td:crawl:ladder-error:<PLATFORM>`) is newer than its last good sync, or the ladder is over 30 h old (`admin/crawler.ts`).
- **Settings**: `GET|PATCH /admin/settings` (`?undo=1` marks the audit row as an undo).
- **Public** `GET /site-config` → `{ banner, maintenance, signIns }`, no auth, cached 30 s in memory (dropped on settings change). Web root loader and desktop (`site-config.tsx`, polls 60 s while visible) read it; a failed read fails open. The OAuth callback reads the sign-in mode (SPEC §4).
- **Web**: `/admin` layout route calls the api through server fns (`server/admin.ts`; the session cookie never reaches browser JS) and turns a 404 / signed-out answer into `notFound()`. **Desktop**: same views; `apps/desktop/src/admin.tsx` calls `createAdminClient` from the webview with the keyring token (api CORS allows the desktop origins), same not-found rule. The account menu shows "Admin" only when `isAdmin`.
- **Versions**: root `package.json` `version` = site/server version (`admin/version.ts` reads it once at start; "deployed" = api process start). Desktop version = newest `desktop-v*` GitHub release. Bumped per server release ([DEPLOY.md § Releasing](DEPLOY.md#releasing)). `GET /admin/releases` reads the public GitHub releases API (no token), splits by tag prefix (`site-v`, `desktop-v`), 10 newest each, caches 10 min; GitHub down → 502.
- **Redis keys** (names in `packages/shared/src/admin.ts`): `td:worker:heartbeat` (every 10 s, 30 s TTL; gone = worker down); `td:health:snapshots` (every 5 min, 30 days); `td:source:<id>:<YYYY-MM-DD>` (per scraper per UTC day, 8-day TTL, feeds the 7-day bars); `td:riot:window` / `td:riot:calls:<host>` (limiter counts per host and lane, published by the worker's `startRiotStats`; only the four regional hosts; 24 h kept); `td:crawl:errors:<PLATFORM>` and `td:crawl:ladder-error:<PLATFORM>` (25 h TTL); `td:presence:<puuid>` (`EX 90`, `PUT /me/presence`; expired = offline); `td:cs:<puuid>` (champ select, 90 s). Throughput = BullMQ metrics (`MetricsTime.ONE_WEEK`).
- **Worker** (`apps/worker/src/admin.ts`): `sourceControl` reads `site_settings.sources` at the start of every builds / tiers / profiles job and drops switched-off scrapers (all off → job returns `skipped`) and records each adapter fetch ok / failed; heartbeat; health snapshots; daily prune of `admin_audit` older than 1 year.
- **Sentry** (`/admin/sentry`): latest 100 project issues grouped by service via a read-only integration; null when disconnected, 502 on upstream failure; only summaries and links reach clients. **Error capture** (`packages/shared/src/sentry.ts`) allowlists service, release, environment, error class, diagnostic code, stack locations and, for a desktop Tauri command caught with `logIpc`, the `ipc:<command>` label (own tag + issue); webviews drop offline / api-down errors (`classifyError`: failed fetch, 502–504), which the error screen retries; exception values start with the service identifier so issues group (Sentry's list omits tags). Never captured: raw SQL, OAuth URLs, breadcrumbs, player records, session replay, performance tracing. Not covered: PostgreSQL server logs, OS crash dumps.
- **Umami**: web adds the script when `UMAMI_SCRIPT_URL` + `UMAMI_WEBSITE_ID` are set. The Visitors page iframes `UMAMI_SHARE_URL` (read by the api and the worker's health check); Umami must allow framing by the web origin ([DEPLOY.md § Umami](DEPLOY.md#umami-analytics)).

## Core tables (sketch)

Columns: `packages/db/src/schema.ts`. Non-obvious rules only.

| Table | Purpose / constraints |
|---|---|
| `users`, `oauth_accounts`, `sessions` | accounts; sessions = revocable JWT ids (90 days, slid at most hourly) |
| `user_settings` | jsonb settings synced across app + site, incl. `defaultsVersion` (see **Setting defaults**) |
| `user_riot_links` | auto-linked via desktop LCU; puuid unique (one owner, latest link wins); one `primary` per user = "me" (first link; primary unlinked → most recently seen). `show_look`, `list_as_alt`, `share_status` (presence shared with favouriters) default on |
| `profile_customisations` | one row per user + linked puuid; kept on unlink so a relink restores it, gone with the user. Public profiles read it only when that link's `show_look` is on |
| `user_riot_link_history` | every user + puuid ever linked: `POST /me/links` answers `firstTime` from it (the "Linked … · Undo" toast shows once; an unlinked account relinks silently) |
| `favourites` | saved players (= followed; no follows table), `position` = manual order. A favourite counts as a **towerdive user** and gets presence when a `user_riot_links` row matches it by puuid or platform + Riot ID (LCU puuids differ from scraped ones) |
| `squads`, `squad_members` | members 2–10, PK `(squad_id, riot_id_key)`, nullable `puuid`, nullable `role` (null = auto); owner cascades |
| `site_settings` | one row (id 1), `data` = `siteSettingsSchema` (banner, maintenance, sign-ins mode, scraper switches); no row = `SITE_SETTINGS_DEFAULTS` |
| `admin_audit` | every admin action; target label kept so a deleted user still reads; no FKs; bigserial id = list cursor; pruned after 1 year |
| `riot_accounts` | puuid, Riot ID + lower-case `riot_id_key` (search indexes), platform, level, icon, rank jsonb, last season's final rank, season champion pool, sources, last refreshed |
| `rank_history` | Solo/Duo + Flex snapshots, PK puuid + queue + taken at. `saveProfile` adds a row per queue only when rank or W/L changed; no FK (a Riot ID move deletes the account row, not its history). Current + previous season |
| `lp_reports` | desktop-sent LP change per ranked game, keyed lowercased `name#tag` (LCU puuids don't match stored ones) + match id (`<platform>_<gameId>`). Pending until `saveProfile` verifies them ([LP history](#lp-history)); unverified rows go after 7 days, verified when their match is pruned |
| `matches` | Riot match id (or `opgg:<hash>`); 5v5 PvP queues; first dragon SR only. Crawler fields `tier_bracket` (sampled player's tier; brackets derive from it), `crawled`, `crawled_at`. `pruneCrawled` (daily) deletes crawled matches whose patch isn't one of the newest 2 crawled patches (`KEEP_PATCHES`) and that no `riot_accounts` puuid played in, in batches of 5000. Current + previous season |
| `match_participants` | per player per match. Nullable: `role` (null on non-SR modes), spells/keystone/sub_style (Riot backfills old rows), profile icon, and the crawler/timeline columns (`participantTimelineSchema`, `packages/shared/src/crawl.ts`), written by the crawler and kept by profile upserts. `source` = which source wrote the row |
| `crawl_platforms`, `crawl_players` | pause switch (no row = running); ladder sample with `ladder_seen_at` (sampling takes the newest snapshot), `last_crawled_at` (null = never), `match_cursor` (start of newest ingested match) |
| `merged_builds`, `tier_stats`, `matchup_stats` | newest 2 patches kept (builds: per champion + role, older deleted on every save); matchups ≥ 5 games, on-role only; pick/ban rate null without op.gg |
| `static_versions` | Data Dragon version / patch map |

**Derived on read** (never persisted; pure functions in `packages/db/src/`, tested):

- **Match history** (`getProfile`): up to 100 recent games across all stored 5v5 PvP queues; role-less rows carry `role: null` / `laneOpponentId: null` (never pairing two null-role enemies); `profile.historyRecord` = every stored game grouped by queue + champion (games incl. remakes, decided W/L) for the match history header. Awards: best placement per team = MVP (winner) / VALOR (loser), none in remakes.
- **SR-only analytics**: Insights, Win levers and the header summary read up to 100 Summoner's Rift games; when the history window is full and holds non-SR rows, `getProfile` runs a dedicated SR query so other modes never starve them (Home `currentStreaks` is likewise SR-only). The reading of "champions & roles" uses stored SR games, unlike the season pool (per ranked queue, whole season, from sources).
- **Encounters** (`encounters.ts`): one self-join over every stored game, all queues, no 100-game window. Identity = puuid, else lowercased Riot ID (u.gg-only rows; a null-puuid row joins the puuid player with the same name). Icon = newest non-null, falling back to the player's `riot_accounts` icon; rank = their stored `riot_accounts.rank` (null without a towerdive profile). Records are the owner's; remakes count as games, not W–L. Lists need ≥ 2 games, capped at 50, sent as their union.
- **Duo partners** (`duos.ts`): on the owner's team in ≥ 5 of the owner's newest 20 ranked non-remake games; stats cover every stored same-team game.
- **Win levers** (`levers.ts`): remakes don't count; a lever covering no games or every game is dropped; under 10 games the UI dims it. Placement isn't a lever (its score includes a win bonus). **Insights** (`insights.ts`): lane matchups use opponents faced 3+ times; first drake only over games where known. `summaryLine()` (`packages/shared/src/summary.ts`, also used by the mock profile) is null without SR games.
- **Season card** (`season.ts`): `ladderPoints` = 400 per tier, 100 per division, Master+ one LP scale; null under 2 snapshots or unranked. Ranked 5s has no rank (no source exposes one, checked 2026-12-14).
- Time of day is bucketed in the browser (only the viewer knows their timezone). `mockProfile` keeps its own copy of the maths. Playstyle is a placeholder (needs other players' data; check against SPEC §5).

### LP history

`profile.lpHistory` = `{ solo, flex }`, up to 300 points per queue for the newest season (`packages/db/src/lp-history.ts`, pure + tested). Between two `rank_history` snapshots (prev, cur]: no ranked game and an LP change → `nogame`; one game → `game` (exact); 2+ games → one `game` point per game when every game has a verified report, else one `multi` point. The first snapshot is `start`.

- **Report** (`POST /lp-reports`, no auth, `lpReportSchema` in `packages/shared/src/ranked.ts`): the desktop sends one per ranked Solo/Duo or Flex game from the end-of-game LCU data (`lpReportOf`, `apps/desktop/src/game-summary.ts`). 400 on a bad body or a game that ended over 24 h ago; 429 past 60/h per IP or 30/h per player (in-memory per api process); 202 stored (duplicates ignored).
- **Reconcile** (`reconcileLpReports`, inside `saveProfile`): a report counts only when its match is one of the owner's stored ranked games in that queue and it arrived within 24 h of the game ending. Per snapshot span, reports are verified only when every game in it has one, each report's rank-after equals the previous snapshot plus the running sum, and the last equals the closing snapshot; otherwise discarded. Reports for matches not stored yet wait (7 days max); games before the first snapshot are discarded.

## Desktop ↔ server

The web service worker bypasses `/api/` so the browser handles OAuth redirects directly (incl. the desktop `towerdive://auth` handoff); the offline fallback must never replace that redirect.

- **Sign-in**: system browser → api OAuth (`/auth/:provider/start?client=desktop`) → `towerdive://auth?code=…` deep link (one-time code, 60 s; tauri-plugin-deep-link + single-instance) → `POST /auth/desktop/exchange` → JWT in Windows Credential Manager (keyring). Web: the callback sets an httpOnly `td_session` cookie on `COOKIE_DOMAIN` (shared by web + api subdomains); web server fns forward it as `Authorization: Bearer`. A sign-in started on Home continues to My profile (`profileAfterSignIn`, `packages/ui/src/account/home-sign-in.ts`; desktop via `sessionStorage` `towerdive:signInFromHome`, read by the deep-link callback in `apps/desktop/src/auth.tsx`).
- **Auth rules**: `/me*` takes only `Authorization: Bearer <jwt>` (no cookie, so no CSRF surface). JWT = HS256 (`AUTH_JWT_SECRET`) with a `sid` checked against `sessions`. OAuth state + PKCE live in a 10-min `td_oauth` cookie. Desktop one-time codes and merge tokens (10 min) live in api memory: single api instance, a restart drops pending sign-ins / merges. `GET /auth/providers` lists only providers with keys set. The last sign-in provider can't be removed (409). Merge: 404 if the token isn't yours, 403 `protected` for an admin into a non-admin.
- **Link mode**: `/auth/:provider/start?mode=link` (web: `td_session` cookie; desktop: `&code=` from `POST /me/link-code`, 60 s) keeps the user server-side by OAuth state; the callback redirects to `/settings?section=account` with `connected=<provider|already>`, `merge=<token>` or `connectError=1`.
- **Auto-link**: signed in with the League client connected, the desktop sends the client account once per app session to `POST /me/links`; first time → toast "Linked Name#TAG" with Undo (`DELETE /me/links/:puuid`). `GET /me` linked accounts carry `streak` + `lastGame` (Home's My profile row, web account menu; profile `?match=<id>` reveals that row). Bio errors → 400 `bio_link` / `bio_blocked`.
- **Presence** (`apps/desktop/src/presence.tsx`): maps the LCU phase to `presenceStateSchema` (`presenceOfPhase`: client closed → `online`, None/unknown → `idle`, Matchmaking/ReadyCheck → `queue`, GameStart/InProgress/Reconnect → `inGame`, WaitingForStats/PreEndOfGame/EndOfGame → `postGame`), picks the puuid (`presencePuuid`: client account once linked, else last client account if linked, else primary; none if Status is off), sends `PUT /me/presence { puuid, state, since }` on every change + every 30 s. api: 403 unless the puuid is the caller's link; Status off → 204 and the key deleted (also on unlink). Sign-out sends `DELETE /me/presence` (clears every linked key) first; tray Quit emits `tray://quit` to the main window (which DELETEs) and exits 1.2 s later. `GET /me/favourites/presence` is one Redis `MGET` over favourites' linked puuids with Status on.
- **Champ select sync** (`ChampSelectSync`, same file): in champ select on a linked account (Status doesn't gate it: owner-only), `PUT /me/champ-select { puuid, since, detail }` (`detail` = `lcuChampSelectDetailSchema`, no names) on every change (throttled 1 s) + every 30 s; `detail: null` when it ends. api stores Redis `td:cs:<puuid>` (90 s), cleared on `DELETE /me/presence` and unlink. `GET /me/champ-select` returns it only to the signed-in owner; the web reads it (`useWebChampSelect`) for the banner and the read-only `/champ-select` page.
- **Pages**: the desktop webview runs the same `packages/ui` pages as the web, with `@towerdive/client` called in the browser: api at `VITE_API_URL` (repo-root `.env`, baked in by Vite; dev `http://localhost:3000`), Data Dragon directly; `VITE_WEB_URL` (dev `http://localhost:3001`) is the website the address bar links to. Routes in `apps/desktop/src/routes.tsx`, hash history (Tauri production serves static files).
- **CORS**: the api allows only the desktop origins `http://tauri.localhost` (production) and `http://localhost:1420` (Vite dev), methods GET/POST/PATCH/DELETE, headers `Authorization` + `Content-Type`. The web never needs it (server fns call the api server-side).
- The desktop never holds a Riot key; all Riot calls are server-side.

## Desktop LCU

Rust module `apps/desktop/src-tauri/src/lcu/` keeps a connection to the local League client (LCU) for the app's lifetime. The UI reads only the `lcu://status` event + `lcu_status` command; the rest is for build import and the automations.

**Tauri surface = the Rust source.** Commands are registered in `apps/desktop/src-tauri/src/lib.rs` (`generate_handler!`) and implemented in `src/lcu/{mod,import,automate,http}.rs`, `live.rs`, `tray.rs`, `auth.rs`. Payload types (`LcuStatus`, `ChampSelect`, `EndOfGame`, `MyAction`) are in `src/lcu/mod.rs` / `events.rs`; Zod mirrors in `packages/shared` (`lcuEndOfGameSchema`, `lcuChampSelectDetailSchema`). Events: `lcu://status`, `lcu://champ-select` (null = left champ select), `lcu://end-of-game`, `live://active-player` (null = game not answering / spectating), `skill_overlay` (to the `overlay` window only). `cargo run --example lcu_probe` in `src-tauri` prints every event without the window. Dev fakes outside Tauri are query params (`?lcu=…`, `?overlay=`, `?upd=`, `?win=`, `?fail=`); grep `apps/desktop/src` for `lcu=`.

**Connection loop.** Every 2 s: look for `lockfile` in each `associated_client` dir of `C:/ProgramData/Riot Games/RiotClientInstalls.json` + `C:/Riot Games/League of Legends`; every 5th poll also ask WMI for `LeagueClientUx.exe`'s command line (`--app-port`, `--remoting-auth-token`). Found → TLS to `127.0.0.1:<port>` trusting only the bundled `certs/riotgames.pem` → WAMP websocket (basic auth `riot:<token>`), subscribe, GET the three topics once. The socket closing or the lockfile changing/vanishing (checked every 5 s) drops back to discovery (`connecting`, account/phase/champSelect cleared), so a client restart reconnects itself and a closed client reads `notRunning` within ~2 s. States: `notRunning` (also a stale lockfile nothing listens on after 15 s) → `connecting` → `connected`; `error` = client found but TLS/auth failing for 15 s (retries continue).

**Security rules** (mirrored in SPEC §5):
- `lcu_request` only allows the endpoints in `ALLOWLIST` (`src/lcu/http.rs`); `{id}` = one all-digit segment, no query strings. **Command-only** writes (ready-check accept/decline, play-again, matchmaking search, champ-select `actions/{id}`) are in `ALLOWLIST` but `lcu_request` refuses them (`notAllowed`); only the three automation commands send them.
- `LcuError` kinds: `notConnected`, `notAllowed`, `http`, `network`, `rejected` (an import/automation we won't send: bad payload, wrong phase, not your action, not party leader…).
- `lcu_hover` PATCHes `/lol-champ-select/v1/session/actions/{actionId}` with exactly `{"championId": n}`: never `completed`, never `/complete`. `rejected` unless phase `ChampSelect`, `championId > 0`, and in a fresh session read the action is your own (`actorCellId == localPlayerCellId`), a pick or ban, not completed, nothing hovered.
- `lcu_ready_check`: `rejected` unless phase `ReadyCheck` and the check is `InProgress`; accepting also needs `playerResponse` `None`.
- `lcu_requeue`: from `PreEndOfGame` / `WaitingForStats` / `EndOfGame`, `rejected` unless `/lol-gameflow/v1/session` says `isCustomGame: false`, then `play-again`; from `Lobby` straight on; other phases `rejected`. Then polls `/lol-lobby/v2/lobby` (404 = not back yet; 20 × 250 ms) and `rejected` unless `localMember.isLeader` and `gameConfig.isCustom: false`; else POST `lobby/matchmaking/search`.
- Champ select data never carries other players' names, puuids or summoner ids (ranked masks non-party allies, SPEC §5); `EndOfGame` carries own numbers only.
- The in-game Live Client Data API (`https://127.0.0.1:2999`) chains to the same pinned Riot root: `live.rs` reuses `lcu::tls::client_config()` (no bypass).

**Build import** (`src/lcu/import.rs`; UI mapping `packages/ui/src/client/import-map.ts`; wiring `apps/desktop/src/import.tsx`). One command per part (runes, item set, spells) so the toast shows each landing and retries only the failed one. Rust owns the client rules: rune page names must start with `towerdive · `; item set titles must read `<Champion> <Role> #<1-3>[ …]` (`is_our_set_title`; older `towerdive · ` titles still count as ours); else `rejected`. Runes: delete towerdive's own page, else (pages full) the selected editable page (name returned as `replaced`), else create. Item sets: drop towerdive sets for that champion, put ours first, PUT the whole doc back.

**End-game summary** (`apps/desktop/src/game-summary.ts`, UI `packages/ui/src/game-summary/`). Rust emits `lcu://end-of-game` when the stats block arrives, re-sent with `lpDelta` if ranked stats lag (every 3 s, 6×). The desktop drops remakes and custom/practice games, then refreshes your profile (2-min cooldown) and polls `getMatchDetail` at 0/15/30/60/60/60/60 s until the profile has the match. Save PNG: capabilities `dialog:allow-save`, `fs:allow-write-file`; fs has no static scope, the dialog scopes the chosen path.

**Setting defaults** (`packages/ui/src/settings/sync.ts` `SETTINGS_DEFAULTS`, user-approved 2026-12-17; a new setting's default is the user's call). On: open champ select companion, open live game, quiet in game, open game summary, background update checks. Off: auto-accept, hover picks/bans, import on lock-in, skill overlay, queue again, address bar, match my champion theme. Each reader treats a missing key as its default. `resetToDefaultsOnce()` (desktop `main.tsx` at launch; web + desktop at sign-in sync) writes them all once per `DEFAULTS_VERSION` (`towerdive.defaultsVersion`), so a fresh install and the first launch after a bump get them; later updates keep the user's choices. An account below that version (`user_settings.defaultsVersion`) drops its synced copies once, so the device's values win and are pushed with the new version. The chosen theme is never reset.

**Other desktop features** (behaviour in SPEC §3.2; code is the reference): LCU automations `apps/desktop/src/automate.tsx` + `packages/ui/src/client/automations.ts` (UI decides, Rust executes via `src/lcu/automate.rs`); tray `src-tauri/src/tray.rs` + `src/tray.tsx`; updater `apps/desktop/src/updater.ts`; skill overlay `src-tauri/src/live.rs` + `src/overlay.tsx`; window frame `src/window.tsx`; live auto-open `useAutoOpenLive` in `src/routes.tsx`; champ select companion `src/champ-select.tsx` + `packages/ui/src/client/champ-select/`. Rules the code doesn't show:
- UI-side toggles are device-only localStorage (`LOCAL_KEYS`), never pushed to the account; countdowns close without sending once their toggle is off or the phase moves on.
- Quiet in game: toasts are held, not dropped, while phase is `InProgress`.
- The tray window loads the same `index.html` but renders `TrayApp` without `LcuProvider` / `DesktopAccountProvider` (they publish games and would run twice) or the launch update check; main window mirrors state to it via localStorage `storage` events.
- Overlay: Rust polls the Live Client Data API (a hidden webview's timers throttle to ~1/min). The `overlay` window is click-through, `focusable: false` (never steals game focus), hidden unless a badge is up, capability `overlay.json` grants only `core:event:allow-listen` / `allow-unlisten`, primary monitor only.
- Champ select auto-open skips Arena (1700/1710) and customs (dev builds allow customs).
