# Data sources

Where each number on the site and in the app comes from, which source wins, and where it is stored. Code is the truth for "now" (Primary / Fallback / Rule on current code); the Status column says whether that is live or planned. Crawler rules: decided 2026-12-16 (primary at ≥ 200 games; Emerald+ on every platform in `platformSchema`, scope widened the same day from EUW1 / KR / NA1; timelines on).

## Terms

- **Scrapers**: op.gg, u.gg, Blitz, lolalytics, deeplol, xdx.gg. PoC only. Scraper adapters are documented in [BUILD_SOURCES.md](BUILD_SOURCES.md) and [PROFILE_SOURCES.md](PROFILE_SOURCES.md). Each one is switched off in admin Settings before any production-key application or public launch (SPEC §2).
- **Riot crawler** (ingest live, slice 4; aggregates live, slice 5; admin Crawler panel live, slice 7): match-v5 + timeline for the Emerald+ Ranked Solo/Duo ladder on every platform in `platformSchema` (EUW1, EUN1, NA1, KR, BR1, LA1, LA2, OC1, TR1, RU, JP1; ME1, SG2, TW2, VN2 not in the schema yet). Players are sampled, not fully covered. Its calls use the low-priority lane in `packages/riot` (they wait while on-demand calls are queued on the same host and use at most 70% of each rate window).
- **Primary**: the source used when it has enough data. **Fallback**: used for gaps. Derived rows only, no raw match JSON or timelines stored (SPEC §6).
- **Crawler threshold**: `CRAWLER_MIN_GAMES` = 200 crawled games. At or above it, the crawler is primary for that row (a build block, a tier row, a matchup pairing). Below it, the crawler is one more source in the existing merge.

## Riot crawler rules

Code: `packages/db/src/crawl-aggregates.ts` (tiers, matchups), `apps/worker/src/builds/riot.ts` (builds). Crawled games are the matches with `crawled`, a ladder tier, no remake, on the patch being merged.

1. **Brackets:** every crawled game counts in `ALL`, plus the bracket of the sampled player's ladder tier: EMERALD → `EMERALD_PLUS`; DIAMOND → + `DIAMOND_PLUS`; MASTER, GRANDMASTER, CHALLENGER → + `MASTER_PLUS`. So `ALL` = crawled (Emerald+) games only.
2. **Regions:** EUW1 → `EUW`, KR → `KR`, NA1 → `NA`, EUN1 → `EUNE`. Every platform also counts in `GLOBAL`.
3. **Tier row** (champion + role + bracket + region + patch): crawler games and wins alone at ≥ 200 games, pick / ban rate stay op.gg. Below 200: all sources' games and wins summed, as before.
4. **Matchup** (champion vs the other team's player in the same role): the threshold is per pairing. Crawler alone at ≥ 200 games; below, summed. Lane @15 is the crawler's mean (champion minus lane opponent, over games where both have it) when it is primary for the pairing, else the source with the most games that has lane diffs.
5. **Tier score:** pick share uses every source's games (pooled). Win rate and its shrink use the games actually used (crawler alone when primary).
6. **Counters:** the floor (max(20, 1% of the champion's role games)) is judged on pooled pairing games; the shown numbers are the games used.
7. **Builds** (per champion + role): one `riot` candidate per role from its newest crawled patch. The previous patch is used instead only when the newest has < 200 rows for that role and the previous has more. Roles under 5% of the champion's crawled games on that patch are dropped.
8. **Build blocks:** the crawler is primary for a block, per champion + role + patch, when ≥ 200 games carry that block's data and the patch is the label. Otherwise it is one more √games source. Block rules:
   - runes: primary style, sub style, 6 perks, 3 shards (a row missing any of them skips runes only)
   - spells: the 2 summoner spells
   - starter items: bought before 90 s, trinkets excluded
   - boots: first Boots bought (Summoner's Rift boots built from Boots of Speed; tier-3 upgrades don't count)
   - core: first 3 distinct completed legendaries (no upgrade, ≥ 1600 gold, not boots), in buy order; situational: later legendaries
   - items by slot 1–5 with average buy minute
   - skill order: basic abilities by when each reaches rank 5, with its most common level-up sequence
9. **Patch totals:** `patchGames` / `patchWins` include the crawler on the label patch.
10. **Scrapers off.** The worker reads `SCRAPERS_ENABLED` at startup. Only `false` disables every build, tier and profile scraper, overriding admin source settings. The crawler can supply builds, tiers and matchups at any sample size. Existing low-sample display rules stay unchanged. The switch does not purge stored data.
11. **Scrapers enabled but unavailable.** If no enabled scraper returns data, only crawler rows with ≥ 200 games can replace stored tiers or builds. If any scraper returns tier data, all crawled tier rows join the pool. A build role only the crawler covers still needs ≥ 200 games while a build scraper is enabled.

## Builds (champion page, build import, item and rune pages)

Blocks: runes, summoner spells, starting items, core items, boots, situational items, skill order, items by buy slot, item win rates, rune win rates, build variants and lolalytics history. Each block is merged on its own.

| Sources | Primary | Fallback | Rule / threshold | DB table | Status |
|---|---|---|---|---|---|
| u.gg, op.gg, Blitz, lolalytics, deeplol (any that carry the block, see BUILD_SOURCES.md); Riot crawler (`riot`) | Riot crawler, per block, per champion + role + patch, at ≥ 200 games on the label patch. Else none: all sources blend | The other sources, blended | Source weight √games, halved for a source on an older patch (`builds/merge.ts`). Crawler rules: [above](#riot-crawler-rules) | `merged_builds` (`data` jsonb) | Live |

Known limit: item and rune stats pages sum block games across champions, so riot-primary champions weigh less there (scale mixing). Follow-up.

## Tier list (`/tier-list`, `/champions`)

Win rate, games, tier, rank and rank change per champion + role + bracket + region + patch.

| Sources | Primary | Fallback | Rule / threshold | DB table | Status |
|---|---|---|---|---|---|
| op.gg, u.gg, Blitz, lolalytics, deeplol (`tiers/jobs.ts`); Riot crawler (`riot`) | Riot crawler at ≥ 200 crawled games per champion + role + bracket + region + patch. Pick and ban rate: op.gg only. Else none: sources sum | The other sources, games summed | Games and wins summed; roles under 5% dropped (`tiers/merge.ts`). Crawler rules: [above](#riot-crawler-rules). Pick / ban rate stay op.gg (the crawler has none) | `tier_stats` | Live |

## Matchups (`/champions/<a>/vs/<b>`, champion page Matchups)

| Sources | Primary | Fallback | Rule / threshold | DB table | Status |
|---|---|---|---|---|---|
| u.gg `matchups` file; op.gg counters (top 3 worst only); lolalytics `ep=counter` (GLOBAL only); Riot crawler. Blitz and deeplol: none | Riot crawler per pairing at ≥ 200 crawled games; lane @15 from its lane opponent. Else none: sources sum | The other sources | Kept at ≥ 5 games and on-role (`tiers/merge.ts`). Lane @15: crawler when primary for the pairing, else the source with most games that has it. Counter floor on pooled games. Crawler rules: [above](#riot-crawler-rules) | `matchup_stats` | Live |

## Champion stats (champion page win rate per patch and trend)

| Sources | Primary | Fallback | Rule / threshold | DB table | Status |
|---|---|---|---|---|---|
| Patch win rate: builds sources and Riot crawler on the labelled patch. Trend history: lolalytics `graph` only | Builds sources on the labelled patch; the crawler adds to totals (primary rule as for builds) | Older-patch sources add to totals, not to patch win rate | `patchGames` / `patchWins` count only the labelled patch (`builds/merge.ts`, `ARCHITECTURE.md`). History: lolalytics only | `merged_builds` | Live. History: open |

## Profile header (level, icon, Riot ID casing)

| Sources | Primary | Fallback | Rule / threshold | DB table | Status |
|---|---|---|---|---|---|
| Riot account-v1 and summoner-v4; op.gg, u.gg, Blitz, deeplol, xdx.gg | Riot account-v1 + summoner-v4 (`profiles/riot.ts`) | Scrapers, op.gg → u.gg → Blitz → deeplol → xdx (`profiles/merge.ts`) | Riot per field; scrapers fill what Riot lacks, or all of it when Riot's call fails | `riot_accounts` | Live (slice 6) |

## Rank (Solo/Duo, Flex; Ranked 5s has no source)

| Sources | Primary | Fallback | Rule / threshold | DB table | Status |
|---|---|---|---|---|---|
| Riot league-v4; op.gg, u.gg, Blitz, deeplol; xdx.gg | Riot league-v4 (per queue, Solo/Duo and Flex; unranked = `null`) | Scraper with the most games (`wins + losses`) among op.gg, u.gg, Blitz, deeplol, when Riot's call fails; xdx only when nobody else has an opinion | Keep the stored rank when no source answers. Ties by priority, an explicit unranked beats xdx (`profiles/merge.ts`, `profiles/riot.ts`) | `riot_accounts` (`rank`, `flexRank`); `rank_history` snapshots | Live (slice 6) |

## Last-season rank

| Sources | Primary | Fallback | Rule / threshold | DB table | Status |
|---|---|---|---|---|---|
| u.gg `getHistoricRanks` | u.gg (scraped) | Kept from the last refresh that had it | Riot has no endpoint for past ranks. Show Last season only when the selected queue has a stored rank | `riot_accounts` | Live (slice 8) |

## Season champion pool

| Sources | Primary | Fallback | Rule / threshold | DB table | Status |
|---|---|---|---|---|---|
| Blitz, u.gg, op.gg, stored ranked matches | Blitz then u.gg per queue (Solo/Duo, Flex, Ranked 5s) | op.gg `most_champions` for Solo/Duo. If no source supplies a pool, derive it from stored games | With scrapers off, count current-season Solo/Duo and Flex games and wins per champion, role and queue. Count only the player’s stored `match_participants.source = 'riot'` rows. Skip remakes and missing roles. Coverage depends on stored history. Detailed stats are unavailable | `riot_accounts` (`champion_pool` jsonb) | Live (slice 8) |

## Match history (profile list)

| Sources | Primary | Fallback | Rule / threshold | DB table | Status |
|---|---|---|---|---|---|
| Riot match-v5 ids (ranked + all, ≤ 100 each); op.gg, u.gg, Blitz, deeplol, xdx.gg refs; crawler | Riot match-v5 ids, for games not already stored or detailed by a scraper (`profiles/riot.ts`) | Scrapers: union of their lists (crawled games included), deduped on start time ±60 s; a scraper's copy stands where Riot's call fails | Riot's game detail wins over a scraper's copy of the same game; a stored Riot-detail game is not rewritten by a scraper copy. Queues: 5v5 PvP only | `matches` | Live (slice 6). Crawler rows live (slice 4) |

## Match detail (10-player scoreboard, items, spells, runes, first dragon, placement)

| Sources | Primary | Fallback | Rule / threshold | DB table | Status |
|---|---|---|---|---|---|
| Base copy: Riot, op.gg, u.gg, deeplol (Riot's when it has the game; else highest priority with puuids). Spells, keystone, timeline fields: Riot, then op.gg. First dragon: Riot, op.gg, u.gg | Riot per field (`profiles/merge.ts`); towerdive computes placement | Scrapers fill fields Riot lacks (names, icon, and the rest where Riot has none) | Riot's game detail (`source` riot, incl. crawled games, slice 4) carries the timeline columns: full perks and shards, skill order, item purchase order, gold / CS / XP @15, lane opponent. Profile refreshes keep them; scraper copies don't overwrite a stored Riot-detail game. Other rows leave them null | `match_participants` | Live (slice 6) |

## LP history (Ranked tab)

| Sources | Primary | Fallback | Rule / threshold | DB table | Status |
|---|---|---|---|---|---|
| Desktop end-of-game LP report (`POST /lp-reports`); rank snapshots from every rank source | Now: exact per-game LP from the desktop, when reconciled. Otherwise snapshot deltas | Snapshot span with no reports (`nogame` / `multi` points) | Now: a report counts only when it reconciles with the snapshots within 24 h (`ARCHITECTURE.md` LP history). The crawler does not change this; snapshots follow the rank row above | `lp_reports`, `rank_history` | Live. Snapshot source: follows rank (slice 6) |

## Live game (`/live/...`, profile button)

| Sources | Primary | Fallback | Rule / threshold | DB table | Status |
|---|---|---|---|---|---|
| Riot spectator-v5; league-v4 entries; champion-mastery-v4 | Riot (spectator-v5, `live/check.ts`) | Mastery only when a player has no stored record on that champion | Stored records from `match_participants`; roles guessed from stored games and `tier_stats` shares (`live/roles.ts`, `packages/db/src/live.ts`). The `tier_stats` input is the crawler-aware tier row (slice 5), no change here | `matches`, `match_participants`, `tier_stats` (reads) | Live (real-game check still pending, SPEC §8) |

## Champ select (desktop companion)

| Sources | Primary | Fallback | Rule / threshold | DB table | Status |
|---|---|---|---|---|---|
| LCU in the League client (`lcu/events.rs`, `/lol-champ-select/v1/session`); tier and matchup API for suggestions; `/profiles/.../vs-champions` for your record | The LCU, for the draft (no names or puuids of other players leave Rust) | None for the draft | Aggregates follow the tier-list and matchup rows above. Your record: stored ranked games only, never refreshes | Reads `tier_stats`, `matchup_stats`, `match_participants` | Live. Aggregates: as above |
