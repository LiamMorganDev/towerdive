import type { ShardSlot } from './builds.ts'

/**
 * Stat shards (not in runesReforged.json): name, Data Dragon art file, description and the rows that offer them.
 */
export const SHARDS: Record<number, { name: string; icon: string; description: string; rows: ShardSlot[] }> = {
  5001: {
    name: 'Health Scaling',
    icon: 'StatModsHealthScalingIcon',
    description: '+10-180 Health (based on level)',
    rows: ['flex', 'defense'],
  },
  5005: { name: 'Attack Speed', icon: 'StatModsAttackSpeedIcon', description: '+10% Attack Speed', rows: ['offense'] },
  5007: { name: 'Ability Haste', icon: 'StatModsCDRScalingIcon', description: '+8 Ability Haste', rows: ['offense'] },
  5008: {
    name: 'Adaptive Force',
    icon: 'StatModsAdaptiveForceIcon',
    description: '+9 Adaptive Force',
    rows: ['offense', 'flex'],
  },
  5010: { name: 'Move Speed', icon: 'StatModsMovementSpeedIcon', description: '+2% Move Speed', rows: ['flex'] },
  5011: { name: 'Health', icon: 'StatModsHealthPlusIcon', description: '+65 Health', rows: ['defense'] },
  5013: {
    name: 'Tenacity and Slow Resist',
    icon: 'StatModsTenacityIcon',
    description: '+10% Tenacity and Slow Resist',
    rows: ['defense'],
  },
}
