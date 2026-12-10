import type { Rank } from '@towerdive/shared'

const ROMAN = ['I', 'II', 'III', 'IV'] as const
const APEX = new Set(['MASTER', 'GRANDMASTER', 'CHALLENGER'])

/** A Solo/Duo rank from a site's loose fields; null when it has no tier (unranked). Apex tiers have no division. */
export function soloRank(
  tier: string,
  division: string | number,
  lp: number,
  wins: number,
  losses: number,
): Rank | null {
  const t = tier.toUpperCase()
  if (!t) return null
  const d = typeof division === 'number' ? ROMAN[division - 1] : division
  return {
    queue: 'RANKED_SOLO_5x5',
    tier: t as Rank['tier'],
    division: APEX.has(t) ? null : (d as Rank['division']),
    lp,
    wins,
    losses,
  }
}
