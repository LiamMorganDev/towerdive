import type { SkillOrder } from '@towerdive/shared'

export type SkillKey = 'Q' | 'W' | 'E' | 'R'
/** Current ability levels (Live Client Data `activeplayer.abilities.{Q,W,E,R}.abilityLevel`). */
export type Abilities = Record<SkillKey, number>
/** What the in-game overlay shows; `null` hides it. */
export type SkillBadgeData = { key: SkillKey; level: number; maxOrder: SkillKey[]; showMax: boolean }

export const unspentPoints = (level: number, a: Abilities) => level - (a.Q + a.W + a.E + a.R)

/** R at 6 / 11 / 16 (max 1 / 2 / 3); a basic up to ceil(level / 2), max 5. */
function canLevel(key: SkillKey, level: number, a: Abilities): boolean {
  if (key === 'R') return a.R < (level >= 16 ? 3 : level >= 11 ? 2 : level >= 6 ? 1 : 0)
  return a[key] < Math.min(5, Math.ceil(level / 2))
}

/**
 * The ability to level next: the first step of the plan not yet taken that is legal now (adapts to an off-plan
 * start), else the first legal key in the max order, then R. Null when no point is unspent or none is legal
 * (odd kits: Udyr, Aphelios, …).
 */
export function nextSkill(order: SkillOrder, level: number, a: Abilities): SkillKey | null {
  if (unspentPoints(level, a) <= 0) return null
  const planned: Abilities = { Q: 0, W: 0, E: 0, R: 0 }
  for (const k of order.levels) {
    planned[k]++
    if (planned[k] > a[k] && canLevel(k, level, a)) return k
  }
  return [...order.maxOrder, 'R' as const].find((k) => canLevel(k, level, a)) ?? null
}

/** The overlay payload: next key plus the max order, shown only until level 3. */
export function skillBadge(order: SkillOrder | null, level: number, a: Abilities): SkillBadgeData | null {
  const key = order && nextSkill(order, level, a)
  return order && key ? { key, level, maxOrder: [...order.maxOrder], showMax: level <= 3 } : null
}
