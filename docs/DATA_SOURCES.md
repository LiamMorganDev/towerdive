# Data sources

Where each number on the site and in the app comes from, which source wins, and where it is stored. Code is the truth for "now" (Primary / Fallback / Rule on current code); the Status column says whether that is live or planned. Target rules: decided 2026-12-16 (crawler primary at ≥ 200 games; Emerald+ on every platform in `platformSchema`, scope widened the same day from EUW1 / KR / NA1; timelines on).

## Terms

- **Scrapers**: op.gg, u.gg, Blitz, lolalytics, deeplol, xdx.gg. PoC only. Scraper adapters are documented in [BUILD_SOURCES.md](BUILD_SOURCES.md) and [PROFILE_SOURCES.md](PROFILE_SOURCES.md). Each one is switched off in admin Settings before any production-key application or public launch (SPEC §2).
- **Riot crawler** (ingest live, slice 4; aggregates slice 5): match-v5 + timeline for the Emerald+ Ranked Solo/Duo ladder on every platform in `platformSchema` (EUW1, EUN1, NA1, KR, BR1, LA1, LA2, OC1, TR1, RU, JP1; ME1, SG2, TW2, VN2 not in the schema yet). Players are sampled, not fully covered. Its calls use the low-priority lane in `packages/riot` (they wait while on-demand calls are queued on the same host and use at most 70% of each rate window).
- **Primary**: the source used when it has enough data. **Fallback**: used for gaps. Derived rows only, no raw match JSON or timelines stored (SPEC §6).
- **Crawler threshold (target)**: for a champion + role + patch, the crawler is primary at 200 or more crawled games. Below that, it is one more source in the existing merge.

## Builds (champion page, build import, item and rune pages)

Blocks: runes, summoner spells, starting items, core items, boots, situational items, skill order, items by buy slot, item win rates, rune win rates, build variants and lolalytics history. Each block is merged on its own.

| Sources | Primary | Fallback | Rule / threshold | DB table | Status |
|---|---|---|---|---|---|
| u.gg, op.gg, Blitz, lolalytics, deeplol (any that carry the block, see BUILD_SOURCES.md) | Now: none, all sources blend. Target: crawler, per block, per champion + role + patch | The other sources, blended | Now: source weight √games, halved for a source on an older patch (`builds/merge.ts`). Target: crawler primary at ≥ 200 crawled games for that block; below that, the crawler is one more √games source | `merged_builds` (`data` jsonb) | Live. Crawler: ingest live (slice 4), aggregates planned (slice 5) |

Notes: the crawler stores item buy order and @15 values on its match rows from slice 4; the builds merge does not read them until the crawler aggregates (slice 5).

## Tier list (`/tier-list`, `/champions`)

Win rate, games, tier, rank and rank change per champion + role + bracket + region + patch.

| Sources | Primary | Fallback | Rule / threshold | DB table | Status |
|---|---|---|---|---|---|
| op.gg, u.gg, Blitz, lolalytics, deeplol (`tiers/jobs.ts`) | Now: none. Pick and ban rate: op.gg only. Target: crawler, for Emerald+ on all platforms | The other sources, games summed | Now: games and wins summed; roles under 5% dropped (`tiers/merge.ts`). Target: crawler primary at ≥ 200 crawled games per champion + role + patch. Open: GLOBAL region and the ALL bracket (crawler is Emerald+ only), and pick / ban rate for the crawler | `tier_stats` | Live. Crawler: ingest live (slice 4), aggregates planned (slice 5) |

## Matchups (`/champions/<a>/vs/<b>`, champion page Matchups)

| Sources | Primary | Fallback | Rule / threshold | DB table | Status |
|---|---|---|---|---|---|
| u.gg `matchups` file; op.gg counters (top 3 worst only); lolalytics `ep=counter` (GLOBAL only). Blitz and deeplol: none | Now: none, summed. Lane @15 diffs: u.gg only. Target: crawler, per champion + role + patch, with lane @15 from its lane opponent | The other sources | Now: kept at ≥ 5 games and on-role (`tiers/merge.ts`). Target: crawler primary at ≥ 200 crawled games for the champion + role. Per-pair threshold: open | `matchup_stats` | Live. Crawler: ingest live (slice 4), aggregates planned (slice 5) |

## Champion stats (champion page win rate per patch and trend)

| Sources | Primary | Fallback | Rule / threshold | DB table | Status |
|---|---|---|---|---|---|
| Patch win rate: builds sources on the labelled patch. Trend history: lolalytics `graph` only | Now: builds sources on the labelled patch. Target: crawler adds to patch totals (crawler primary rule as for builds) | Older-patch sources add to totals, not to patch win rate | Now: `patchGames` / `patchWins` count only the labelled patch (`builds/merge.ts`, `ARCHITECTURE.md`). History: lolalytics only | `merged_builds` | Live. Crawler: ingest live (slice 4), aggregates planned (slice 5; history: open) |

## Profile header (level, icon, Riot ID casing)

| Sources | Primary | Fallback | Rule / threshold | DB table | Status |
|---|---|---|---|---|---|
| Riot account-v1 and summoner-v4; op.gg, u.gg, Blitz, deeplol, xdx.gg | Riot account-v1 + summoner-v4 (`profiles/riot.ts`) | Scrapers, op.gg → u.gg → Blitz → deeplol → xdx (`profiles/merge.ts`) | Riot per field; scrapers fill what Riot lacks, or all of it when Riot's call fails | `riot_accounts` | Live (slice 6) |

## Rank (Solo/Duo, Flex; Ranked 5s has no source)

| Sources | Primary | Fallback | Rule / threshold | DB table | Status |
|---|---|---|---|---|---|
| Riot league-v4; op.gg, u.gg, Blitz, deeplol; xdx.gg | Riot league-v4 (per queue, Solo/Duo and Flex; unranked = `null`) | Scraper with the most games (`wins + losses`) among op.gg, u.gg, Blitz, deeplol, when Riot's call fails; xdx only when nobody else has an opinion | Riot always answers when it can; ties by priority; an explicit unranked beats xdx (`profiles/merge.ts`, `profiles/riot.ts`) | `riot_accounts` (`rank`, `flexRank`); `rank_history` snapshots | Live (slice 6) |

## Last-season rank

| Sources | Primary | Fallback | Rule / threshold | DB table | Status |
|---|---|---|---|---|---|
| u.gg `getHistoricRanks` | u.gg (scraped) | Kept from the last refresh that had it | Riot has no endpoint for it, so it stays scraped. Open: how it is shown once scrapers are off for production | `riot_accounts` | Live (slice 6). Stays scraped |

## Season champion pool

| Sources | Primary | Fallback | Rule / threshold | DB table | Status |
|---|---|---|---|---|---|
| Blitz (per role), then u.gg (per role). Ranked queues: Solo/Duo, Flex, Ranked 5s | Blitz, then u.gg (scraped) | op.gg `most_champions` (Solo/Duo only, role inferred from stored matches); deeplol and xdx: none | Riot has no endpoint for it, so it stays scraped. Open: same as last-season rank once scrapers are off | `riot_accounts` (`champion_pool` jsonb) | Live (slice 6). Stays scraped |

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
| Riot spectator-v5; league-v4 entries; champion-mastery-v4 | Riot (spectator-v5, `live/check.ts`) | Mastery only when a player has no stored record on that champion | Stored records from `match_participants`; roles guessed from stored games and `tier_stats` shares (`live/roles.ts`, `packages/db/src/live.ts`). The `tier_stats` input becomes crawler-primary (slice 5) with no change here | `matches`, `match_participants`, `tier_stats` (reads) | Live (real-game check still pending, SPEC §8) |

## Champ select (desktop companion)

| Sources | Primary | Fallback | Rule / threshold | DB table | Status |
|---|---|---|---|---|---|
| LCU in the League client (`lcu/events.rs`, `/lol-champ-select/v1/session`); tier and matchup API for suggestions; `/profiles/.../vs-champions` for your record | The LCU, for the draft (no names or puuids of other players leave Rust) | None for the draft | Aggregates follow the tier-list and matchup rows above. Your record: stored ranked games only, never refreshes | Reads `tier_stats`, `matchup_stats`, `match_participants` | Live. Aggregates: target as above |
