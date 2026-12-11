import { type RuneStat, SHARDS } from '@towerdive/shared'

/** Stat shard names by id (they are not in runesReforged.json). */
export const SHARD: Record<number, string> = Object.fromEntries(Object.entries(SHARDS).map(([id, s]) => [id, s.name]))
/** Path under the Data Dragon `/cdn/img/` root. */
export const shardIconPath = (id: number) =>
  `perk-images/StatMods/${SHARDS[id]?.icon ?? 'StatModsAdaptiveForceIcon'}.png`
export const SHARD_ROWS = ['offense', 'flex', 'defense'] as const

/**
 * One row per shard id (it can sit in several slots). A game takes one shard per slot, so a slot's games never exceed
 * all games: `games` is the busiest slot's, which keeps pick share at or under 100% (summing slots would double-count).
 * The win rate stays games-weighted over every slot. `shard` is the slot that comes first in the client (offense, flex, defense).
 */
export function mergeShards(runes: RuneStat[]): RuneStat[] {
  const by = new Map<number, RuneStat[]>()
  for (const r of runes) if (r.shard) by.set(r.id, [...(by.get(r.id) ?? []), r])
  return [...by.values()].map((rows) => {
    const games = rows.reduce((a, r) => a + r.games, 0)
    const wins = rows.reduce((a, r) => a + r.wins, 0)
    const top = Math.max(...rows.map((r) => r.games))
    const first = rows.reduce((a, r) =>
      SHARD_ROWS.indexOf(r.shard ?? 'defense') < SHARD_ROWS.indexOf(a.shard ?? 'defense') ? r : a,
    )
    return { id: first.id, shard: first.shard, games: top, wins: games ? Math.round((wins / games) * top) : 0 }
  })
}
