import { expect, test } from 'vitest'
import { THEMES } from '../themes/registry.ts'
import { championRegion } from './champion-region.ts'

const DD = 'https://ddragon.leagueoflegends.com'

test('every Data Dragon champion maps to a champion-region theme', { timeout: 20_000 }, async () => {
  const [version] = (await (await fetch(`${DD}/api/versions.json`)).json()) as string[]
  const { data } = (await (await fetch(`${DD}/cdn/${version}/data/en_US/champion.json`)).json()) as {
    data: Record<string, { id: string; key: string }>
  }
  const regions = new Set<string>(THEMES.filter((t) => t.group === 'champion').map((t) => t.id))
  const champions = Object.values(data)
  expect(champions.length).toBeGreaterThan(160)
  const unmapped = champions.filter((c) => !championRegion(c.id)).map((c) => c.id)
  expect(unmapped, 'add new champions to champion-region.ts').toEqual([])
  for (const c of champions) expect(regions).toContain(championRegion(c.id))
})

test('lookups ignore case; unknown ids are null', () => {
  expect(championRegion('Sion')).toBe('noxus')
  expect(championRegion('tahmkench')).toBe('runeterra')
  expect(championRegion('Zoe')).toBe('targon')
  expect(championRegion('Teemo')).toBe('bandle')
  expect(championRegion('NotAChampion')).toBeNull()
})
