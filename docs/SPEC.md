# towerdive — Product Spec (v1 / PoC)

> Codename: **towerdive**. A League of Legends–only stats platform: a Windows desktop app + a website, backed by one self-hosted server.
> Status: spec agreed 2026-12-09 (grilling session). This file is the source of truth; change it in the same commit as any behaviour it describes.

## 1. Goals

- Fast, ad-free, non-bloated alternative to Blitz / op.gg / u.gg / xdx.gg / deeplol / Porofessor.
- Profiles, match history, live-game scouting, one-click rune/build/item-set import, tier lists and matchups.
- Carry over the best of BlitzBlock (personal Insights, Encounters, champ-select scout, debrief, LCU automations, region themes).
- Modern, bleeding-edge stack on both the app and the site.

### Non-goals (v1)

- AI insights / coaching (deferred to v2; server-side Claude, cached per match / champion+patch).
- Monetisation (v1 is free, no ads; premium tier considered after traction).
- macOS desktop build (Tauri makes it a later CI matrix entry).
- Riot Sign-On (needs a production key; revisit after it).
- Strong SEO (site is SSR-capable but not SEO-driven).

## 2. Phases

| Phase | Build data source | Profile data source | Deploy | Riot key |
|---|---|---|---|---|
| **PoC** | Scraped from competitors (u.gg, op.gg, Blitz, lolalytics, deeplol) via `BuildSource` adapters, amalgamated | Scraped first (op.gg, u.gg, Blitz, deeplol, xdx.gg profiles + match history via `ProfileSource` adapters), merged into one towerdive profile; Riot API fills gaps (decided 2026-12-09) | Private / unlisted only | Personal API key |
| **Public launch** | Own match-v5 crawler (high-elo ladders → matches → aggregates) replaces scrapers | Riot API only | Public | Production key |

Hard rules for the PoC scrapers:
1. Live only behind the `BuildSource` / `ProfileSource` adapter interfaces (one adapter per site), so the crawler and Riot API swap in as one more adapter.
2. Run only on a private/unlisted deploy.
3. Must be fully replaced by the Riot crawler / Riot API **before** any public launch or production-key application. Scraped data never appears in the key application.
4. All six sites run in the PoC from the start (u.gg, op.gg, Blitz, lolalytics, deeplol, xdx.gg). A failing source is skipped, never fatal.

Known risk (accepted): competitor ToS forbid scraping and UK database right protects compiled data; the repo is public, so scraper code is visible. Scraped profiles are third-party personal data (UK GDPR): store derived rows only, honour deletion requests.

## 3. Features (v1)

### 3.0 Site structure (web + desktop)

- **Home (`/`) is a stylised landing page with no navbar** (added 2026-12-10): a random champion splash, in a random skin (chromas excluded; default splash on failure), behind a crust gradient (picked per visit in the route loader), the **towerdive** wordmark (72px, 52px on phone), a "Try" line of chips (Ahri · Infinity Edge · Name#EUW; each runs that search), one large **universal search** box (56px), the section links (Champions / Tier list | Runes / Items | Live game, "Soon" where not built), and the Riot disclaimer as footer. Must work at phone 390 px.
- **Universal search** (Home, navbar palette, phone full-screen). Sources: champions, shop items (purchasable, with a category), runes and stat shards from Data Dragon (one static index, sent once and matched in the browser), **stored profiles** (Riot IDs already looked up on towerdive, in the selected region only, top 5, 2+ chars, 150 ms debounce; a failure or a reply over 300 ms leaves just the typed-ID row), "This is me", and **recents** (last 5, all types, removable). Ranking: case- and accent-insensitive, word-start match before contains. Text with `#` puts "Open Name#TAG on EUW" first; otherwise ties go champions > items > runes > shards > players. Each row has a type tag (Champion / Item / Rune / Shard / Player). **Region chip**: the region picker sits inside the box and shows only once the text has `#` or a Players group is listed; the choice is remembered (default EUW). **Empty focus**: a "You" card (if "This is me" is set: rank and season record), then Recent; with neither, no dropdown. No match: "Nothing in the brush." with the add-the-tag hint. Keys: ↑ ↓ move, Enter opens, Esc closes, Tab leaves. "/" and Ctrl K focus the search (Home) or open the palette (other pages) unless the focus is already in a text field. Each result opens its page: profile, champion, item, rune or shard.
- **Global top navbar** on every page except Home, above page content, always available: wordmark, section links in three groups split by a vertical seam (**Champions**, **Tier list** | **Runes**, **Items** | **Live game**), the universal **search** (desktop: a "Search… Ctrl K" button that opens a centred palette over the page; phone: a search icon that opens full-screen search), and an **account menu** on the right (own linked profile, **favourite accounts** for quick access to friends' profiles, settings). Below `lg` the section links fold into a menu, with a seam rule between the groups.
- **Champions → champion page**: recommended builds and runes, win rates per patch and per role, builds/runes per role. **Tier list** (`/tier-list`): win rate, games and tier per champion per role. **Runes** (`/runes`, one row per stat shard; the slot split lives on the shard page) and **Items** (`/items`): every rune and item with win rate (▲/▼ vs the row/slot average), pick share and sample, as a tier-list style table (search, tree or category filter, Items: Any slot / By slot with a Bought at column, sortable headers + phone Sort select, default most games first). A whole row is one link to that item's, rune's or shard's page (faint chevron); the old in-place champion drill-down is removed. Under 100 games a row is dimmed with a "Low" tag (item/rune/slot stats; builds and profiles stay at 10). The champion page adds **Patch & trend** (patch win rate vs last patch, 35-day win/pick/ban charts, All ranks / Emerald+), **Items by buy slot** (top 3 per slot with bought-at time), **Item win rates** (pick-share bars) and win rates inside the Runes panel (plus other keystones and every shard), then **Matchups**; each opens a **champion vs champion page** (`/champions/<a>/vs/<b>?role=`).
- **Item, rune and shard pages** (`/items/<id>-<slug>`, `/runes/<id>-<slug>`, `/runes/shards/<id>`): a bare id redirects to the slug; an unknown id is not found; a known id with no stored games shows its static info and "No games stored yet"; Data Dragon or the api down shows an error panel with "Try again". **Item**: name, cost · rarity · category, description, build path (From → this item → Finished item or into; every icon opens its page), win rate / pick / games (dimmed with "Low" under 100 games), **win rate by buy slot** (five columns, best slot in win blue with its figure, "—" with no buy time), top 10 champions. **Rune**: tree, row, description, same-row runes as cards (this one outlined), stats, top 10 champions. **Shard**: Offense / Flex / Defense table (Win, Pick, Games; "Not offered in this row"), top 10 champions. Desktop: 340px sidebar (header, figures, build path) beside the main column; one column on phone.
- **Icon links**: item and rune icons on the champion page, match rows and scoreboards open their page (pointer, 2px mauve ring with 2px offset, name tip; 44px-tall touch area on phone).
- **Profile layout** (op.gg-style): header (icon + level, Riot ID, Update, Favourite, This is me), tabs Overview / Insights / Encounters. Overview at `lg`+: sidebar (Ranked Solo/Duo card, season champion list) beside **match history, the hero**. Below `lg`: rank card, then match history; champions get their own tab. Win levers live in the Insights tab.
- Every UI is fully mobile compatible (phone 390 px) as well as desktop 1440 and the desktop app window.

### 3.1 Website + desktop (shared UI)

| Feature | Notes |
|---|---|
| Summoner search & profile | Riot ID (`name#tag`) + region; all platform regions from v1. Rank, LP, season champion list, recent form. Favourite toggle (signed in). Stats under 10 games carry a "Low sample" tag. Header **summary line** (rules/templates; AI in v2), up to 3 facts in this order: role (top role ≥ 60% of stored games "Jungle main", 40–59% "Mostly Jungle", below 40% "Flex: Jungle & Mid"; under 10 games "Jungle in 6 of 8 recent games"), current streak of 3+ ("on a 5-win streak" / "4 losses in a row"), "best on <champion>" (highest win rate with 10+ games, season pool first, else stored games; no win-rate floor). No games → "No games stored yet". Facts only (§5). |
| Match history | All Summoner's Rift queues (Solo/Duo, Flex, Draft, Blind, Swiftplay, Quickplay, Clash; non-Solo rows show the queue beside the role; decided 2026-12-09). Paged list; each row expands in place to match detail (your stats + items, how the game compares to your own recent games, 10-player scoreboard with KDA/damage/items; runes later). Every player gets a per-game performance placement 1st–10th (1st = **MVP**), computed server-side from post-game stats. |
| Champion builds | Runes, items (start/core/situational), skill order, summoner spells, per role, per patch. Amalgamated across sources with per-source weighting. Boots appear only in the Boots block, never in Core: u.gg/Blitz core paths swap each boot for the top non-boot item bought in that slot (else the most-bought non-boot item). |
| Tier lists | `/tier-list`, state in the URL (`?role=TOP&rank=EMERALD_PLUS&region=GLOBAL&patch=16.24&sort=tier`; a bad value falls back to its default, an unstored patch to the newest). Filters: role (All + Role Order), rank bracket (All ranks / Emerald+ default / Diamond+ / Master+), region (Global default / KR / EUW / NA / EUNE), patch (current + previous). Columns: rank with change vs last patch, champion (links to its page at that role), tier, win rate, games, **You**; a row expands to pick rate, ban rate, Δ patch and the 3 worst counters. Sortable headers on desktop, a Sort select on phone (two-line rows). **Own tier formula** (u.gg, op.gg, Blitz, lolalytics and deeplol merged, games-weighted; formula and thresholds in [BUILD_SOURCES.md](BUILD_SOURCES.md#merge--tier-formula-appsworkersrctiersmergets)): S+ / S / A / B / C / D by percentile of a score from shrunk win rate, pick share and ban rate, per role. Rows under 1000 games are dimmed with a "Low" tag. A bracket × region not pulled yet shows "<Region> <Rank> is still loading in" with the next run time. Refreshed every 24 h; the previous patch is frozen once stored. |
| Matchups | Champion page panel "Matchups · <role>" (Global · Emerald+, newest patch, like the builds): Best and Worst 4 opponents (ranked among matchups with 100+ games), each with games, win rate and the player's own W–L pill; a row expands to Gold / XP / CS @15 (u.gg, per-game mean) and "Full matchup →". A "vs… champion" box opens any pair. **Vs page**: win-rate split bar, games, lane @15 diverging bars, a role switch (roles where both have a stored matchup), the player's own games vs that champion (W–L, result rows), and "Build adjustments" (Soon, §8). |
| This is me | Profile button "This is me" / "It's you" (pressed; press again to clear). The browser remembers the Riot ID (`localStorage`, no account needed; desktop later uses the LCU account). Then the tier list **You** column (your win rate · games and ▲/▼ vs the champion's average), matchup pills and the vs page show your own record: **ranked Solo/Duo + Flex, this season** (patch major), stored games only (never triggers a refresh), remakes excluded, lane opponent = same role on the other team. Under 10 games → "Low". Not set → a one-line prompt to find your profile. |
| Insights (from BlitzBlock) | Win conditions, side split, champions & roles, best/worst lane matchups, win vs loss levers, habits & form (session fatigue, streaks, time of day), patch drift, season card, playstyle radar. Computed server-side, except time of day (bucketed in the viewer's browser for their timezone). Live: win levers, win conditions, side split, champions & roles, lane matchups, habits & form, patch drift, season card. **Season card** (Solo/Duo, own rank only): current rank + LP, season games and win rate, peak rank this season and rank/LP movement since towerdive started tracking (snapshots start the first time we see the player, so a new profile shows "tracking since" until a second snapshot), and last season's final rank. Unranked players see "Unranked" plus any peak already tracked this season. |
| Encounters (from BlitzBlock) | Profile tab after Insights, labelled with the player count. Players met in **2+** of the profile's stored games (current + last season, all queues, remakes included), keyed by puuid (lowercased Riot ID when a scraped row has none; a name match joins the puuid player). Per player: games (remakes noted), the owner's win rate + W–L **with** them (same team) and **against** them (remakes not in W–L), their champions (top 3 + "+n"), last seen; their summoner icon before the name (initial when no source gave one); the name opens their profile. Filter All / With / Against (each needs 2+ games on that side), sorted by games then most recent, 50 per list. Top tiles: most played with, most faced, best duo (best with-win-rate, 3+ decided games together), each with the player's summoner icon and Solo/Duo rank (only known when they have a towerdive profile; else "Rank unknown"). Only from post-game data (no masked champ-select names). Live. |
| Live game | `/live/<platform>/<Name-TAG>` (built 2026-12-11; live check pending a Riot key). Spectator-v5 lookup through the BullMQ worker, never a lookup page: reached from a profile's **Live game** button or the desktop. **Profile button**: viewing a profile checks whether that player is in a game (cached 60 s in game, 30 s not); in game it becomes a primary "In game · <Champion> · <game clock>" button (Update drops to outline), else a plain "Live game" button. **Page**: a subject card (champion, Riot ID, queue, map · region, game clock, Refresh), then the two teams as lane pairs at `lg`+ (bans in each pair header; roles guessed from Smite and each champion's main role, Summoner's Rift only, footnote says so) and stacked team panels with two-line rows below `lg`. Per player: champion, spells, keystone + secondary tree, Riot ID (links to their profile), Solo/Duo rank, and their stored ranked record on that champion this season (win rate bar + W–L, "Low" under 10 games); no stored record → champion mastery level + points; the subject's row is tinted. Hidden players (no Riot ID in spectator) show the champion only. States: skeleton rows, not in game (auto re-check every 30 s with a countdown), player not found, error. **Navbar** Live game link only when "me" is known (desktop: the League client account; web: none yet), pointing at your own game. **Desktop auto-open** (`towerdive.autoOpenLiveGame` in localStorage, on by default, toggle in the League client popover): on game start (gameflow `InProgress`, also when the app opens mid-game) it opens your live game from Home or your own profile; on any other page a "You're in game" banner offers it instead. |
| Accounts | Discord / Google OAuth. Settings, favourites, followed players. |
| Themes | Default **towerdive** (Catppuccin Mocha) + 16 Runeterra region themes: 14 champion regions (Bandle City, Bilgewater, Demacia, Freljord, Ionia, Ixtal, Noxus, Piltover, Runeterra, Shadow Isles, Shurima, Targon, The Void, Zaun) and 2 lore regions (Blessed Isles, Camavor; auto-match never picks these). A region repaints everything (ground, panels, seams, text, accent, its own win/loss pair), paints its gradient band across the navbar, its gradient + a faint accent motif behind the profile header, and its own corner radius. Picked in **Settings** (`/settings`, web + desktop; reached from the account menu, or a gear button beside Sign in when signed out): swatch cards grouped Default / Champion regions / Lore regions; hover or focus previews on the whole app, a click saves; colours crossfade 200ms (instant under reduced motion). Saved per device until accounts sync it: a cookie on the web (`towerdive.theme`, read server-side so the first paint is themed), localStorage in the desktop app. Settings also holds a Desktop app section (auto-import on lock-in and auto-open live game, both also in the League client menu). Champion auto-match is the next slice (§8); Settings shows it as a "Soon" row. |

### 3.2 Desktop-only

| Feature | Notes |
|---|---|
| LCU connection | Finds the client's port + token from its `lockfile` (install dirs from `RiotClientInstalls.json` + the default dir), else from the `LeagueClientUx.exe` command line. HTTPS + WAMP websocket to 127.0.0.1 only, trusting only Riot's public LCU root cert (bundled `riotgames.pem`, pinned); no blanket cert bypass. Contract: [ARCHITECTURE.md](ARCHITECTURE.md#desktop-lcu). |
| Rune / item-set / summoner-spell import | Import in the champion page's Runes panel header, enabled only in champ select on your locked/hovered champion's page (else a helper line says why). Writes three parts, each reported live in a toast with Retry per failed part: a rune page `towerdive · <Champion> <Role>` (reuses towerdive's page; pages full → overwrites your selected page, and the toast says so), an item set with the same name (replaces only towerdive's set for that champion), and summoner spells (champ select only; Flash keeps its current key). **Auto-import on lock-in** (off by default, toggle in the League client popover, stored locally) uses the assigned position, else the champion's most-played role (the toast says so); no towerdive build → a failure toast, nothing changed. A champ-select banner offers Open build + Import while you're off the locked champion's build page. Web shows none of it. |
| LCU automations | Auto-accept, auto-requeue, auto-hover per role, auto-mute app in game. |
| Champ-select scout | Your personal record vs each enemy champion pick. |
| Post-game debrief | Finished match vs your top Insights win/loss levers. Triggers a server refresh of your matches. |
| Live mini-HUD | Overlay window; content subject to the Riot policy gate (§5). |
| Account auto-link | Desktop silently links the League client's current account to the signed-in towerdive account (no Riot sign-in, no verification flow). |
| Sign-in | System browser OAuth → `towerdive://` deep link; token in Windows Credential Manager. |
| Auto-update | Tauri signed updater from GitHub Releases. Model on BlitzBlock (`src/BlitzBlockUpdate.cs`): check on fresh launch, download + verify, apply silently; a failed check still opens the installed version. Plus in-app: version pill → card with **Check for updates** / **Update now** and status. |
| Installer | Model on BlitzBlock's setup wizard (`src/SetupWizard.cs`, screenshot `docs/images/setup.png`): branded multi-step wizard, per-user install (no admin), Installed Apps entry + Start shortcut, optional desktop shortcut, rerun setup to change options or uninstall, settings kept across updates. A starting point, not a copy. |

## 4. Accounts & identity

- Login: Discord or Google OAuth only. No Riot login, no RSO in v1.
- A towerdive user may be auto-linked to one or more Riot accounts **only** via the desktop app's LCU session. Web never asks users to verify a Riot account.
- Profiles are public Riot data; anyone can view any profile without an account.

## 5. Riot policy gate

Every feature is checked against [Riot General Policies](https://developer.riotgames.com/policies/general) before it ships; disallowed features are **cut or reshaped, not shipped**. Known constraints:

- No MMR/ELO calculators, no alternative ranking systems.
- No game-session info the player couldn't see themselves; no enemy cooldown / ultimate / summoner-spell timers.
- Champ select: non-party ally names are masked in ranked; never de-anonymise them.
- A free tier is required; must show "towerdive isn't endorsed by Riot Games…" disclaimer on site and app.
- LCU is unsupported for third parties: register the product and list every LCU endpoint used in the key application.
- Since 2026-10-06 Riot blocks unapproved memory access; towerdive uses only official API + LCU HTTP, never memory reading.
- LCU discovery fallback reads the `LeagueClientUx.exe` (client UI) **command line** via a Windows WMI `Win32_Process` query (Windows answers; towerdive never opens the process or reads its memory, and never touches the game process).
- LCU endpoints used (keep in step with `ALLOWLIST` in `apps/desktop/src-tauri/src/lcu/http.rs`; list them all in the key application): `GET /lol-gameflow/v1/gameflow-phase`, `GET /lol-champ-select/v1/session`, `GET /lol-summoner/v1/current-summoner`, `GET /riotclient/region-locale`, `GET /lol-perks/v1/pages`, `GET /lol-perks/v1/currentpage`, `GET /lol-perks/v1/inventory`, `GET /lol-item-sets/v1/item-sets/{summonerId}/sets`; build import writes: `POST /lol-perks/v1/pages`, `DELETE /lol-perks/v1/pages/{id}`, `PUT /lol-perks/v1/currentpage`, `PUT /lol-item-sets/v1/item-sets/{summonerId}/sets`, `PATCH /lol-champ-select/v1/session/my-selection` (spells only); WAMP subscriptions `OnJsonApiEvent` for the first three.
- Live game policy check (2026-12-11): shows only what the game itself shows every player at loading screen (Riot IDs unless hidden, champions, spells, keystone + secondary tree, bans, game time) plus each player's official Riot rank, champion mastery and towerdive's stored record of their own public ranked games. Cut: MMR / average team rank, win prediction, player scores or ratings, smurf / tilt / one-trick tags, premade detection and every spell or cooldown timer. Players the spectator payload hides stay hidden (champion only; never looked up another way).
- Build import policy check: OK. Same feature class as Blitz/u.gg/op.gg apps; it writes only the player's own rune pages, item sets and own champ-select spells, only on the player's click or their opt-in auto-import (off by default); it never hovers/locks/bans a champion, never reads other players' champ-select data, and never touches the game process.

| Feature | Status |
|---|---|
| Mini-HUD objective timers + CS diff | **Verify** before shipping |
| Champ-select scout (enemy champion picks only) | Expected OK |
| Encounters in champ select | Not allowed (masked names) — post-game only |
| Encounters (profile tab) | OK: own post-game records with/against other players; no rating |
| Tier list tiers (champion, own formula) | OK: a champion tier from aggregate win/pick/ban rates, not a player rating |
| You column / your record vs a champion | OK: the player's own post-game facts next to champion averages; no rating or comparison with other players |
| Champion, item, rune and shard win rates (per champion, per buy slot, per patch, all champions; item/rune/shard pages) | OK: aggregate public post-game stats, same as every stats site; no per-player data, rating or comparison between players |
| Universal search profile suggestions | OK: lists only Riot IDs already looked up on towerdive (PoC private deploy); shows the player's own rank and season record, no ordering by rating or comparison between players |
| Header summary line | OK: own post-game facts only (role share, streak, own best champion); no rank, placement, score or comparison with other players |
| Season card (Insights) | OK: own Solo/Duo rank, W/L, peak seen by towerdive, movement since tracking started, last season's rank; no MMR, LP prediction or comparison with other players |
| Live game page + profile in-game button | OK: loading-screen info, official rank, mastery and own stored records per player; no MMR, team average, prediction, score, tags, premade detection or timers; hidden players stay hidden |
| Per-game performance placement (MVP, 1st–10th) | Expected OK (post-game only, like op.gg / u.gg); **verify** it isn't read as an alternative ranking system |
| Rune/item import, auto-accept/requeue/hover | Expected OK; list endpoints in application |
| Product name "towerdive" | Generic slang, no Riot IP. Renamed from "facecheck" (taken by Convex Apps' Overwolf LoL app). towerdive.gg free, towerdive.com parked (2009) |

## 6. Data

- **Riot API** (server only): account-v1, summoner-v4, league-v4, match-v5 (+ timeline at ingest), spectator-v5, champion-mastery-v4. Data Dragon / CommunityDragon for static assets.
- **Storage policy: derived rows only.** Full match JSON / timelines are not kept. At ingest, the worker derives every value Insights/Encounters/builds need (incl. timeline-derived values: CS/gold @10, first dragon/tower, lane opponent) and discards the raw payload. Adding a new metric later means re-fetching affected matches.
- **Refresh:** on profile view (rate-limited per profile), and pushed by the desktop app after each game.
- Rate limiting: per-region token buckets in the worker; all Riot calls go through BullMQ.

## 7. Success criteria (PoC done)

1. Search any Riot ID in any region → profile + history renders on web and desktop.
2. Champion page shows the amalgamated build from all build sources; desktop imports it into the client in one click.
3. Tier list + matchup pages render per role/patch.
4. Insights + Encounters render for a profile with ≥ 20 stored matches.
5. Desktop: auto-accept, requeue, hover, scout, debrief work against a live client.
6. Release flow: push to `release` → CI green → server redeploys; desktop version bump → GitHub Release → existing install auto-updates.

## 8. Open items

- Riot policy check on mini-HUD timers (§5).
- **Per-matchup build adjustments** (vs page "Build adjustments", Soon): needs per-opponent item/rune data no PoC source gives.
- **Live game** (§3.1): *built* against a hand-built spectator fixture; check against a real game once the Riot key is in (spectator has no PoC scrape source). Its Settings row (auto-open) lands with the Settings page.
- Apply for Riot **personal** API key now; production key at public launch.
- Next slice: **auto-match theme to current champion** (desktop, behind an off-by-default setting, like BlitzBlock's "Auto-match champion region"). When on, the theme switches to the region of the champion you hover/lock in champ select (LCU), holds through loading screen and game, then fades back to your own theme after the game, in lobby or on a dodge. Settings' "Match champion region" row ("Soon" today) becomes a live toggle with an `Auto · <Region>` badge. Champion → region: Riot Universe faction data first, a hand-checked static map in the repo as the fallback; unaffiliated champions map to Runeterra. Region themes + Settings (`feat/auto-match-theme`) are built.
- **Desktop foundation slices** (§7 #1, #2). Each slice runs in its own session and worktree off `main`. Decisions already made: lockfile from install paths, then the client UX process's command line via WMI; trust only Riot's pinned root cert on 127.0.0.1; a full rune page list overwrites the selected page; auto-import on lock-in is off by default and uses the assigned role; Import works only in champ select; while connected, the client account is "me" and home is your own profile; import results show only in a toast.
  - **A. Rust LCU core** (`src-tauri`): lockfile, pinned TLS, WAMP events, Tauri commands/events. *merged*.
  - **B. Build → LCU mapping**: *merged* with E (`packages/ui/src/client/import-map.ts`). Turns the amalgamated build into a rune page, item set and summoner spell payloads, named "towerdive · {Champ} {Role}".
  - **C. Desktop shell**: *merged*. `apps/desktop/src`: a shared browser-safe fetch module (web server functions wrap it; the api gets CORS for the Tauri origin), the shared routes from `packages/ui`, and the Riot disclaimer.
  - **D. LCU UI**: *merged* (status button, account dot, popover; champ-select banner, Import and toasts came with E). Covers the account-button status, the champ select banner, Import in the Runes panel, toasts, the auto-import toggle and the "You" tag.
  - **E. Import writes + auto-import on lock-in**: *merged* (slice 3: Import in the Runes header, champ-select banner, toast, auto-import on lock-in); live check in a real champ select still pending.
  - Not desktop: Live game page *built* (see above); OAuth accounts + favourites in progress.
- v2: AI insights (Claude Haiku-class, cached), Riot crawler replacing scrapers, premium tier, macOS, code signing (Azure Trusted Signing) before public launch.
