import type { Rank, RankQueue } from '@towerdive/shared'

const ROMAN = ['I', 'II', 'III', 'IV'] as const
const APEX = new Set(['MASTER', 'GRANDMASTER', 'CHALLENGER'])

/** A rank from a site's loose fields; null when it has no tier (unranked). Apex tiers have no division. */
export function queueRank(
  queue: RankQueue,
  tier: string | null | undefined,
  division: string | number | null | undefined,
  lp: number,
  wins: number,
  losses: number,
): Rank | null {
  const t = (tier ?? '').toUpperCase()
  if (!t) return null
  const d = typeof division === 'number' ? ROMAN[division - 1] : division
  return {
    queue,
    tier: t as Rank['tier'],
    division: APEX.has(t) ? null : (d as Rank['division']),
    lp,
    wins,
    losses,
  }
}

export const soloRank = (...a: [string, string | number, number, number, number]) => queueRank('RANKED_SOLO_5x5', ...a)
