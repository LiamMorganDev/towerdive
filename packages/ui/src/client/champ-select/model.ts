import type { LcuChampSelectDetail } from '@towerdive/shared'
import { championComp } from '../../lib/champion-comp.ts'

/** Where champ select is, as the page leads with it (decision 2: the lead module swaps per stage). */
export type CsStage = 'plan' | 'ban' | 'pick' | 'locked' | 'final'

export function stageOf(d: LcuChampSelectDetail): CsStage {
  if (d.timerPhase === 'FINALIZATION' || d.timerPhase === 'GAME_STARTING') return 'final'
  if (d.timerPhase === 'PLANNING') return 'plan'
  if (d.banAction && !d.banAction.completed) return 'ban'
  return d.locked ? 'locked' : 'pick'
}

/** Phase stepper (Bans → Picks → Finalize): the current step's index; planning is before the first. */
export const stepOf = (s: CsStage) => ({ plan: -1, ban: 0, pick: 1, locked: 1, final: 2 })[s]

/** Data Dragon champion fields the comp read needs. */
export type CompChampion = {
  key: number
  tags: string[]
  info: { attack: number; defense: number; magic: number }
}

/** Radar axes in drawing order. */
export const COMP_AXES = ['AD', 'AP', 'Frontline', 'CC', 'Engage'] as const

/**
 * One team's comp read, each axis 0–1: AD / AP = share of Data Dragon attack vs magic, Frontline from Tank / Fighter
 * tags + defense, CC + Engage from the curated map (summed, capped). Empty team → all 0. Pure.
 */
export function compAxes(team: CompChampion[]): number[] {
  if (!team.length) return COMP_AXES.map(() => 0)
  const attack = team.reduce((s, c) => s + c.info.attack, 0)
  const magic = team.reduce((s, c) => s + c.info.magic, 0)
  const dmg = attack + magic || 1
  const front = team.reduce(
    (s, c) => s + (c.tags.includes('Tank') ? 0.6 : c.tags.includes('Fighter') ? 0.3 : 0) + c.info.defense / 25,
    0,
  )
  const cc = team.reduce((s, c) => s + (championComp(c.key)?.cc ?? 0), 0)
  const engage = team.reduce((s, c) => s + (championComp(c.key)?.engage ?? 0), 0)
  const cap = (v: number) => Math.min(1, v)
  return [attack / dmg, magic / dmg, cap(front / 2.5), cap(cc / 15), cap(engage / 15)]
}
