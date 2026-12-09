# Build sources (PoC scrapers)

> Research spike, probed 2026-12-09 (live patch 16.24). PoC only; SPEC §2 rules apply: each source is one `BuildSource` adapter, private deploy only, fully replaced by the Riot crawler before public launch.
> These are undocumented internal endpoints. They can change without notice; adapters must validate every response with Zod and fail loud.

Both sources key everything by Riot ids (champion `key`, item, rune, summoner-spell ids), so no name mapping is needed beyond Data Dragon (`https://ddragon.leagueoflegends.com/api/versions.json`, `/cdn/{v}/data/en_US/champion.json` for key → name).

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

## Implications for the adapters

- **Patch mismatch:** early in a patch, op.gg has the new patch on thin samples and u.gg still has the old one. The merge must handle per-source patch and weight by sample size, not assume both sources share a patch.
- **Fetch budget:** u.gg ≈ 170 requests/patch (+ refresh every ~4 h); op.gg ≈ 170 × 5 roles × tiers × regions, so start with GLOBAL + `emerald_plus` only (~850 requests) and throttle (e.g. 1 req/s via BullMQ limiter).
- **Normalise to one shape:** both reduce to `{ games, wins, ids }` per block; skill order, runes (primary/sub style + 6 perks + 3 shards), items (starter / core / situational) and spells map cleanly.
- **Fixtures:** adapters test against trimmed saved responses (one champion, one region/rank/role), not live calls.
