import type { SquadMemberStats, SquadPair, SquadTotals } from '@towerdive/shared'
import { describe, expect, it } from 'vitest'
import { squadHeroLine } from './hero-line.ts'

function makeMember(name: string, role: SquadMemberStats['setRole'] = null): SquadMemberStats {
  return {
    riotIdKey: `${name.toLowerCase()}#euw`,
    slug: `${name.toLowerCase()}-euw`,
    gameName: name,
    tagLine: 'EUW',
    profileIconId: 1,
    puuid: `p-${name}`,
    setRole: role,
    autoRole: role,
    games: 10,
    wins: 6,
    losses: 4,
    winRate: 60,
    kills: 5,
    deaths: 3,
    assists: 7,
    kda: 4,
    damageShare: 20,
    topChamps: [],
  }
}

function makePair(a: SquadMemberStats, b: SquadMemberStats, wins: number, losses: number, best: boolean): SquadPair {
  const games = wins + losses
  return {
    members: [a, b],
    games,
    wins,
    losses,
    winRate: games ? Math.round((wins / games) * 100) : 0,
    best,
  }
}

const totals = (wins: number, losses: number): SquadTotals => {
  const games = wins + losses
  return { games, wins, losses, remakes: 0, winRate: games ? Math.round((wins / games) * 100) : null }
}

describe('squadHeroLine', () => {
  it('returns the fresh-squad line when there are no decided games', () => {
    const members = [makeMember('Nightlane'), makeMember('Pebble')]
    expect(squadHeroLine({ totals: totals(0, 0), members, pairs: [] })).toBe('Fresh squad. Nothing to brag about yet.')
  })

  it('calls out a hot bot-lane duo', () => {
    const members = [makeMember('Velvet', 'BOTTOM'), makeMember('Pebble', 'UTILITY')]
    expect(squadHeroLine({ totals: totals(13, 5), members, pairs: [] })).toBe(
      '13–5 together. Never split this bot lane up.',
    )
  })

  it('calls out a hot non-bot duo', () => {
    const members = [makeMember('Nightlane', 'JUNGLE'), makeMember('Kasumi', 'MIDDLE')]
    expect(squadHeroLine({ totals: totals(8, 2), members, pairs: [] })).toBe('8–2 together. Never split this duo up.')
  })

  it('keeps losing duo lines light and non-toxic', () => {
    const members = [makeMember('Nightlane', 'JUNGLE'), makeMember('Pebble', 'UTILITY')]
    expect(squadHeroLine({ totals: totals(2, 6), members, pairs: [] })).toBe('2–6 together. Still queueing though.')
  })

  it('highlights the best pair on a 3+ member squad when >= 3 games', () => {
    const a = makeMember('Nightlane', 'JUNGLE')
    const b = makeMember('Pebble', 'UTILITY')
    const c = makeMember('Kasumi', 'MIDDLE')
    expect(
      squadHeroLine({
        totals: totals(53, 33),
        members: [a, b, c],
        pairs: [makePair(a, b, 13, 5, true)],
      }),
    ).toBe('Nightlane and Pebble are 13–5 together. Never split them up.')
  })

  it('falls back to a plain record line when no pair qualifies as best', () => {
    const a = makeMember('Nightlane')
    const b = makeMember('Pebble')
    const c = makeMember('Kasumi')
    expect(
      squadHeroLine({
        totals: totals(2, 1),
        members: [a, b, c],
        pairs: [makePair(a, b, 1, 1, false)],
      }),
    ).toBe('2–1 together across 3 games.')
  })
})
