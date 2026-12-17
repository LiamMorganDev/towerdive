# Build sources (PoC scrapers)

> Research spike, probed 2026-12-09 (live patch 16.24). PoC only; SPEC §2 rules apply: each source is one `BuildSource` adapter, private deploy only, switched off before any production-key application or public launch. The Riot crawler supplements them (primary at ≥ 200 games per champion + role + patch); see [DATA_SOURCES.md](DATA_SOURCES.md).
> With `SCRAPERS_ENABLED=false`, the worker skips all build and tier adapters and can save crawler-only builds, tier rows and matchups below 200 games. Existing records remain until refreshed or trimmed.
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
- **Blitz fetch budget:** 5 position requests + 6 item requests + 1 OTP build request (`&is_otp=true`) per kept role (sequential, 250 ms apart) → 12 for one role, ~15 on average; failed item or OTP requests keep the standard build intact. Each Blitz tag is also kept as a cohesive `BuildVariant` (`name_tags` for standard builds, top `otp_players[0]` for OTP builds) on `MergedBuild.variants`. The site and app rename standard variants by playstyle from the Data Dragon tags of their first three items ("Glass Cannon", "Juggernaut"; `packages/shared/src/build-names.ts`) and drop standard variants with the same three items and keystone as a more-played one.
- **op.gg `trends`:** not used. It is a rate per patch with no games; patch win rate comes from stored builds + lolalytics `graph`.
- **Fetch budget:** u.gg ≈ 170 requests/patch (+ refresh every ~4 h); op.gg ≈ 170 × 5 roles × tiers × regions, so start with GLOBAL + `emerald_plus` only (~850 requests) and throttle (e.g. 1 req/s via BullMQ limiter).
- **Normalise to one shape:** all reduce to `{ games, wins, ids }` per block; skill order, runes (primary/sub style + 6 perks + 3 shards), items (starter / core / situational) and spells map cleanly.
- **Weights per block:** a source's weight counts only in blocks it has, so totals-only sources don't dilute the rest. Boots come from op.gg and lolalytics only (u.gg has none; Blitz lists boots in the core path).
- **Riot crawler (`riot`):** not a scraper; its candidates come from its own rows and are primary per block at ≥ 200 games ([DATA_SOURCES.md](DATA_SOURCES.md#riot-crawler-rules)).
- **Patch label:** the merged patch comes from option-bearing sources only, so deeplol (KR, can be a patch ahead) never labels a build.
- **deeplol:** champion games only (KR, Emerald+). They add to the merged `games` total but never to an option.
- **Roles:** a role is saved only if some source has options for it. No option source at all for a champion throws, so BullMQ retries (3×).
- **Off-roles:** Blitz, lolalytics and deeplol drop roles under 5% of their busiest role (`mainRoles`); u.gg and op.gg don't.
- **Blitz:** newest patch only (across its roles). Tags are disjoint slices of a position's games; sum them. Builds send no tier filter (all ranks); item stats are Emerald+.
- **lolalytics:** `emerald_plus`. Champion slug map from `champPath` on Aatrox's q-data, cached 1 h. A lane whose q-data fails is skipped. Extras from the same q-data: `item1`…`item5` → `itemSlots` (rows `[id, wr, pickRate, games, avgMinute]`; `avgMinute` → `minute`; Blitz has none → null), `popularItem` → `items`, `runes.stats` → `runeStats` (shard keys: unsuffixed 5001/5005/5007/5008/5011/5013 are offense or defense, `f`-suffixed 5001f/5008f/5010f are flex; 5010 is flex-only), `graph` → `history` (`dates[35]`, `wr/pr/br/n` per rank; `emerald_plus` = `emerald` + `diamond_plus`, games-weighted). wins = round(wr% × games). Each extra is validated on its own: a malformed one becomes empty with a warning, the core build survives.
- **Failures:** a failing source is skipped; the others still save. Blitz and lolalytics skip a bad role only; op.gg fails whole.
- **Fixtures:** adapters test against trimmed saved responses (one champion, one region/rank/role), not live calls.

## Tier list + matchups (spike 2026-12-10)

> Method: probed via WebFetch (fetch + LLM summary), not raw curl. Key names and counts are summarised, not byte-verified. Values and field meanings are unverified unless stated. Patch 16.24 live.

**Curl-verified 2026-12-10 (browser User-Agent, Aatrox 266, patch 16_23):**
- u.gg `rankings` / `matchups` / `counters` all 200 (405 KB / 3.27 MB / 746 KB). `rankings[12 world][17 emerald+][4 top]` starts `[92801, 185013, ...]`: looks like `[wins, games, ...]` (50.2%). `matchups[12][17][4]` = `[records[], updatedAt]`, each record 15 numbers starting `[opponentKey, ?, ?, ...]` with large signed sums after (likely gold/XP/CS diff totals); decode against a known matchup before trusting.
- op.gg tier endpoint `.../api/{REGION}/champions/ranked?tier={tier}` works for `GLOBAL` and `KR`; `&version=16.23` returns the previous patch (`meta.version`). Each `data[]` champion has `average_stats` and `positions[]` with `stats { play, win_rate, pick_rate, role_rate, ban_rate, kda, tier_data { tier, rank, rank_prev, rank_prev_patch } }`, `roles[]` and **`counters[] { champion_id, play, win }`** per position. So one call per region × tier × patch gives the whole tier list plus matchup win rates; lane diffs come only from u.gg.

### u.gg

1. **Manifest:** 203 patch keys. `16_24` and `16_23` both list `rankings`, `matchups`, `counters` = `1.5.0`. The launch-day 403 noted above no longer applies.
2. **Rankings:** `https://stats2.u.gg/lol/1.5/rankings/{patch}/ranked_solo_5x5/{championKey}/{version}.json` → 200 (~405k chars). Root `"1"`–`"4"` → rank `"1"`–`"17"` (no `9`, matches rank map) → role `"1"`–`"5"` → records of 20 positional fields; index 12 = `[id, n, m][]`. Meanings unverified.
   - Without championKey (`.../rankings/16_23/ranked_solo_5x5/{version}.json`) → 403.
3. **Matchups:** `.../lol/1.5/matchups/{patch}/ranked_solo_5x5/{championKey}/{version}.json` → 200 (~3.27M chars). Root `"1"`–`"8"` → `"1"`–`"5"` → `[records[], updatedAt]`. Records = 15 unnamed numbers. Opponent id / games / wins positions unverified. No named lane gold/CS/XP seen.
4. **Counters:** `.../lol/1.5/counters/{patch}/ranked_solo_5x5/{championKey}/{version}.json` → 200 (~746k chars). Root `"1"`–`"17"` (no `9`) → `"1"`–`"5"` → arrays of 4-number records `[id, type, x, y]`. Meaning unverified.
- Fetches/patch: 170 champs × 3 files ≈ 510 (+ refresh). Matchups is the heavy file.
- Regions: region not in file path, so presumably inside the payload (ids 1–18 per table above). Unverified.
- Brackets: rank ids per table above. Unverified in these files.
- Prev patch: manifest keeps history back to `8_12`. Files for `16_23` returned 200.

### op.gg

1. **Tier list:** `https://lol-api-champion.op.gg/api/GLOBAL/champions/ranked?tier=emerald_plus` → 200 JSON (~175k chars). `data[]` entries: `id`, `is_rotation`, `is_rip`, `average_stats`, `positions` (per-role stats). Other top-level keys unverified (read truncated).
2. **Build payload:** `.../champions/ranked/266/TOP?tier=emerald_plus` → top-level `data`, `meta` (`meta.version` = `16.24`). `data` keys: `summary`, `summoner_spells`, `core_items`, `mythic_items`, `boots`, `starter_items`, `last_items`, `rune_pages`, `runes`, `skill_masteries`, `skills`, `skill_evolves`, `trends`, `game_lengths`, `counters`. `summary.positions[].counters` also present. **No `matchups` key. No lane gold/CS/XP fields.**
3. **Per-matchup endpoint:** not found. Guessed path not probed. Lead only: OP.GG official MCP `https://mcp-api.op.gg/mcp`, tool `lol_get_lane_matchup_guide` (search snippet, not probed).
- Fetches/patch: tier list is 1 per region × tier (all champs). Build counters = 1 per champ × role × tier × region.
- Prev patch: unverified.

### lolalytics

1. `https://lolalytics.com/lol/aatrox/build/` → 200 HTML. Data slots show "Loading...", so data is client-side. XHR endpoint not visible in HTML. Lane pages exist: `/lol/{champ}/vs/{champ2}/build/`.
2. No documented API found. Unofficial PyPI wrapper `lolalytics-api` exists (not inspected).
- **Blocker:** need XHR capture from a browser (devtools or browser-use) on `build/` and `vs/` pages.

### Blitz

- `https://blitz.gg/lol/tierlist` → 403 to WebFetch. No public endpoint found in search. **Unknown.**

### xdx.gg

- `https://xdx.gg/lol/champions/aatrox/` → 403. **Unknown.**

### deeplol

- `https://www.deeplol.gg/champions/aatrox` → 200 HTML, but it rendered a match-search page (Korean title). No endpoint URLs in content. **Unknown.**

### Gaps

- No raw-byte verification of any u.gg file. Need one curl per file to confirm record layouts (decode rankings/matchups/counters indices against known Aatrox stats).
- Blitz, xdx.gg and deeplol need browser network capture (403 / no endpoints visible via WebFetch).

## Tier list + matchups (built, curl-verified 2026-12-10)

Corrects the spike above where they differ. Adapters: `apps/worker/src/tiers/{ugg,opgg,blitz,lolalytics,deeplol}.ts` behind `TierSource` (`packages/shared/src/tiers.ts`); fixtures under `apps/worker/src/tiers/fixtures/`.

### u.gg `rankings` file

`data[region][rank][role]` = one 20-field record. Root keys are **regions** (ids 1–18, same map as builds), not 1–4. Used ids: region `12` world → GLOBAL, `3` KR, `2` EUW, `1` NA, `4` EUNE; rank `8` all, `17` emerald+, `11` diamond+, `14` master+; roles `1`–`5` = Jungle, Support, Bottom, Top, Mid (builds map).

| Index | Meaning | Check |
|---|---|---|
| 0 | wins | Aatrox world / emerald+ / top = 92 801 |
| 1 | games | 185 013 → 50.2%, matches the u.gg overview |
| 12 | counters `[opponentKey, opponentWins, games][]` | not used (matchups file is richer) |
| 13 | same in every role (likely total matches) | unused, unverified |
| 19 | likely bans | unused, unverified |

### u.gg `matchups` file

`data[region][rank][role] = [records[], updatedAt]`. Each record is 15 numbers **from the opponent's side**:
`[opponentKey, opponentWins, games, xpDiff15Sum, goldDiff15Sum, duoGold, csDiff15Sum, duoCs, jungleCs, killDiff, duoKill, duoXp, carry%, duoCarry, teamGoldDiff]`.
Checks: Σ index 1 over Aatrox top = 92 212 = Aatrox losses (185 013 − 92 801); Singed's file holds `[266, 951, 2052, +1436930, +729064, 0, −3815, …]`, the exact mirror of Aatrox's `[27, 1101, 2052, −1436930, −729064, 0, 3815, …]`; op.gg counters (Aatrox vs Singed 1053 W / 2308 = 45.6%) agree with u.gg (46.3%). Duo fields are 0 in top lane, which fixes the layout. XP-before-gold order follows a community parser (the two can't be told apart by sign).
The adapter flips each record to the champion's side: wins = games − opponentWins, @15 diffs = −sum / games (per-game mean). Records under 5 games are dropped.

### op.gg tier endpoint

`https://lol-api-champion.op.gg/api/{GLOBAL|KR|EUW|NA|EUNE}/champions/ranked?tier={all|emerald_plus|diamond_plus|master_plus}&version={patch}`. Always send `version`: without it regional endpoints answer the previous patch while GLOBAL answers the current one. An unknown version answers op.gg's default patch (`meta.version` ≠ asked → skipped); a region that hasn't opened the patch answers 422 (skipped, the rest kept).
`meta { version, cached_at, match_count }`; `data[].positions[] { name TOP|JUNGLE|MID|ADC|SUPPORT, stats { play, win_rate, pick_rate (= play / (match_count/10)), role_rate, ban_rate, kda, tier_data { tier, rank, rank_prev, rank_prev_patch } }, counters[3] { champion_id, play, win } }` — `win` is this champion's wins. Used: play, win_rate, pick_rate, ban_rate, counters (as matchups without lane stats). op.gg's own tier/rank are not used.

### lolalytics `ep=list` + `ep=counter` (curl-verified 2026-12-11)

Plain JSON on `https://a1.lolalytics.com/mega/?v=1&queue=ranked`. Params: tier `all|emerald_plus|diamond_plus|master_plus`, region `all|kr|euw|na|eune`, lane `top|jungle|middle|bottom|support`, `patch=16.24`. Previous patches work; an unknown patch answers HTTP 200 `{ "status": 404 }`.
1. **Tier rows:** `&ep=list&patch=&lane=&tier=&region=` → `{ avgWr, analysed, cid: { [championKey]: { games, wr, pr, br, pctLane, tier, rank, … } } }`: every champion in that lane. Rates are percents; `pctLane` = share of the champion's games in the lane. 5 lanes × 4 brackets × 5 regions = 100 calls per patch.
2. **Matchups:** `&ep=counter&patch=&c={slug}&lane=&tier=&region=` → `stats { avgWr, … }`, `counters[] { cid, vsWr, n, d1, d2, allWr }`: same-lane opponents (`vslane` changes the opponent lane); `vsWr` = the asked champion's win rate over `n` games. `c` takes the slug (`aatrox`), not the key; slugs come from the build adapter's lookup. Pulled for **GLOBAL only** (decided 2026-12-11; u.gg covers the regions), and only for lanes at ≥ 5% of the champion's games in that bracket: ≈ 230 champion-lanes × 4 brackets ≈ 920 calls per patch (all regions would be ≈ 4 600). No lane @15 stats.
3. **Win-rate shift:** lolalytics' average win rate sits above 50% (`avgWr` 51.36 in Emerald+ on 16.24; its sample leans to the bracket's own players). Every rate is shifted down by `avgWr − 50` before it becomes wins, for tier rows and matchups alike, so it doesn't lift the merged win rates.

### Blitz `champion_postmatch_stats` (curl-verified 2026-12-11)

`https://data.v2.iesdev.com/api/v1/query_objects/prod/lol/champion_postmatch_stats?queue_id=RANKED_SOLO_5X5&region={WORLD|KR|EUW|NA|EUNE}&columns=…`: the call blitz.gg's tier list page makes in the browser. Without a `tier` filter, one call answers every rank of the region (5 calls per run). Rows: `champion_id`, `individual_position` (TOP JUNGLE MIDDLE BOTTOM UTILITY, plus ALL), `patch`, `tier`, `filters`, `games`, `win_rate`, `pick_rate`, `champion_ban_rate`, plus postmatch stat blobs (trimmed with `columns`).
- Regional calls suffix every `filters` value with `_region` (`rank_plus_individual_position_region`); WORLD doesn't.
- `filters = rank_plus_individual_position` rows with tier `EMERALD+` / `DIAMOND+` / `MASTER+` map to those brackets as they are (`PLATINUM+` unused).
- **ALL** = the 10 single-rank rows (`rank_individual_position`, IRON … CHALLENGER) summed per champion × role; pick/ban rate null there. `tier=ALL` itself has only role-less rows.
- **Newest patch only:** a `patch` filter is refused (`invalid_filter_combination`), so the previous patch gets no Blitz rows. No matchups.

### deeplol (curl-verified 2026-12-11)

`/champion/rank?tier=&platform_id=KR&game_version=` lists tier and win/pick/ban rate per lane, but `games` is always 0 and every platform except KR answers 500, so it isn't used. The tier adapter reads `/champion/build` (KR only) → `build_by_lane.{Top|Jungle|Middle|Bot|Supporter}.games / win_rate`: one call per champion × bracket, brackets `Emerald%2B`, `Diamond%2B`, `Master%2B` only (`All` has no lane rows), ≈ 510 calls per patch. Patches from `/champion/version?cnt=3` → `game_version_list`. Matchups: `/matchup/matchup_stats?champion_id=&enemy_champion_id=` is per pair with tiny samples (Aatrox vs Singed: 43 games); not used.

### xdx.gg

No tier list of its own: `xdx.gg/lol/tierlist` is a 404 page and the site nav links to lolalytics' tier list. No tier adapter.

### Merge + tier formula (`apps/worker/src/tiers/merge.ts`)

Per champion × role × bracket × region × patch:
1. **Games-weighted merge:** games and wins add up across sources; pick/ban rate come from op.gg only (null when op.gg doesn't have the row); lane @15 from the crawler when primary for the pairing, else the source with the most games that has it. Roles under 5% of a champion's games in a source are off-role picks and dropped. Crawler rules (≥ 200 games per row, pooled below): [DATA_SOURCES.md](DATA_SOURCES.md#riot-crawler-rules).
2. **Score** = 100 · (shrunk WR − 0.5) + 15 · pick share + 5 · ban rate. Shrunk WR = (wins + 500) / (games + 1000) on the games used (every champion gets 1000 extra games at 50%, so 400-game off-role picks can't top the list). Pick share = pooled games / matches in the role (Σ role games / 2). Ban rate 0 without op.gg.
3. **Tier** by percentile of score within the role: top 3% S+, then <15% S, <35% A, <65% B, <85% C, rest D.
4. **Rank** = order by tier, then win rate (the table's default sort). **Rank change** = previous patch's rank − this rank from our own stored previous patch (null when it wasn't stored).
5. **Counters** = the 3 worst matchups with ≥ max(20, 1% of the champion's role games), judged on pooled games.
6. Matchups are kept only for on-role tier rows, ≥ 5 games.

Low-sample tags: tier row < 1000 games (dimmed + "Low"), matchup < 100 games (Best/Worst rank only matchups with 100+ unless none have), a player's own record < 10 games.

Refresh: one `tiers:all` job every 24 h (queue `tiers`, 1 request/s shared across sources). Previous patch first, fetched only while not stored (then frozen), then the current patch; each patch replaces its rows in one transaction. Keeps the 2 newest Data Dragon patches. Calls per patch: u.gg ≈ 2 × 170, op.gg 20, Blitz 5 (newest patch only), lolalytics 100 + ≈ 920, deeplol ≈ 510; ≈ 1 900 in all, ~32 min per patch at 1 request/s (a run that also pulls the previous patch takes ~1 h).
