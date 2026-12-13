import type { TierRow } from '@towerdive/shared'
import { describe, expect, it } from 'vitest'
import { championCards, parseChampionsFilters } from './champions-page.tsx'

const row = (championId: string, role: TierRow['role'], tier: TierRow['tier'], games: number, wins: number) =>
  ({ championId, role, tier, games, wins }) as TierRow
const names = { Ahri: 'Ahri', Garen: 'Garen', Zed: 'Zed', Yuumi: 'Yuumi' }
const rows = [
  row('Ahri', 'MIDDLE', 'A', 1000, 520),
  row('Garen', 'TOP', 'S', 2000, 1020),
  row('Garen', 'MIDDLE', 'D', 100, 40),
  row('Zed', 'MIDDLE', 'A', 3000, 1590),
]

describe('championCards', () => {
  it('All: every champion once, in its most-played role; no data sorts last', () => {
    const c = championCards(rows, names, { role: 'ALL', sort: 'tier' }, '')
    expect(c.map((x) => [x.id, x.row?.role ?? null])).toEqual([
      ['Garen', 'TOP'],
      ['Zed', 'MIDDLE'],
      ['Ahri', 'MIDDLE'],
      ['Yuumi', null],
    ])
  })
  it('a role keeps only champions with a row there', () => {
    const c = championCards(rows, names, { role: 'MIDDLE', sort: 'win' }, '')
    expect(c.map((x) => x.id)).toEqual(['Zed', 'Ahri', 'Garen'])
  })
  it('filters by name and sorts A–Z', () => {
    expect(championCards(rows, names, { role: 'ALL', sort: 'az' }, 'a').map((x) => x.id)).toEqual(['Ahri', 'Garen'])
  })
})

describe('parseChampionsFilters', () => {
  it('falls back to All · Tier', () => {
    expect(parseChampionsFilters({ role: 'nope', sort: 'x' })).toEqual({ role: 'ALL', sort: 'tier' })
    expect(parseChampionsFilters({ role: 'top', sort: 'az' })).toEqual({ role: 'TOP', sort: 'az' })
  })
})
