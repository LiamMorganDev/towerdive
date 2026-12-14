import { expect, test } from 'vitest'
import { championComp } from './champion-comp.ts'

const DD = 'https://ddragon.leagueoflegends.com'

test('every Data Dragon champion has CC + Engage values in range', { timeout: 20_000 }, async () => {
  const [version] = (await (await fetch(`${DD}/api/versions.json`)).json()) as string[]
  const { data } = (await (await fetch(`${DD}/cdn/${version}/data/en_US/champion.json`)).json()) as {
    data: Record<string, { id: string; key: string }>
  }
  const champions = Object.values(data)
  expect(champions.length).toBeGreaterThan(160)
  const missing = champions.filter((c) => !championComp(Number(c.key))).map((c) => c.id)
  expect(missing, 'add new champions to champion-comp.ts').toEqual([])
  for (const c of champions) {
    const v = championComp(Number(c.key))
    expect(v?.cc).toBeGreaterThanOrEqual(0)
    expect(v?.cc).toBeLessThanOrEqual(3)
    expect(v?.engage).toBeGreaterThanOrEqual(0)
    expect(v?.engage).toBeLessThanOrEqual(3)
  }
})

test('lookups by key; unknown keys are null', () => {
  expect(championComp(12)).toEqual({ cc: 3, engage: 3 }) // Alistar
  expect(championComp(99999)).toBeNull()
})
