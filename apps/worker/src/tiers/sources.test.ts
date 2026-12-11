import { expect, test } from 'vitest'
import { type BlitzPostmatch, blitzUrl, createBlitz, parseBlitz } from './blitz.ts'
import { createDeeplol, type DeeplolLanes, deeplolUrl, parseDeeplolLanes } from './deeplol.ts'
import blitz from './fixtures/blitz-postmatch-world-16.24.json' with { type: 'json' }
import deeplol from './fixtures/deeplol-build-266-kr-emerald-16.24.json' with { type: 'json' }
import counters from './fixtures/lolalytics-counter-266-top-emerald-16.24.json' with { type: 'json' }
import list from './fixtures/lolalytics-list-top-emerald-16.24.json' with { type: 'json' }
import {
  createLolalytics,
  type LolalyticsCounters,
  type LolalyticsList,
  lolalyticsCounterUrl,
  lolalyticsListUrl,
  parseLolalyticsCounters,
  parseLolalyticsList,
} from './lolalytics.ts'

test('lolalytics list: rates shifted down by its average-win-rate excess before becoming wins', () => {
  const rows = parseLolalyticsList('top', 'EMERALD_PLUS', 'GLOBAL', '16.24', list as LolalyticsList)
  const aatrox = rows.find((r) => r.championKey === 266)
  // 51.03% raw, average 51.36% → 49.67% of 30 927 games.
  expect(aatrox).toMatchObject({ source: 'lolalytics', role: 'TOP', games: 30927, pickRate: 0.0655, banRate: 0.07 })
  expect(aatrox?.wins).toBe(Math.round(30927 * 0.4967))
  expect(rows).toHaveLength(4)
})

test('lolalytics counters: champion-side win rate, normalized, under 5 games dropped', () => {
  const rows = parseLolalyticsCounters(266, 'top', 'EMERALD_PLUS', '16.24', counters as LolalyticsCounters)
  // Aatrox vs Udyr: 61.76% over 102 games → 60.40% after the 1.36-point shift.
  expect(rows.find((r) => r.opponentKey === 77)).toMatchObject({
    region: 'GLOBAL',
    role: 'TOP',
    games: 102,
    wins: Math.round(102 * 0.604),
    goldAt15: null,
  })
  expect(rows.every((r) => r.games >= 5)).toBe(true)
})

test('lolalytics adapter: 100 list calls, counters only for GLOBAL on-role lanes, null for an unserved patch', async () => {
  const urls: string[] = []
  const src = createLolalytics(async (url) => {
    urls.push(url)
    if (url.includes('q-data')) throw new Error('slug page not stubbed')
    if (url.includes('ep=counter')) return counters
    return url.includes('lane=top') ? list : { avgWr: 50, cid: {} }
  })
  const r = await src.fetchPatch('16.24', [])
  expect(urls.filter((u) => u.includes('ep=list'))).toHaveLength(100) // 5 regions × 4 brackets × 5 lanes
  expect(new Set(r?.tiers.map((t) => t.region))).toEqual(new Set(['GLOBAL', 'KR', 'EUW', 'NA', 'EUNE']))
  // Slug lookup failed, so no counters, but the tier rows survive.
  expect(r?.matchups).toEqual([])
  expect(await createLolalytics(async () => ({ status: 404 })).fetchPatch('16.25', [])).toBeNull()
  expect(lolalyticsListUrl('top', 'MASTER_PLUS', 'KR', '16.24')).toBe(
    'https://a1.lolalytics.com/mega/?v=1&queue=ranked&ep=list&patch=16.24&lane=top&tier=master_plus&region=kr',
  )
  expect(lolalyticsCounterUrl('aatrox', 'top', 'ALL', '16.24')).toContain('&c=aatrox&lane=top&tier=all&region=all')
})

test('blitz: X+ rows as they are, ALL = every single rank summed per role', () => {
  const rows = parseBlitz('GLOBAL', '16.24', blitz as BlitzPostmatch)
  const em = rows.find((r) => r.championKey === 266 && r.role === 'TOP' && r.bracket === 'EMERALD_PLUS')
  expect(em).toMatchObject({ source: 'blitz', region: 'GLOBAL', games: 11694 })
  expect(em?.pickRate).toBeCloseTo(0.0347, 3)
  const all = rows.find((r) => r.championKey === 266 && r.role === 'TOP' && r.bracket === 'ALL')
  // Iron 879 + Bronze 3169 + Silver 5281 + Gold 7297 + Plat 7826 + Emerald 6598 + Diamond 3146 + Master 1842 + GM 82 + Chall 26.
  expect(all).toMatchObject({ games: 36146, pickRate: null, banRate: null })
  expect(new Set(rows.map((r) => r.bracket))).toEqual(new Set(['ALL', 'EMERALD_PLUS', 'DIAMOND_PLUS', 'MASTER_PLUS']))
  expect(parseBlitz('GLOBAL', '16.23', blitz as BlitzPostmatch)).toEqual([])
  // Regional calls name the same filters with a `_region` suffix.
  const regional = { data: blitz.data.map((r) => ({ ...r, filters: `${r.filters}_region` })) } as BlitzPostmatch
  expect(parseBlitz('KR', '16.24', regional)).toHaveLength(rows.length)
})

test('blitz adapter: one call per region; null when the patch is not its newest', async () => {
  const urls: string[] = []
  const r = await createBlitz(async (u) => {
    urls.push(u)
    return blitz
  }).fetchPatch('16.24', [])
  expect(urls).toHaveLength(5)
  expect(urls[0]).toBe(blitzUrl('GLOBAL'))
  expect(r?.tiers.length).toBeGreaterThan(0)
  expect(await createBlitz(async () => blitz).fetchPatch('16.23', [])).toBeNull()
})

test('deeplol: KR lane games per bracket, ARAM and empty lanes skipped', () => {
  const rows = parseDeeplolLanes(266, 'EMERALD_PLUS', '16.24', deeplol as DeeplolLanes)
  expect(rows.map((r) => r.role).sort()).toEqual(['JUNGLE', 'TOP'])
  expect(rows.find((r) => r.role === 'TOP')).toMatchObject({
    region: 'KR',
    games: 2494,
    wins: Math.round(2494 * 0.493),
  })
})

test('deeplol adapter: null for a patch it lists none for; 3 brackets per champion', async () => {
  const versions = { game_version_list: ['16.24', '16.23'] }
  expect(await createDeeplol(async () => versions).fetchPatch('16.22', [266])).toBeNull()
  const urls: string[] = []
  const r = await createDeeplol(async (u) => {
    urls.push(u)
    return u.includes('version?') ? versions : deeplol
  }).fetchPatch('16.24', [266])
  expect(urls.filter((u) => u.includes('/champion/build'))).toEqual([
    deeplolUrl(266, 'EMERALD_PLUS', '16.24'),
    deeplolUrl(266, 'DIAMOND_PLUS', '16.24'),
    deeplolUrl(266, 'MASTER_PLUS', '16.24'),
  ])
  expect(r?.tiers).toHaveLength(6)
})
