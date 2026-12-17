import type { BuildCandidate, BuildSource, MergedBuild } from '@towerdive/shared'
import { expect, test } from 'vitest'
import { refreshChampionBuilds } from './refresh.ts'

const cand = (source: BuildCandidate['source'], role: BuildCandidate['role']): BuildCandidate => ({
  source,
  championKey: 266,
  role,
  patch: '16.24',
  games: 10,
  wins: 5,
  runes: [],
  spells: [{ games: 10, wins: 5, value: [4, 14] }],
  starterItems: [],
  coreItems: [],
  boots: [],
  situationalItems: [],
  skillOrder: [],
  itemSlots: [],
  items: [],
  runeStats: [],
  history: { all: [], emerald_plus: [] },
  variants: [],
})
const ok = (id: BuildSource['id'], roles: BuildCandidate['role'][]): BuildSource => ({
  id,
  fetchChampion: async () => roles.map((r) => cand(id, r)),
})
const broken = (id: BuildSource['id']): BuildSource => ({
  id,
  fetchChampion: async () => {
    throw new Error('403')
  },
})

test('merges per role across sources and saves each role once', async () => {
  const saved: MergedBuild[] = []
  const r = await refreshChampionBuilds(266, async (b) => void saved.push(b), [
    ok('ugg', ['TOP', 'JUNGLE']),
    ok('opgg', ['TOP']),
  ])
  expect(r).toEqual({ roles: 2, failed: [] })
  expect(saved.find((b) => b.role === 'TOP')?.sources).toHaveLength(2)
})

test('one source down still saves the other', async () => {
  const saved: MergedBuild[] = []
  const r = await refreshChampionBuilds(266, async (b) => void saved.push(b), [broken('ugg'), ok('opgg', ['TOP'])])
  expect(saved).toHaveLength(1)
  expect(r.failed[0]).toMatch(/^ugg: .*403/)
})

test('all sources down throws so the job retries', async () => {
  await expect(refreshChampionBuilds(266, async () => {}, [broken('ugg'), broken('opgg')])).rejects.toThrow(
    /all build sources failed/,
  )
})

const totalsOnly = (role: BuildCandidate['role']): BuildSource => ({
  id: 'deeplol',
  fetchChampion: async () => [{ ...cand('deeplol', role), spells: [] }],
})

test('a totals-only source alone does not count as success, so the job retries', async () => {
  const saved: MergedBuild[] = []
  await expect(
    refreshChampionBuilds(266, async (b) => void saved.push(b), [broken('ugg'), broken('opgg'), totalsOnly('TOP')]),
  ).rejects.toThrow(/no build source returned options/)
  expect(saved).toEqual([])
})

test('a role only a totals-only source has is not saved', async () => {
  const saved: MergedBuild[] = []
  const r = await refreshChampionBuilds(266, async (b) => void saved.push(b), [
    ok('ugg', ['TOP']),
    totalsOnly('JUNGLE'),
  ])
  expect(saved.map((b) => b.role)).toEqual(['TOP'])
  expect(r.roles).toBe(1)
})

test('scrapers all down: a thin crawler sample does not save, one past the threshold does', async () => {
  const riot = (games: number) => async () => [{ ...cand('riot', 'TOP'), games, wins: 0 }]
  const down = [broken('ugg'), broken('opgg')]
  await expect(refreshChampionBuilds(266, async () => {}, down, undefined, riot(199))).rejects.toThrow(
    /all build sources failed/,
  )
  const saved: MergedBuild[] = []
  await refreshChampionBuilds(266, async (b) => void saved.push(b), down, undefined, riot(200))
  expect(saved).toHaveLength(1)
})

test('scraper on but returns no role-X options: a thin crawler-only role does not save, a full one does', async () => {
  const riotRole = (games: number) => async () => [{ ...cand('riot', 'JUNGLE'), games, wins: 0 }]
  const saved: MergedBuild[] = []
  await refreshChampionBuilds(266, async (b) => void saved.push(b), [ok('ugg', ['TOP'])], undefined, riotRole(30))
  expect(saved.map((b) => b.role)).toEqual(['TOP'])
  saved.length = 0
  await refreshChampionBuilds(266, async (b) => void saved.push(b), [ok('ugg', ['TOP'])], undefined, riotRole(200))
  expect(saved.map((b) => b.role).sort()).toEqual(['JUNGLE', 'TOP'])
})
