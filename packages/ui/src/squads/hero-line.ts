import { SQUAD_BEST_MIN_GAMES, type SquadMemberStats, type SquadPair, type SquadTotals } from '@towerdive/shared'

export type HeroLineInput = {
  totals: SquadTotals
  members: readonly SquadMemberStats[]
  pairs: readonly SquadPair[]
}

const isBotDuo = (members: readonly SquadMemberStats[]): boolean => {
  if (members.length !== 2) return false
  const roles = new Set(members.map((m) => m.setRole ?? m.autoRole))
  return roles.has('BOTTOM') && roles.has('UTILITY')
}

/** Cheeky generated hero lead line for a squad page. Plain data, lightly playful, never toxic or mocking rank. */
export function squadHeroLine({ totals, members, pairs }: HeroLineInput): string {
  if (totals.games === 0) return 'Fresh squad. Nothing to brag about yet.'

  const wl = `${totals.wins}–${totals.losses}`
  const wr = totals.winRate ?? 0

  if (members.length === 2) {
    if (totals.games >= SQUAD_BEST_MIN_GAMES) {
      if (wr >= 60) {
        return isBotDuo(members)
          ? `${wl} together. Never split this bot lane up.`
          : `${wl} together. Never split this duo up.`
      }
      if (wr <= 40) return `${wl} together. Still queueing though.`
    }
    return totals.games === 1 ? `${wl} together so far.` : `${wl} together across ${totals.games} games.`
  }

  const best = pairs.find((p) => p.best && p.games >= SQUAD_BEST_MIN_GAMES)
  if (best) {
    const [a, b] = best.members
    const pairWl = `${best.wins}–${best.losses}`
    if (best.winRate >= 60) return `${a.gameName} and ${b.gameName} are ${pairWl} together. Never split them up.`
    if (best.winRate >= 50) return `${a.gameName} and ${b.gameName} lead the squad at ${pairWl} together.`
    return `${a.gameName} and ${b.gameName} hold the best record together at ${pairWl}.`
  }

  return totals.games === 1 ? `${wl} together so far.` : `${wl} together across ${totals.games} games.`
}
