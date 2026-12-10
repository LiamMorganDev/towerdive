import { expect, test } from 'vitest'
import { throttled } from './fetch.ts'
import opggTiers from './fixtures/opgg-tiers-global-emerald-16.23.json' with { type: 'json' }
import matchups from './fixtures/ugg-matchups-266.json' with { type: 'json' }
import rankings from './fixtures/ugg-rankings-266.json' with { type: 'json' }
import { createOpgg, type OpggTiers, opggTiersUrl, parseOpggTiers } from './opgg.ts'
import { createUgg, parseUggMatchups, parseUggRankings, type UggMatchups, type UggRankings } from './ugg.ts'

test('u.gg rankings: [wins, games] per region × rank × role (Aatrox top, world emerald+ = 50.2%)', () => {
  const rows = parseUggRankings(266, '16_23', rankings as unknown as UggRankings)
  const top = rows.find((r) => r.region === 'GLOBAL' && r.bracket === 'EMERALD_PLUS' && r.role === 'TOP')
  expect(top).toMatchObject({ source: 'ugg', patch: '16.23', games: 185013, wins: 92801, pickRate: null })
  expect(new Set(rows.map((r) => `${r.region}/${r.bracket}`))).toEqual(
    new Set(['GLOBAL/EMERALD_PLUS', 'GLOBAL/MASTER_PLUS', 'KR/EMERALD_PLUS', 'KR/MASTER_PLUS']),
  )
})

test('u.gg matchups: flips the opponent-side record to the champion side', () => {
  const rows = parseUggMatchups(266, '16_23', matchups as unknown as UggMatchups)
  // Raw record [27, 1101, 2052, -1436930, -729064, 0, 3815, ...]: Singed won 1101 of 2052.
  const singed = rows.find((r) => r.opponentKey === 27 && r.role === 'TOP')
  expect(singed).toMatchObject({ games: 2052, wins: 951, region: 'GLOBAL', bracket: 'EMERALD_PLUS' })
  expect(singed?.goldAt15).toBeCloseTo(729064 / 2052)
  expect(singed?.xpAt15).toBeCloseTo(1436930 / 2052)
  expect(singed?.csAt15).toBeCloseTo(-3815 / 2052)
  // Under 5 games is never stored.
  expect(rows.some((r) => r.opponentKey === 888)).toBe(false)
})

test('op.gg tier list: win/pick/ban per position + counters as matchups', () => {
  const { tiers, matchups: ms } = parseOpggTiers('GLOBAL', 'EMERALD_PLUS', opggTiers as OpggTiers)
  const top = tiers.find((t) => t.championKey === 266 && t.role === 'TOP')
  expect(top).toMatchObject({ source: 'opgg', patch: '16.23', games: 245512, pickRate: 0.0636725, banRate: 0.0686793 })
  expect(top?.wins).toBe(Math.round(245512 * 0.499866))
  expect(ms.find((m) => m.championKey === 266 && m.opponentKey === 27)).toMatchObject({
    role: 'TOP',
    games: 2308,
    wins: 1053,
    goldAt15: null,
  })
})

test('op.gg adapter skips calls answered with another patch, and returns null when none match', async () => {
  const urls: string[] = []
  const src = createOpgg(async (url) => {
    urls.push(url)
    if (url.includes('/EUW/')) throw new Error('422')
    return url.includes('GLOBAL') && url.includes('emerald_plus')
      ? opggTiers
      : { ...opggTiers, meta: { version: '16.22' } }
  })
  const r = await src.fetchPatch('16.23', [])
  expect(urls).toHaveLength(20) // 5 regions × 4 brackets
  expect(new Set(r?.tiers.map((t) => t.region))).toEqual(new Set(['GLOBAL']))
  expect(
    await createOpgg(async () => ({ ...opggTiers, meta: { version: '16.22' } })).fetchPatch('16.23', []),
  ).toBeNull()
  expect(opggTiersUrl('KR', 'MASTER_PLUS', '16.24')).toBe(
    'https://lol-api-champion.op.gg/api/KR/champions/ranked?tier=master_plus&version=16.24',
  )
})

test('u.gg adapter: null before the patch is published; one champion failing keeps the rest', async () => {
  const manifest = { '16_23': { rankings: '1.5.0', matchups: '1.5.0' } }
  expect(await createUgg(async () => manifest).fetchPatch('16.24', [266])).toBeNull()
  const src = createUgg(async (url) => {
    if (url.includes('versions')) return manifest
    if (url.includes('/999/')) throw new Error('403')
    return url.includes('rankings') ? rankings : matchups
  })
  const r = await src.fetchPatch('16.23', [266, 999])
  expect(r?.tiers.length).toBeGreaterThan(0)
  await expect(src.fetchPatch('16.23', [999])).rejects.toThrow(/every champion failed/)
})

test('throttled fetch spaces calls by the gap', async () => {
  const waits: number[] = []
  const f = throttled(
    async (u) => u,
    1000,
    async (ms) => void waits.push(ms),
  )
  await Promise.all([f('a'), f('b'), f('c')])
  expect(waits).toHaveLength(2)
  expect(waits[1]).toBeGreaterThan(waits[0] ?? 0)
})
