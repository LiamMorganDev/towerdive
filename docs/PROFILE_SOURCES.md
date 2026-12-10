# Profile sources (PoC scrapers + Riot gap-fill)

> Research spike, probed 2026-12-09 (live patch 16.24, season id 26 on u.gg). PoC only; SPEC §2 rules apply: each site is one `ProfileSource` adapter, private deploy only, fully replaced by the Riot API before public launch.
> Undocumented internal endpoints. They can change without notice; adapters validate every response with Zod and fail loud.
> Fixtures (`apps/worker/src/profiles/fixtures/`) are trimmed real responses for a public pro account; every other player's Riot ID and puuid is replaced (`Player N#ANON`, `puuid-N`) and op.gg's pro-player bio is stripped.

Both sites key champions, items, runes and spells by Riot numeric ids. The worker maps champion `key` → Data Dragon id/name (`champion.json`) at ingest.

## Region codes

| towerdive `Platform` | URL slug (web, op.gg) | u.gg `regionId` | Riot host | Riot regional route |
|---|---|---|---|---|
| EUW1 | euw | euw1 | euw1 | europe |
| EUN1 | eune | eun1 | eun1 | europe |
| TR1 | tr | tr1 | tr1 | europe |
| RU | ru | ru | ru | europe |
| NA1 | na | na1 | na1 | americas |
| BR1 | br | br1 | br1 | americas |
| LA1 | lan | la1 | la1 | americas |
| LA2 | las | la2 | la2 | americas |
| KR | kr | kr | kr | asia |
| JP1 | jp | jp1 | jp1 | asia |
| OC1 | oce | oc1 | oc1 | sea |

## op.gg

No auth, `lol-api-summoner.op.gg` (nginx/CloudFront), plain GETs, JSON. `{region}` = lower-case slug above.

1. **Summoner lookup:** `GET /api/v3/{region}/summoners?riot_id={gameName}%23{tagLine}&hl=en_US` → `data[0]`: `summoner_id` (op.gg's key for every other call), `puuid`, `game_name`, `tagline`, `level`, `profile_image_url` (`…/profileIcon{iconId}.jpg`), `updated_at` / `renewable_at` (op.gg's own refresh), `solo_tier_info`. Empty `data` = unknown player.
2. **Summary:** `GET /api/{region}/summoners/{summoner_id}/summary?hl=en_US` → `data.summoner` + `league_stats[]` (`game_type` `SOLORANKED` / `FLEXRANKED`; `tier_info { tier, division 1–4, lp }`, `win`, `lose`) + `most_champions.champion_stats[]` (season ranked, `{ id: championKey, play, win, lose, kill, death, assist, … }`, top 10, **no role**).
3. **Games:** `GET /api/{region}/summoners/{summoner_id}/games?limit=20&game_type=total&hl=en_US` (~40 KB per game; `total` mixes in ARAM/Arena, which the adapter drops by `queue_id`; `game_type=soloranked` etc. filter server-side). Page back with `&ended_at={meta.last_game_created_at}`.
   Each game: `id` (opaque hash, **not** the Riot match id), `created_at` (= game **end**: Riot `gameCreation` + duration, second precision), `queue_id`, `meta_version` (patch), `game_length_second`, `is_remake`, `teams[] { key BLUE|RED, game_stat { is_win, dragon_first, … } }`, and **all 10 `participants[]`**: `summoner { puuid, game_name, tagline, profile_image_url }` (icon id parsed from `…/profileIcon{id}.jpg`), `champion_id`, `team_key`, `position` (`TOP JUNGLE MID ADC SUPPORT`), `items[6]`, `trinket_item`, `spells[2]`, `rune`, `stats { kill, death, assist, minion_kill, neutral_minion_kill, gold_earned, total_damage_dealt_to_champions, vision_score, result WIN|LOSE, op_score, op_score_rank }`.
4. **Game detail:** `GET /api/{region}/games/{id}?created_at={created_at}&hl=en_US` → same shape as one games entry (not needed: the list already carries every participant).
5. **Renewal:** `POST /api/{region}/summoners/{summoner_id}/renewal` makes op.gg re-pull from Riot. Answers `200 { data: { finish: false, delay } }` while working (POST again after `delay` ms) and `202 { message: "Already renewed.", renewable_at }` once fresh or on its 2 min cooldown. Called only on the **Update** button (decided 2026-12-09); a failed renewal still reads op.gg's last copy.

## u.gg

No auth, one GraphQL endpoint `POST https://u.gg/api` (send `origin`/`referer: https://u.gg`). Introspection of single types works (`{ __type(name: "Match") { fields { name } } }`); the profile pages themselves are behind Cloudflare (403), the API is not. Args are always `regionId` + `riotUserName` + `riotTagLine`. One aliased request fetches the whole profile (`profileQuery` in `profiles/ugg.ts`):

| Alias | Field | Gives |
|---|---|---|
| `info` | `profileInitSimple` | `playerInfo { iconId, summonerLevel, riotUserName, riotTagLine }` (`puuidV4` comes back empty). Error `player_info_not_found` = unknown player |
| `ranks` | `fetchProfileRanks(seasonId)` | `rankScores[] { queueType ranked_solo_5x5, tier "diamond", rank "I", lp, wins, losses, lastUpdatedAt (unix s) }`; empty slots have `queueType: ""` |
| `matches` | `fetchPlayerMatchSummaries(seasonIds, page)` (its `queueType` filter is ignored; the adapter keeps `ranked_solo_5x5`, `ranked_flex_sr`, `normal_draft_5x5`, `normal_blind_5x5` (name unverified), `swiftplay`) | 20 per page: `matchId` (= Riot `gameId`; Riot match id is `{PLATFORM}_{matchId}`), `matchCreationTime` (ms, = Riot `gameCreation`), `matchDuration` (s), `version` `"16_20"`, `win`, the player's `championId role kills deaths assists cs jungleCs damage gold visionScore items[7]`, and `teamA/teamB[] { riotUserName, riotTagLine, championId, role, teamId }` (no stats for the other 9) |
| `history` | `getHistoricRanks` | Final rank per past season: `{ season, queueId, tier "MASTER", rank "I", lp }` (apex tiers still say `"I"`; very old seasons have `lp: null`). The adapter keeps `queueId 420`, `season = current − 1` → `lastSeasonRank`; none = unranked last season |
| `top`, `jungle`, … | `fetchPlayerStatistics(queueType: [420], role, seasonId)` | `basicChampionPerformances[] { championId, totalMatches, wins, … }` per role. Role 7 = all roles |

Role ids: 1 jungle, 2 support, 3 adc, 4 top, 5 mid (same as builds). Season id 26 = 2026.

**Match detail:** `match(matchId, version, …)` → `winningTeam` (100/200), `historicalData { postGameData[10] { riotUserName, riotTagLine, championId, teamId, role, kills, deaths, assists, cs, jungleCs, damage, gold, visionScore, items[7] }, teamOneOverview/teamTwoOverview { dragonKills, … } }`. Batched with aliases (`m0: match(…) m1: match(…)`), ~1 s per match server-side. The adapter only asks for matches the store doesn't already have.

**Renewal:** `updatePlayerProfile(…) { success }` (a query, not a mutation) on the Update button only, before the profile query.

Other fields seen, not used: `fetchPlayerLpTimeline(patchVersion)` (per-patch LP track; sparse and inconsistent when probed 2026-12-09), `getPlayerMatchupStats`, `playerProfileSuggestions` (search autocomplete).

## Riot API (gap-fill, `packages/riot`)

Personal key (`RIOT_API_KEY`), server-side only. Without a key the Riot source is skipped and the profile is scrapers-only.

| Need | Endpoint | Host |
|---|---|---|
| puuid + canonical Riot ID | `account-v1 /riot/account/v1/accounts/by-riot-id/{gameName}/{tagLine}` | regional |
| level, icon | `summoner-v4 /lol/summoner/v4/summoners/by-puuid/{puuid}` | platform |
| rank | `league-v4 /lol/league/v4/entries/by-puuid/{puuid}` | platform |
| recent match ids | `match-v5 /lol/match/v5/matches/by-puuid/{puuid}/ids?type=ranked\|normal&count=20` (both lists, newest 20) | regional |
| match | `match-v5 /lol/match/v5/matches/{matchId}` → `info.participants[10]`, `info.teams[].objectives.dragon.first` | regional |

Limits (personal key): 20 req/s and 100 req/2 min per platform/region; `429` carries `Retry-After`. The client waits on both buckets per routing host.

The Riot fixture (`fixtures/riot-match.json`) is **hand-built** to the documented match-v5 shape (no key during the spike), from the same game as the scraped fixtures.

## Merge (field by field)

Riot only fills what no scraper supplied (`profiles/riot.ts`); scrapers always win where they have a value.

| Field | Winner | Fallback | Why |
|---|---|---|---|
| puuid | op.gg | Riot account-v1 | u.gg returns none; required (no op.gg and no key = refresh fails) |
| Riot ID casing, level, icon | op.gg → u.gg | Riot summoner-v4 | |
| Rank (solo/duo) | scraper with the most games played (`wins + losses`) | Riot league-v4 | More games = more recent snapshot |
| Last season's final rank | u.gg `getHistoricRanks` | none (kept from the last refresh that had it) | op.gg `summary.previous_seasons[]` has the same data but its `season_id`s (31, 29, 27…) don't map to years |
| Season champion pool | u.gg (per role) | op.gg (role = most-played role for that champion in stored matches) | op.gg has no role split |
| Match list | union of all sources, deduped on start time (±60 s; op.gg `created_at − duration` = Riot `gameCreation` to the second) | Riot ids no scraper returned and not stored are fetched from match-v5 | Sources update at different times. Summoner's Rift queues only (400 420 430 440 480 490 700; decided 2026-12-09) |
| Match id | Riot (`KR_…`) from u.gg / Riot | `opgg:{hash}` when only op.gg has it; replaced once a Riot id turns up | op.gg ids are opaque |
| 10-player detail | op.gg list (has puuids) | u.gg `match` → Riot match-v5 | op.gg ships it in the list for free |
| First dragon | op.gg / Riot | u.gg when only one team took any; else null | u.gg only has dragon counts |
| Placement (1–10, MVP) | **towerdive's own score** from the 10 players' stats | — | op.gg `op_score_rank` / u.gg scores are theirs; never copied |
| Session game, main role, win levers | computed from stored matches on read | — | derived ([ARCHITECTURE.md](ARCHITECTURE.md#core-tables-sketch)) |

## Riot policy check (SPEC §5)

| Field | Check |
|---|---|
| Rank, LP, W/L, level, icon, Riot ID | Public profile data, shown by every stats site. OK |
| Match history + 10-player post-game stats | Post-game only. OK |
| Placement 1st–10th / MVP | Own post-game score; **verify** it isn't read as an alternative ranking system (already an open §5 item). Not op.gg/u.gg's proprietary score |
| Season champion pool, main role | Aggregates of public post-game data. OK |
| Win levers (Insights) | The player's own post-game rows only (deaths, first dragon, side, champion, role, session, duration, lane opponent); a win rate per subset, no score, rating or comparison with other players. Not an alternative ranking. OK |
| Side split (Insights) | Player's own games: win rate on blue vs red side (`participant.team` + `winning_team`). Post-game only; no score, rating or comparison with other players. OK |
| Lane matchups (Insights) | Player's own record vs lane opponent champions faced 3+ times (opponent = same role, other team, post-game). Champions, not players; no rating or ranking of anyone. OK |
| Habits & form (Insights) | Player's own results only: current/longest streaks, win rate by game number in a session, and by local time of day (bucketed in the viewer's browser from stored start times). Post-game only; no live-session data, no score. OK |
| Win conditions (Insights) | Player's own games only: average deaths, KDA, CS/min, game length and first-drake share in their wins vs their losses. Post-game only; plain averages, no score, rating or comparison with other players. OK |
| Champions & roles (Insights) | Player's own last 100 stored games, all Summoner's Rift queues: games and win rate per role and per champion within a role. Their own record, not a tier list or ranking of champions or players. OK |
| Player summary line (header) | Built only from the facts above: main role share, current streak (3+), and the champion with the player's own best win rate over 10+ games (season pool, else stored games). Plain facts about their own games ("Jungle main on a 5-win streak, best on Udyr"); never rank, LP, placement/MVP, a score or a comparison with other players. Not a rating or alternative ranking. OK |
| Season card (Insights) | Player's own Solo/Duo rank only: current rank + LP, season W/L and win rate, peak rank seen by towerdive this season, rank/LP movement since tracking started (Riot's own ladder: divisions 100 LP apart), last season's final rank. All from public rank data and towerdive's own snapshots of it. No MMR, no LP gain/loss prediction, no promotion odds, no comparison with or ranking against other players. Not an alternative ranking. OK |
| Patch drift (Insights) | Player's own games grouped by `matches.patch`: games, win rate and KDA per patch. Post-game only; no score, rating or comparison with other players. OK |
| Scraped data | PoC/private deploy only; never in the production-key application (SPEC §2) |
| Personal data (UK GDPR) | Store derived rows only; other players' names are kept only as part of the match they played; deletion = delete `profiles` row + that puuid's participant rows |

## Storage and retention

Derived rows only (`packages/db/src/schema.ts`): `riot_accounts` (header, rank, last season's rank, season pool), `matches`, `match_participants` (10 per match, with towerdive's placement), `rank_history` (Solo/Duo snapshots for the season card: one row per refresh whose rank or W/L differs from the last row, decided 2026-12-09). No raw payloads. Retention: **current + previous season** (decided 2026-12-09) — every save deletes matches and rank snapshots whose `season` (patch major) is older than the newest stored season − 1. Deleting a player also deletes their `rank_history` rows (keyed by puuid, no FK).

## Refresh

BullMQ queue `profiles` (worker limiter 1 job / 2 s), job id per player so repeats dedupe. `GET /profiles/:platform/:riotId` queues one when the profile is missing or older than 15 min; `POST …/refresh` (Update button) queues one with renewals, 429 within 2 min of the last refresh. A player no source knows fails without retry (`not found`); the api reports it for 2 min.
