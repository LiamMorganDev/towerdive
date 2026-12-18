# Profile sources (PoC scrapers + Riot primary)

> Research spike, probed 2026-12-09 (live patch 16.24, season id 26 on u.gg). PoC only; SPEC §2 rules apply: each site is one `ProfileSource` adapter, private deploy only, switched off before any production-key application or public launch. The Riot API is primary for profiles (slice 6; scrapers fill its gaps, and answer alone when Riot is down or no key is set): see [DATA_SOURCES.md](DATA_SOURCES.md).
> Undocumented internal endpoints. They can change without notice; adapters validate every response with Zod and fail loud.
> Fixtures (`apps/worker/src/profiles/fixtures/`) are trimmed real responses for a public pro account; every other player's Riot ID and puuid is replaced (`Player N#ANON`, `puuid-N`) and op.gg's pro-player bio is stripped.

Every site keys champions by Riot numeric id (op.gg and u.gg also items, runes and spells). The worker maps champion `key` → Data Dragon id/name (`champion.json`) at ingest.

## Region codes

| towerdive `Platform` | URL slug (web, op.gg) | u.gg `regionId` | Riot host | Riot regional route |
|---|---|---|---|---|
| EUW1 | euw | euw1 | euw1 | europe |
| EUN1 | eune | eun1 | eun1 | europe |
| TR1 | tr | tr1 | tr1 | europe |
| RU | ru | ru | ru | europe |
| ME1 | me | me1 | me1 | europe |
| NA1 | na | na1 | na1 | americas |
| BR1 | br | br1 | br1 | americas |
| LA1 | lan | la1 | la1 | americas |
| LA2 | las | la2 | la2 | americas |
| KR | kr | kr | kr | asia |
| JP1 | jp | jp1 | jp1 | asia |
| OC1 | oce | oc1 | oc1 | sea |
| SG2 | sg | sg2 | sg2 | sea |
| TW2 | tw | tw2 | tw2 | sea |
| VN2 | vn | vn2 | vn2 | sea |

## op.gg

No auth, `lol-api-summoner.op.gg` (nginx/CloudFront), plain GETs, JSON. `{region}` = lower-case slug above.

1. **Summoner lookup:** `GET /api/v3/{region}/summoners?riot_id={gameName}%23{tagLine}&hl=en_US` → `data[0]`: `summoner_id` (op.gg's key for every other call), `puuid`, `game_name`, `tagline`, `level`, `profile_image_url` (`…/profileIcon{iconId}.jpg`), `updated_at` / `renewable_at` (op.gg's own refresh), `solo_tier_info`. Empty `data` = unknown player.
2. **Summary:** `GET /api/{region}/summoners/{summoner_id}/summary?hl=en_US` → `data.summoner` + `league_stats[]` (`game_type` `SOLORANKED` → `rank` / `FLEXRANKED` → `flexRank`; `tier_info { tier, division 1–4, lp }`, `win`, `lose`) + `most_champions.champion_stats[]` (season ranked, `{ id: championKey, play, win, lose, kill, death, assist, … }`, top 10, **no role**).
3. **Games:** `GET /api/{region}/summoners/{summoner_id}/games?limit=20&game_type=total&hl=en_US` (~40 KB per game; `total` mixes in every queue — the adapter keeps the 15 5v5 PvP queues in `queueById` with 10 participants and drops Arena, Co-op vs AI, Custom, Tutorial and TFT; `game_type=soloranked` etc. filter server-side). `limit` above 20 answers 422. Page back with `&ended_at={meta.last_game_created_at}` (probed 2026-12-16: 100+ games deep; the first page can be short, e.g. 3, with full pages after it, so only an empty or already-seen page ends the list). The adapter pages until it has the refresh's `depth` games.
   Each game: `id` (opaque hash, **not** the Riot match id), `created_at` (= game **end**: Riot `gameCreation` + duration, second precision), `queue_id`, `meta_version` (patch), `game_length_second`, `is_remake`, `teams[] { key BLUE|RED, game_stat { is_win, dragon_first, … } }`, and **all 10 `participants[]`**: `summoner { puuid, game_name, tagline, profile_image_url }` (icon id parsed from `…/profileIcon{id}.jpg`), `champion_id`, `team_key`, `position` (`TOP JUNGLE MID ADC SUPPORT`; optional/null on non-SR modes, where the adapter sets `role: null` and `firstDragon: null`), `items[6]`, `trinket_item`, `spells[2]`, `rune`, `stats { kill, death, assist, minion_kill, neutral_minion_kill, gold_earned, total_damage_dealt_to_champions, vision_score, result WIN|LOSE, op_score, op_score_rank }`.
4. **Game detail:** `GET /api/{region}/games/{id}?created_at={created_at}&hl=en_US` → same shape as one games entry (not needed: the list already carries every participant).
5. **Renewal:** `POST /api/{region}/summoners/{summoner_id}/renewal` makes op.gg re-pull from Riot. Answers `200 { data: { finish: false, delay } }` while working (POST again after `delay` ms) and `202 { message: "Already renewed.", renewable_at }` once fresh or on its 2 min cooldown. Called only on the **Update** button (decided 2026-12-09); a failed renewal still reads op.gg's last copy.

## u.gg

No auth, one GraphQL endpoint `POST https://u.gg/api` (send `origin`/`referer: https://u.gg`). Introspection of single types works (`{ __type(name: "Match") { fields { name } } }`); the profile pages themselves are behind Cloudflare (403), the API is not. Args are always `regionId` + `riotUserName` + `riotTagLine`. One aliased request fetches the whole profile (`profileQuery` in `profiles/ugg.ts`):

| Alias | Field | Gives |
|---|---|---|
| `info` | `profileInitSimple` | `playerInfo { iconId, summonerLevel, riotUserName, riotTagLine }` (`puuidV4` comes back empty). Error `player_info_not_found` = unknown player |
| `ranks` | `fetchProfileRanks(seasonId)` | `rankScores[] { queueType ranked_solo_5x5, tier "diamond", rank "I", lp, wins, losses, lastUpdatedAt (unix s) }`; empty slots have `queueType: ""` |
| `matches` | `fetchPlayerMatchSummaries(seasonIds, page)` (its `queueType` filter is ignored; the adapter matches case-insensitively across all 5v5 PvP queues: `ranked_solo_5x5`, `ranked_flex_sr`, `normal_draft_5x5`, `normal_blind_5x5` (unverified), `swiftplay`, `quickplay`/`normal_quickplay`, `clash`, `howling_abyss_aram`/`aram`, `aram_clash`, `arurf`, `one_for_all`, `ultbook`/`ult_spellbook`/`ultimate_spellbook`, `urf`, `brawl`, `aram_mayhem`; non-SR queues store `role: null` and `firstDragon: null`) | 20 per page (`page: 2, 3…` page back, probed 2026-12-16; a short page is the last; the adapter pages until the refresh's `depth`): `matchId` (= Riot `gameId`; Riot match id is `{PLATFORM}_{matchId}`), `matchCreationTime` (ms, = Riot `gameCreation`), `matchDuration` (s), `version` `"16_20"`, `win`, the player's `championId role kills deaths assists cs jungleCs damage gold visionScore items[7]`, and `teamA/teamB[] { riotUserName, riotTagLine, championId, role, teamId }` (no stats for the other 9) |
| `history` | `getHistoricRanks` | Final rank per past season: `{ season, queueId, tier "MASTER", rank "I", lp }` (apex tiers still say `"I"`; very old seasons have `lp: null`). The adapter keeps `season = current − 1`: `queueId 420` → `lastSeasonRank`, `440` → `lastSeasonFlexRank`; none = unranked last season |
| `top_420`, `mid_440`, … | `fetchPlayerStatistics(queueType: [q], role, seasonId)`, one alias per role × ranked queue (420 Solo/Duo, 440 Flex, 710 Ranked 5s) | `basicChampionPerformances[]` per role: **season totals** (probed 2026-12-14 by introspecting `BasicChampionPerformance` + a real request) `championId totalMatches wins kills deaths assists cs damage gold doubleKills tripleKills quadraKills pentaKills` (all nullable Int; any null → the row's `stats: null`). Also there, unused: `damageTaken firstPlace lpAvg maxDeaths maxKills totalPlacement matchupStats`. **No game time**, so u.gg rows carry `seconds: null` (no CS/min). Queue 710 answers (empty for the probed account). Role 7 = all roles |

Role ids: 1 jungle, 2 support, 3 adc, 4 top, 5 mid (same as builds). Season id 26 = 2026.

**Match detail:** `match(matchId, version, …)` → `winningTeam` (100/200), `historicalData { postGameData[10] { riotUserName, riotTagLine, championId, teamId, role, kills, deaths, assists, cs, jungleCs, damage, gold, visionScore, items[7] }, teamOneOverview/teamTwoOverview { dragonKills, … } }`. Batched with aliases (`m0: match(…) m1: match(…)`), ~1.2 s per match server-side (20 in one request ≈ 24 s, close to the 30 s timeout): the adapter sends batches of 10 side by side (50 matches ≈ 13 s, probed 2026-12-16); a failed batch only loses its games. It only asks for matches the store doesn't already have (a full refresh asks for all).

**Renewal:** `updatePlayerProfile(…) { success }` (a query, not a mutation) on the Update button only, before the profile query.

Other fields seen, not used: `fetchPlayerLpTimeline(patchVersion)` (per-patch LP track; sparse and inconsistent when probed 2026-12-09), `getPlayerMatchupStats`, `playerProfileSuggestions` (search autocomplete).

## Blitz

> Probed 2026-12-10. No auth, `https://lol.v2.iesdev.com` (send `origin: https://blitz.gg`). `{PLATFORM}` = Riot platform (`KR`, `EUW1`); gameName/tagLine URL-encoded path segments.

1. **Account:** `GET /riot_account/lol/{PLATFORM}/{gameName}/{tagLine}` → `account { puuid, game_name, tag_line }`, `league_lol[] { queue_type RANKED_SOLO_5x5 | RANKED_FLEX_SR, tier, rank, league_points, wins, losses }` (both read: `rank`, `flexRank`), `summoner { profile_icon_id, summoner_level }`. 404 = unknown.
2. **Match ids:** `GET /lol/match_list/…` not used (ids carry no detail or time, so the merge could not use them).
3. **Champion pool:** `GET /lol/player_champion_aggregate/{PLATFORM}/{gameName}/{tagLine}/{queue}` for 420, 440 and 710 (Ranked 5s) → per champion + role: `champion_id`, `role`, `queue_id`, `riot_season_id`, `game_count`, `wins` and **season totals** (probed 2026-12-14): `kills deaths assists minions_killed_total minions_killed_neutral` (CS = both), `damage_to_champions`, `gold_earned`, `double_kills … penta_kills`, `game_duration` (summed seconds → CS/min). Any stat field missing → `stats: null`. Newest `riot_season_id` only. Many more fields (lane-end diffs, wards, damage split) unused.

**Ranked 5s queue id = 710** (not in Riot's `queues.json`): CommunityDragon's client `queues.json` lists `710 "Ranked 5s"` (Summoner's Rift, draft pick), and a real Blitz aggregate row carries `queue_id: 710` for match `KR_8274373808` (2026-06). u.gg and op.gg queue names for it in match lists are unknown, so their 5s games are skipped there; Riot match-v5 / op.gg `queue_id` 710 is kept.

**puuid is Blitz's own** (Riot encrypts puuids per API key): never compare it with op.gg's or Riot's.

## deeplol

> Probed 2026-12-10. `https://b2c-api-cdn.deeplol.gg`, OpenAPI at `/openapi.json`. `platform_id` = Riot platform (`KR`, `EUW1`, `NA1` …).

1. **Summoner:** `GET /summoner/summoner?platform_id=&riot_id_name=&riot_id_tag_line=` → `summoner_basic_info_dict { puu_id, summoner_id, level, profile_id, … }`. puuid is deeplol's own (see Blitz). 404 = unknown.
2. **Rank:** `GET /summoner/summoner-realtime?summoner_id=&puu_id=` → `season_tier_info_dict.ranked_solo_5x5`. 404 = no opinion (not unranked).
3. **Matches:** `GET /match/matches?puu_id=&queue_type=ALL&champion_id=0&offset=0&count=20&only_list=0&last_updated_at=0` (always 20: deeper pages unverified, and Riot re-fetches deeplol's games anyway) → `match_json_list[]` with each game's 10 players inline (so no `POST /match/match`). Keeps 5v5 PvP queues in `queueById` with 10 participants (setting `role: null` on non-SR queues where `position` may be absent/empty) and drops non-5v5/non-PvP queues (Arena, Co-op vs AI, etc.). Empty until deeplol has loaded the player's games.
4. Not used: `/summoner/champion-stat` (large; u.gg / Blitz give the pool), `/match/refresh-matches`, `/match/check-refresh`.

## xdx.gg

> Probed 2026-12-10. lolalytics' profile site (its Tier List links to lolalytics). Pages are behind a Cloudflare challenge; the API `https://p1.xdx.gg` is not.

1. **Profile:** `GET /rid/1/{slug}`, slug = `{gamename}-{tagline}` lower-case, spaces removed (`hideonbush-kr1`) → `name "Hide on bush#KR1"`, `region`, `level`, `icon`, `puuid` (xdx's own), `solo-tier/-division/-lp/-wins/-losses` (strings), `flex-*`, `modified-ranks`/`modified-matches` (unix s), and `matches[]` = up to ~400 `[gameId, championId, queueId, gameCreation (unix s)]`. Riot match id = `{PLATFORM}_{gameId}`. Used only as `matchRefs` (never creates a match; no champion pool).
2. **Stats:** `GET /statssingle/1/{puuid}/` not used (returned `[]` outside the browser when probed, not decoded).
3. Freshness: `modified-matches` can be weeks old; xdx refreshes when a page is viewed.

## Porofessor (not a source)

> Probed 2026-12-11. Reference site only (live-game scouting UI); **no adapter**.

- Only the homepage answers a plain GET (200). Every data URL is a Cloudflare managed challenge (`403 Just a moment…`) outside a browser: `/live/{region}/{name}-{tag}`, `/pregame/{region}/…`, `/partial/…` (the server-rendered HTML fragments its JS `fetch`es), and its profile backend League of Graphs (`leagueofgraphs.com/summoner/{region}/{name}-{tag}`).
- No JSON API: bundles (`/dist/*.js`) only call same-origin `/partial/…`; `cdn2.porofessor.gg` serves static assets.
- Its unique data is the live game (current-game players), which belongs to the Live game feature (Riot spectator-v5), not profiles. Getting past the challenge would need a headless browser, so it is left out. Revisit only if an unchallenged endpoint turns up.

## Riot API (gap-fill, `packages/riot`)

The worker uses `RIOT_API_KEY` server-side for normal-priority profile requests. Without a key, profiles rely on the enabled scrapers. With `SCRAPERS_ENABLED=false`, a key is required for refreshes. A missing Riot account or summoner (404) then means player not found. An unavailable account or summoner lookup fails the refresh before fetching matches, so BullMQ can retry. A failed league lookup keeps the stored rank if no source answers for the queue. A successful lookup without a queue entry clears that rank.

**Every Riot call uses a puuid from our own key's account-v1 lookup**, never a scraped one: Riot encrypts puuids per API key, so op.gg's gets `400 Exception decrypting` from our key (seen 2026-12-13). The live check maps your own Riot-key puuid back to the stored one only to find your stored record.

| Need | Endpoint | Host |
|---|---|---|
| puuid + canonical Riot ID | `account-v1 /riot/account/v1/accounts/by-riot-id/{gameName}/{tagLine}` | regional; account-v1 has no `sea` cluster, so the SEA platforms (OC1, SG2, TW2, VN2) call `asia` (`accountRoute` in `packages/riot`; identical data per cluster) |
| level, icon (always) | `summoner-v4 /lol/summoner/v4/summoners/by-puuid/{puuid}` | platform |
| rank, Solo/Duo + Flex (always; no entry = unranked = `null`) | `league-v4 /lol/league/v4/entries/by-puuid/{puuid}` | platform |
| recent match ids | `match-v5 /lol/match/v5/matches/by-puuid/{puuid}/ids`: fetches `{ type: 'ranked', count }` + unfiltered `{ count }` in parallel, `count` = the refresh's depth (20 recent, 100 deep; Riot's max), deduped newest-first so ARAM-heavy history never starves SR analytics; only ids no scraper detailed and not stored are fetched. A failed list keeps the other | regional |
| match | `match-v5 /lol/match/v5/matches/{matchId}` → `info.participants[10]` (incl. `summoner1Id`, `summoner2Id`, `perks.styles`, shards), `info.teams[].objectives.dragon.first` (keeps 5v5 PvP queues in `queueById` with 10 players; non-SR queues set `role: null` and `firstDragon: null`). Also for stored Riot-id games that lack spells/runes or timeline fields (backfill). One game failing skips only that game | regional |
| timeline | `match-v5 /lol/match/v5/matches/{matchId}/timeline`: skill order, item purchases, gold / CS / XP @15, lane opponent (`crawl/timeline.ts`). Summoner's Rift games only; a failed timeline keeps the match without these fields | regional |

**Per-refresh budget** (`profiles/riot.ts`): `count` ids per list (≤ 100); match detail for every new id plus up to `BACKFILL` = 10 stored games (backfill first); timelines for at most `TIMELINES` = 20 games, backfill games first, then new games newest first. Games a scraper listed with a Riot id are not fetched as new games (they keep the scraper's copy); a timeline backfill can still re-fetch one. Crawler calls stay on the low-priority lane. A **light** (live-triggered) refresh fetches no backfill and no timelines: ids + new games' details only (decided 2026-12-17: ten full ones per found game used to fill the regional host's 100 / 2 min and stall live checks and profile pages). It stays on the normal lane (decided 2026-12-18: the live page's ranks and win rates are the top-priority lookup); the games it stores without timelines come back through a later normal refresh's backfill.

**Stored puuid and aliases** (`merge.ts`, `saveProfile`): the account puuid is Riot's whenever Riot answers, else op.gg's (Riot down). When op.gg's differs from Riot's, it is an alias: `saveProfile` moves rows stored under it (`match_participants`, `rank_history`, `squad_members`, `favourites`) to the account puuid and drops the alias's `riot_accounts` row. Skipped when the alias's stored account has another platform or Riot ID (a different player). Not moved: desktop LCU links (`user_riot_links*`) and `crawl_players`. Riot down → op.gg's puuid until the next Riot refresh moves the rows back. Without an op.gg response, a stored account under a different puuid can still move if Riot lists one of its stored Riot match IDs. An op.gg-only ID or a game outside the requested history window cannot establish that link. Crawled matches stay prune-protected because the owner's participant rows carry the account's puuid.
| live game (Live game page + profile button; `404` = not in game) | `spectator-v5 /lol/spectator/v5/active-games/by-summoner/{puuid}` | platform |
| champion mastery (live game, only players with no stored record on that champion; `404` = none) | `champion-mastery-v4 /lol/champion-mastery/v4/champion-masteries/by-puuid/{puuid}/by-champion/{championKey}` | platform |

Limits (personal key): 20 req/s and 100 req/2 min per platform/region; `429` carries `Retry-After`. The client waits on both buckets per routing host.

The Riot fixture (`fixtures/riot-match.json`) is **hand-built** to the documented match-v5 shape (no key during the spike), from the same game as the scraped fixtures. The spectator fixture (`apps/worker/src/live/fixtures/active-game.json`) is hand-built the same way, with anonymised players.

## Merge (field by field)

Priority on ties: Riot, op.gg, u.gg, Blitz, deeplol, xdx. Riot's value wins every field it has (`profiles/merge.ts`); scrapers fill what Riot lacks, and are the whole answer when Riot is down. Exception: a game stored with Riot detail (owner row `source` riot) is not rewritten by a scraper copy unless Riot returned it this refresh; the owner's role from it still feeds the champion pool.

| Field | Winner | Fallback | Why |
|---|---|---|---|
| puuid | Riot account-v1 (our key) | op.gg (Riot down; also an alias when it differs, see "Stored puuid and aliases" under [Riot API](#riot-api-gap-fill-packagesriot)) | u.gg returns none; Blitz, deeplol, xdx send `puuid: null` (their own puuids are never stored or compared). Required (no Riot and no op.gg = refresh fails) |
| Riot ID casing, level, icon | Riot ID: top-priority source (Riot → op.gg → u.gg → Blitz → deeplol → xdx). Level, icon: first non-null in that order | — | |
| Rank (Solo/Duo `rank`, Flex `flexRank`, picked per queue; no source gives a Ranked 5s rank) | Riot league-v4 when its call answered (no entry = unranked = `null`) | Most games played (`wins + losses`) among op.gg, u.gg, Blitz, deeplol; ties by priority. xdx only when nobody else has an opinion. An explicit unranked from another source beats xdx. deeplol 404 = no opinion. Used when Riot's call failed | Riot is current; scrapers' snapshots can be a split old (xdx's especially) |
| Last season's final rank | u.gg `getHistoricRanks` | Keep the stored rank per queue. Hide Last season when it is missing | op.gg `summary.previous_seasons[]` has the same data but its `season_id`s (31, 29, 27…) don't map to years |
| Season champion pool | **per ranked queue** (Solo/Duo, Flex, Ranked 5s): Blitz (per role, totals + game time), else u.gg (per role, totals, no game time) | op.gg `most_champions` (Solo/Duo only, games/wins only; role = most-played SR role for that champion in stored matches; null-role non-SR games are skipped); deeplol and xdx have none | If no source supplies a pool, `saveProfile` derives one after writing matches. It counts games and wins by champion, role and queue for the current season (Solo/Duo and Flex, excluding remakes and unknown roles). Only the owner’s stored participant rows with `source = 'riot'` count. Derived rows have `stats: null`. When detailed stats are missing, the UI shows "—". Blitz first since 2026-12-14 because only it gives game time (CS/min). Rows stored before then read as Solo/Duo with `stats: null` |
| Match list | Riot's match ids (ranked + all) first, plus the union of all sources, deduped on start time (±60 s; op.gg `created_at − duration` = Riot `gameCreation` to the second) | Riot ids no scraper detailed and not stored, plus deeplol's games (no puuids, no vision), are fetched from match-v5; scrapers' lists alone when Riot's call fails | Sources update at different times. All 5v5 PvP queues (`queueById`: SR 400 420 430 440 480 490 700 710 + ARAM 450, ARAM Clash 720, ARURF 900, One for All 1020, Ultimate Spellbook 1400, URF 1900, Brawl 2300, ARAM Mayhem 2400; 10 players; Arena/Co-op/Custom/Tutorial/TFT dropped). Non-SR 5v5 queues skip role inference (`role: null` for all 10 participants) and store `firstDragon: null` |
| Match id | Riot (`KR_…`) from u.gg / Riot / deeplol; xdx refs (below) | `opgg:{hash}` when only op.gg has it; replaced once a Riot id turns up (from a profile or the crawler; same platform, start ±60 s, a shared Riot ID) | op.gg ids are opaque |
| Match refs (xdx) | never create a match; a ref within ±60 s of a detailed game gives that game its Riot id | — | xdx lists ids without detail |
| 10-player detail (base copy) | Riot's copy when it has the game; else the highest-priority source's copy; a copy with puuids (Riot, op.gg) wins over the rest | — | u.gg and deeplol details have no puuids; deeplol's also has vision 0, so it is base only when it is the sole source |
| Timeline fields (skill order, item purchases, gold / CS / XP @15, lane opponent; full perks and shards) | Riot timeline + match-v5, Summoner's Rift games within the `TIMELINES` budget (see Riot API) | `null`: no scraper exposes them | Stored as the row's crawler columns, `source` riot (`crawl/timeline.ts`, same as the crawler) |
| Summoner spells, keystone, secondary tree (per participant) | the base copy's, else any other copy of the game that has them (same team + champion) | `null` (u.gg, Blitz, deeplol and xdx don't expose them). Stored games without them (before 2026-12-16) are backfilled from match-v5: each refresh re-fetches up to `BACKFILL` (10) of them, newest first, skipping ones a scraper just returned with runes (`kitBackfill` in `profiles/refresh.ts`, `riotGapFill` in `profiles/riot.ts`); recent games refill from op.gg on their own | op.gg `spells[2]` + `rune { primary_rune_id, secondary_page_id }`; Riot `summoner1Id/2Id` + `perks.styles[0].selections[0].perk`, `perks.styles[1].style` |
| First dragon | Riot / op.gg (SR only) | u.gg when only one team took any; `null` on non-SR modes or when unknown | u.gg only has dragon counts; non-SR maps have no drakes |
| Placement (1–10, MVP, VALOR) | **towerdive's own score** from the 10 players' stats | — | op.gg `op_score_rank` / u.gg scores are theirs; never copied |
| Session game, main role, win levers | computed from stored matches on read | — | derived ([ARCHITECTURE.md](ARCHITECTURE.md#core-tables-sketch)) |

## Riot policy check (SPEC §5)

| Field | Check |
|---|---|
| Rank, LP, W/L, level, icon, Riot ID | Public profile data, shown by every stats site. OK |
| Match history + 10-player post-game stats | Post-game only. OK |
| Placement 1st–10th / MVP / VALOR | Own post-game score; **verify** it isn't read as an alternative ranking system (already an open §5 item). Not op.gg/u.gg's proprietary score |
| Season champion pool, main role | Aggregates of public post-game data. OK |
| Champions tab | The player's own per-champion season stats per ranked queue (Solo/Duo, Flex, Ranked 5s): games, W/L, KDA, CS, CS/min, damage, gold, multikills. Totals from the sources, averages derived in the UI; no score, rating or comparison with other players. OK |
| Win levers (Insights) | The player's own post-game rows only (deaths, first dragon, side, champion, role, session, duration, lane opponent); a win rate per subset, no score, rating or comparison with other players. Not an alternative ranking. OK |
| Side split (Insights) | Player's own games: win rate on blue vs red side (`participant.team` + `winning_team`). Post-game only; no score, rating or comparison with other players. OK |
| Lane matchups (Insights) | Player's own record vs lane opponent champions faced 3+ times (opponent = same role, other team, post-game). Champions, not players; no rating or ranking of anyone. OK |
| Habits & form (Insights) | Player's own results only: current/longest streaks, win rate by game number in a session, and by local time of day (bucketed in the viewer's browser from stored start times). Post-game only; no live-session data, no score. OK |
| Win conditions (Insights) | Player's own games only: average deaths, KDA, CS/min, game length and first-drake share in their wins vs their losses. Post-game only; plain averages, no score, rating or comparison with other players. OK |
| Champions & roles (Insights) | Player's own last 100 stored games, all Summoner's Rift queues: games and win rate per role and per champion within a role. Their own record, not a tier list or ranking of champions or players. OK |
| Player summary line (header) | Built only from the facts above: role share, current streak (3+), and one champion-pool fact: OTP / two-trick share, a champion picked up this patch, the champion with the player's own best win rate (10+ games and 15%+ of their games; season pool, else stored games), or pool size. Plain facts about their own games ("Jungle main on a 5-win streak, best on Udyr", "Top main, Irelia OTP"); never rank, LP, placement/MVP/VALOR, a score or a comparison with other players. Not a rating or alternative ranking. OK |
| Season card (Insights) | Player's own rank per ranked queue (Solo/Duo or Flex, switcher): current rank + LP, season W/L and win rate, peak rank seen by towerdive this season, rank/LP movement since tracking started (Riot's own ladder: divisions 100 LP apart), last season's final rank. All from public rank data and towerdive's own snapshots of it. No MMR, no LP gain/loss prediction, no promotion odds, no comparison with or ranking against other players. Not an alternative ranking. OK |
| Patch drift (Insights) | Player's own games grouped by `matches.patch`: games, win rate and KDA per patch. Post-game only; no score, rating or comparison with other players. OK |
| Scraped data | PoC/private deploy only; never in the production-key application (SPEC §2) |
| Personal data (UK GDPR) | Store derived rows only; other players' names are kept only as part of the match they played; deletion = delete `profiles` row + that puuid's participant rows |

## Storage and retention

Derived rows only (`packages/db/src/schema.ts`): `riot_accounts` (header, Solo/Duo + Flex rank, last season's rank per queue, season pool), `matches`, `match_participants` (10 per match, with towerdive's placement), `rank_history` (Solo/Duo and Flex snapshots for the season card, one series per `queue`: one row per refresh whose rank or W/L differs from the last row, decided 2026-12-09). No raw payloads. Retention: **current + previous season** (decided 2026-12-09) — every save deletes matches and rank snapshots whose `season` (patch major) is older than the newest stored season − 1. Deleting a player also deletes their `rank_history` rows (keyed by puuid, no FK).

## Refresh

BullMQ queue `profiles` (worker limiter 1 job / 2 s), job id per player so repeats dedupe. Each job carries `history` (decided 2026-12-16): **recent** = each source's newest page (20 games); **deep** = page back `HISTORY_GAMES` (100, the profile's read window) on op.gg, u.gg and Riot; **full** = deep + renewals + every game's detail fetched again even if stored (the save overwrites it). `GET /profiles/:platform/:riotId` queues one when the profile is missing (deep) or older than 15 min (recent); `POST …/refresh` (Update button) queues a deep one with renewals, 429 within 2 min of the last refresh; live-game and squad refreshes are recent. Live-game ones are also **light** (`light: true` on the job): no backfill, no timelines (see Riot API budget), added `lifo` so they run before other waiting profile jobs; scrapers still renew. A user request (view, Update, squad, full) replaces a light job that is still waiting, so it gets the full refresh; a running light job finishes first and the request is dropped, like the full refresh below. `POST /admin/profiles/:platform/:riotId/full-refresh` (admins, no cooldown, audited as `profile.full_refresh`) queues a full one, replacing a waiting job (a running one finishes first and the full request is dropped). A player no source knows fails without retry (`not found`); the api reports it for 2 min.
