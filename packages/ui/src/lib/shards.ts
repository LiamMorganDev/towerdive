/** Stat shard names and Data Dragon art (they are not in runesReforged.json). */
export const SHARD: Record<number, string> = {
  5001: 'Health Scaling',
  5005: 'Attack Speed',
  5007: 'Ability Haste',
  5008: 'Adaptive Force',
  5010: 'Move Speed',
  5011: 'Health',
  5013: 'Tenacity and Slow Resist',
}
export const SHARD_ICON: Record<number, string> = {
  5001: 'StatModsHealthScalingIcon',
  5005: 'StatModsAttackSpeedIcon',
  5007: 'StatModsCDRScalingIcon',
  5008: 'StatModsAdaptiveForceIcon',
  5010: 'StatModsMovementSpeedIcon',
  5011: 'StatModsHealthPlusIcon',
  5013: 'StatModsTenacityIcon',
}
/** Path under the Data Dragon `/cdn/img/` root. */
export const shardIconPath = (id: number) => `perk-images/StatMods/${SHARD_ICON[id] ?? 'StatModsAdaptiveForceIcon'}.png`
export const SHARD_ROWS = ['offense', 'flex', 'defense'] as const
