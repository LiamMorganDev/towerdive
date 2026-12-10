# Build sources (PoC scrapers)

> Research spike, probed 2026-12-09 (live patch 16.24). PoC only; SPEC §2 rules apply: each source is one `BuildSource` adapter, private deploy only, fully replaced by the Riot crawler before public launch.
> These are undocumented internal endpoints. They can change without notice; adapters must validate every response with Zod and fail loud.

All five sources key everything by Riot ids (champion `key`, item, rune, summoner-spell ids), so no name mapping is needed beyond Data Dragon (lolalytics also needs its own champion slugs, see below) (`https://ddragon.leagueoflegends.com/api/versions.json`, `/cdn/{v}/data/en_US/champion.json` for key → name).

## u.gg

No auth, Cloudflare + S3, `cache-control: max-age=14400` (4 h). One file per champion per patch holds **every region × rank × role**, so one fetch per champion per patch (~170 fetches/patch).

1. **Version manifest:** `https://static.bigbrain.gg/assets/lol/riot_patch_update/prod/ugg/ugg-api-versions.json` → `{ "16_23": { "overview": "1.5.0", "rankings": "1.5.0", "matchups": "1.5.0", ... } }`. Newest key = newest patch u.gg has. **u.gg lags**: on 16.24 launch day it still served 16_23 (16_24 → 403).
2. **Builds:** `https://stats2.u.gg/lol/1.5/overview/{patch}/ranked_solo_5x5/{championKey}/{overviewVersion}.json` (~500 KB).
   Shape: `data[region][rank][role] = [build, updatedAt]`. Other files on the same pattern (`rankings`, `matchups`, `counters`) not yet decoded.

### Id maps

Verified by game counts (Aatrox: role 4 dominant, region 12 largest, rank 8 largest); the rest from community parsers, unverified.

| Field | Id → value |
|---|---|
| region | 1 na1, 2 euw1, 3 kr, 4 eun1, 5 br1, 6 la1, 7 la2, 8 oc1, 9 ru, 10 tr1, 11 jp1, **12 world**, 14 sg2, 16 tw2, 17 vn2, 18 me1 |
| rank | 1 challenger, 2 master, 3 diamond, 4 platinum, 5 gold, 6 silver, 7 bronze, **8 overall**, 10 platinum+, 11 diamond+, 12 diamond 2+, 13 grandmaster, 14 master+, 15 iron, 16 emerald, 17 emerald+ |
| role | 1 jungle, 2 support, 3 adc, **4 top**, 5 mid |

### `build` array (positional)

| Index | Meaning | Example |
|---|---|---|
| 0 | runes `[games, wins, primaryStyle, subStyle, perkIds[6]]` | `[110,68,8000,8300,[8010,...]]` |
| 1 | summoner spells `[games, wins, [id,id]]` | `[219,117,[4,11]]` |
| 2 | starting items `[games, wins, ids[]]` | `[87,49,[1101,2003]]` |
| 3 | core items `[games, wins, ids[3]]` | `[36,25,[6697,3047,6610]]` |
| 4 | skill order `[games, wins, levels[18], maxOrder]` | `[113,63,["Q","E",...],"QEW"]` |
| 5 | item options per slot: 0–2 = 4th/5th/6th item, 3 = consumables (wards, pots, elixirs), 4–5 empty; entries `[id, wins, games]` | `[[6333,54,82],...]` |
| 6 | total `[wins, games]` | `[117,219]` |
| 8 | stat shards `[games, wins, ids[3]]` | `[60,36,["5008","5008","5013"]]` |

Note the order flips: most blocks are `[games, wins]`, but index 5 entries and index 6 are `[wins, games]`. Index 7, 9–12 unknown.

## op.gg

No auth, nginx behind CloudFront, `cache-control: no-cache`. One fetch per champion × role × tier × region; already decoded named JSON.

1. **Builds:** `https://lol-api-champion.op.gg/api/{region}/champions/ranked/{championKey}/{POSITION}?tier={tier}`
   - region: `GLOBAL`, `KR`, `NA`, `EUW`, ... (upper case)
   - POSITION: `TOP` `JUNGLE` `MID` `ADC` `SUPPORT`
   - tier: `all`, `emerald_plus`, `diamond_plus`, `master_plus`, ...
   - `meta.version` = patch (`"16.24"`), `meta.cached_at`.
   - `data` keys: `summary` (win/pick/ban rate, tier, rank per position), `summoner_spells`, `starter_items`, `core_items`, `boots`, `last_items`, `rune_pages` (with nested `builds`), `runes`, `skill_masteries` (max order + nested full orders), `skills`, `trends` (win rate per patch), `game_lengths`, `counters`. Each entry is `{ ids | id..., play, win, pick_rate }`.
2. **Tier list:** `https://lol-api-champion.op.gg/api/{region}/champions/ranked?tier={tier}` → every champion's `average_stats` + per-position stats and `tier_data`.

op.gg is on the live patch from day 1, but samples are tiny early (Aatrox top, GLOBAL emerald+: 2.7k games on 16.24 day 2).

## Blitz

> Probed 2026-12-10 (patch 16.24). No auth, plain GETs; send `origin: https://blitz.gg`.

Base `https://data.v2.iesdev.com/api/v1/query_objects/prod/lol/`. Champion ids are Riot keys (as strings); `queue_id=RANKED_SOLO_5X5`, `individual_position` = `TOP JUNGLE MIDDLE BOTTOM UTILITY`. Builds send no `tier` (all ranks); item stats send `tier=EMERALD%2B`.

1. **Builds:** `champion_builds_tags?champion_id={key}&queue_id=RANKED_SOLO_5X5&individual_position={POS}` (~200 KB; `&is_otp=true` = one-trick builds). `data[]` = several named builds, each with `runes`, `shards`, `keystone`, `summonerSpells`, `startingItems`, `coreItems`, `itemOrders`, `itemsAfterCore`, `situationalItems`, `skillOrders`, `games`, `wins`, `win_rate`, `pick_rate`, `previous_patch_stats`, `patch`.
2. **Item stats:** `champion_item_stats?champion_id={key}&individual_position={POS}&queue_id=RANKED_SOLO_5X5&tier=EMERALD%2B[&item_slot=N]`. Without `item_slot` = every item overall (`items`); with it = items bought as the Nth completed item, N = 1–5 (`itemSlots`). Rows used: `item_id`, `item_slot`, `num_games`, `num_wins`, `patch` (other rows ignored). Each row also carries `win_rate`, `bayesian_win_rate`, `pick_rate`, `pre_buy_wr`, `wpa`, not used. `runeStats` (keystones, minors, shards per row) is tallied from the build tags, not a separate call.

## lolalytics

> Probed 2026-12-10 (patch 16.24). No auth. The richest source: per-slot item win rates, per-rune win rates, daily win-rate history.

The page is Qwik City; its route data is served at **`https://lolalytics.com/lol/{champion}/build/q-data.json?lane={lane}&tier={tier}&patch={patch}`** (~220 KB). `{champion}` = lower-case name without spaces/punctuation (`aatrox`, `drmundo`, `nunu`); lane `top jungle middle bottom support`; tier `emerald_plus`, `diamond_plus`, `all`, ...; patch `16.24` (omit = current).

**Qwik serialisation:** body is `{ _entry, _objs[] }`. Every value in an object/array is a base-36 index into `_objs`; resolve recursively from `_entry`. Strings starting with a control char (`\u0001`, `\u0002` ...) are Qwik specials (undefined, QRLs) and are ignored. The build data is the loader object holding `header` (others hold nav/i18n).

| Key | Shape | Meaning |
|---|---|---|
| `header` | `{ patch, lane, cid, wr, avgWr, pr, br, n, rank, rankTotal, tier }` | champion win/pick/ban rate, games, lolalytics tier |
| `graph` | `{ dates[35], wr/wrs/pr/br/n: { all, diamond_plus, emerald, platinum, gold, silver, bronze, iron: [35] } }` | daily win/pick/ban rate history per rank (~5 weeks, spans patches) |
| `item1`…`item5` | `[[itemId, wr, pickRate, games, avgMinute]]` | win rate of each item **bought as 1st, 2nd, … completed item** |
| `popularItem`, `winningItem`, `item`, `earlyItem`, `boots` | same row shape | item win rate overall (any slot) |
| `startItem`, `startSet` | `[[id or "id_id", wr, pickRate, games]]` | starting items |
| `runes.stats` | `{ runeId: [[pickRate, wr, games]] }` | **win rate per rune** (keystones, minors, shards) |
| `summary.pick` / `summary.win` | runes page, spells, skill order, start/core items, `item4..6` options | most-picked vs highest-win build |
| `spells` | `[["4_14", wr, pickRate, games]]` | summoner spells |
| `skillOrder`, `skill6/10/15`, `skillEarly` | `[[order, wr, pickRate, games]]` | skill priority / order by level |
| `builtBootSet3`, `itemSets` | item paths | full 3-item paths |
| `enemy` (+ `enemy_h` header) | `{ lane: [[cid, wr, d1, d2, pr, n]] }` | matchups |

Plain JSON side endpoint: `https://a1.lolalytics.com/mega/?ep=build-itemset|build-earlyset|build-team&v=1&patch=30&c={champion}&lane={lane}&tier={tier}&queue=ranked&region=all` (`patch=30` = last 30 days). `ep=build-itemset` → `itemSets.itemSetN` = N-item paths `[path, games, wins]`. Not needed when q-data is used.

## deeplol

> Probed 2026-12-10 (patch 16.24). FastAPI with a public OpenAPI spec at `https://b2c-api-cdn.deeplol.gg/openapi.json` (81 paths). No auth.

1. **Patch:** `GET /champion/version?cnt=1` → `{ recent_version: "16.24", game_version_list }` (cached 10 min).
2. **Builds:** `GET /champion/build?champion_id={key}&tier=Emerald%2B&platform_id=KR&game_version=16.24`. Per platform only (`platform_id=ALL` returns `{}`). `build_by_lane.{Top|Jungle|Middle|Bot|Supporter|Aram}` → `games`, `win_rate`, `pick_rate`, `ban_rate`, `match_up` (strong/weak against), `build_lst[]` (a few complete builds: `rune { main_build, sub_build, stat_build }`, `item { build, detail }`, `spell`, `start_item`, `skill`, `boots`, `games`, `win_rate`). Small samples (Aatrox top, KR emerald+: ~1k games); per-option win rates inside a build are often `0`. Adapter reads only `games` and `win_rate` per lane.
3. **Tier list:** not used.

## Implications for the adapters

- **Patch mismatch:** early in a patch, op.gg has the new patch on thin samples and u.gg still has the old one. The merge must handle per-source patch and weight by sample size, not assume both sources share a patch.
- **Blitz fetch budget:** 5 position requests + 6 item requests per kept role (sequential, 250 ms apart) → 11 for one role, ~14 on average, 17 for Aatrox; ~2.4k per 4 h cycle (was ~850, 5 per champion). One failed item request keeps the build without items.
- **op.gg `trends`:** not used. It is a rate per patch with no games; patch win rate comes from stored builds + lolalytics `graph`.
- **Fetch budget:** u.gg ≈ 170 requests/patch (+ refresh every ~4 h); op.gg ≈ 170 × 5 roles × tiers × regions, so start with GLOBAL + `emerald_plus` only (~850 requests) and throttle (e.g. 1 req/s via BullMQ limiter).
- **Normalise to one shape:** all reduce to `{ games, wins, ids }` per block; skill order, runes (primary/sub style + 6 perks + 3 shards), items (starter / core / situational) and spells map cleanly.
- **Weights per block:** a source's weight counts only in blocks it has, so totals-only sources don't dilute the rest. Boots come from op.gg and lolalytics only (u.gg has none; Blitz lists boots in the core path).
- **Patch label:** the merged patch comes from option-bearing sources only, so deeplol (KR, can be a patch ahead) never labels a build.
- **deeplol:** champion games only (KR, Emerald+). They add to the merged `games` total but never to an option.
- **Roles:** a role is saved only if some source has options for it. No option source at all for a champion throws, so BullMQ retries (3×).
- **Off-roles:** Blitz, lolalytics and deeplol drop roles under 5% of their busiest role (`mainRoles`); u.gg and op.gg don't.
- **Blitz:** newest patch only (across its roles). Tags are disjoint slices of a position's games; sum them. Builds send no tier filter (all ranks); item stats are Emerald+.
- **lolalytics:** `emerald_plus`. Champion slug map from `champPath` on Aatrox's q-data, cached 1 h. A lane whose q-data fails is skipped. Extras from the same q-data: `item1`…`item5` → `itemSlots`, `popularItem` → `items`, `runes.stats` → `runeStats` (shard keys: unsuffixed 5001/5005/5007/5008/5011/5013 are offense or defense, `f`-suffixed 5001f/5008f/5010f are flex; 5010 is flex-only), `graph` → `history` (`dates[35]`, `wr/pr/br/n` per rank; `emerald_plus` = `emerald` + `diamond_plus`, games-weighted). wins = round(wr% × games). Each extra is validated on its own: a malformed one becomes empty with a warning, the core build survives.
- **Failures:** a failing source is skipped; the others still save. Blitz and lolalytics skip a bad role only; op.gg fails whole.
- **Fixtures:** adapters test against trimmed saved responses (one champion, one region/rank/role), not live calls.
