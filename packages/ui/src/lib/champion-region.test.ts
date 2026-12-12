import { describe, expect, it, test } from 'vitest'
import { THEMES } from '../themes/registry.ts'
import { championRegion, nextAutoTheme } from './champion-region.ts'

const DD = 'https://ddragon.leagueoflegends.com'

test('every Data Dragon champion maps to a champion-region theme', { timeout: 20_000 }, async () => {
  const [version] = (await (await fetch(`${DD}/api/versions.json`)).json()) as string[]
  const { data } = (await (await fetch(`${DD}/cdn/${version}/data/en_US/champion.json`)).json()) as {
    data: Record<string, { id: string; key: string }>
  }
  const regions = new Set<string>(THEMES.filter((t) => t.group === 'champion').map((t) => t.id))
  const champions = Object.values(data)
  expect(champions.length).toBeGreaterThan(160)
  const unmapped = champions.filter((c) => !championRegion(Number(c.key))).map((c) => c.id)
  expect(unmapped, 'add new champions to champion-region.ts').toEqual([])
  for (const c of champions) expect(regions).toContain(championRegion(Number(c.key)))
})

test('lookups by champion key; unknown keys are null', () => {
  expect(championRegion(14)).toBe('noxus') // Sion
  expect(championRegion(223)).toBe('runeterra') // Tahm Kench
  expect(championRegion(142)).toBe('targon') // Zoe
  expect(championRegion(17)).toBe('bandle') // Teemo
  expect(championRegion(99999)).toBeNull()
})

describe('nextAutoTheme', () => {
  it('follows the hover in champ select, holds through the game, clears after', () => {
    expect(nextAutoTheme(null, 'ChampSelect', 0)).toBeNull()
    expect(nextAutoTheme(null, 'ChampSelect', 103)).toBe('ionia') // Ahri
    expect(nextAutoTheme(null, 'ChampSelect', 99999)).toBe('runeterra') // newer than the map
    expect(nextAutoTheme('ionia', 'ChampSelect', 0)).toBe('ionia')
    expect(nextAutoTheme('ionia', 'GameStart', null)).toBe('ionia')
    expect(nextAutoTheme('ionia', 'InProgress', undefined)).toBe('ionia')
    expect(nextAutoTheme('ionia', 'WaitingForStats', null)).toBeNull()
    expect(nextAutoTheme('ionia', 'Lobby', null)).toBeNull() // dodge
    expect(nextAutoTheme('ionia', null, null)).toBeNull() // client closed
  })
})
