import type { CrawledBuildRow } from '@towerdive/db'
import { expect, test, vi } from 'vitest'
import { type ItemKinds, itemKinds, riotBuildCandidates } from './riot.ts'

// Real ids: 3006 (Berserker's) is built from Boots of Speed and upgrades into 3172; 3172 itself is not a boots pick.
const kinds: ItemKinds = {
  legendary: new Set([3031, 3072, 3036, 6676]),
  boots: new Set([3006]),
  trinket: new Set([3340]),
}
const row = (o: Partial<CrawledBuildRow> = {}): CrawledBuildRow => ({
  role: 'BOTTOM',
  patch: '16.24',
  win: true,
  spells: [4, 7],
  primaryStyle: 8000,
  subStyle: 8100,
  perks: [8008, 9111, 9104, 8014, 8139, 8135],
  shards: [5005, 5008, 5001],
  skillOrder: ['Q', 'W', 'E', 'Q', 'Q', 'R', 'Q', 'W', 'Q', 'W', 'R', 'W', 'W', 'E', 'E', 'R', 'E', 'E'],
  itemPurchases: [
    { itemId: 1055, atSec: 5 },
    { itemId: 2003, atSec: 7 },
    { itemId: 3006, atSec: 600 },
    { itemId: 3031, atSec: 900 },
    { itemId: 3072, atSec: 1300 },
    { itemId: 3036, atSec: 1700 },
    { itemId: 6676, atSec: 2000 },
  ],
  ...o,
})

test('derives every block from purchase order', () => {
  const [c, ...rest] = riotBuildCandidates([row(), row({ win: false })], 222, kinds)
  expect(rest).toHaveLength(0)
  expect(c).toMatchObject({ source: 'riot', championKey: 222, role: 'BOTTOM', patch: '16.24', games: 2, wins: 1 })
  expect(c?.starterItems).toEqual([{ games: 2, wins: 1, value: [1055, 2003] }]) // bought before 90 s
  expect(c?.coreItems[0]?.value).toEqual([3031, 3072, 3036]) // first 3 legendaries, boots out
  expect(c?.boots[0]?.value).toBe(3006)
  expect(c?.situationalItems.map((s) => s.value)).toEqual([6676])
  expect(c?.itemSlots.find((s) => s.value.slot === 1)?.value).toEqual({ slot: 1, item: 3031, minute: 15 })
  expect(c?.items.map((i) => i.value).sort()).toEqual([3006, 3031, 3036, 3072, 6676])
  expect(c?.spells[0]?.value).toEqual([4, 7])
  expect(c?.runes[0]?.value).toMatchObject({ primaryStyle: 8000, subStyle: 8100 })
  expect(c?.skillOrder[0]?.value.maxOrder).toEqual(['Q', 'W', 'E']) // ranks 5 at level 9, 12, 17
  expect(c?.blockGames).toMatchObject({ runes: 2, spells: 2, skillOrder: 2, items: 2 })
})

test('a row without perks / purchases still counts for the rest and is left out of those blocks', () => {
  const [c] = riotBuildCandidates(
    [row(), row({ perks: null, primaryStyle: null, itemPurchases: null, skillOrder: null })],
    222,
    kinds,
  )
  expect(c?.games).toBe(2)
  expect(c?.spells[0]).toMatchObject({ games: 2 })
  expect(c?.blockGames).toMatchObject({ runes: 1, runeStats: 1, skillOrder: 1, items: 1, spells: 2 })
})

test('boots are the first tier-2 pair bought; a later tier-3 upgrade (3172) is neither boots nor core', () => {
  const [c] = riotBuildCandidates(
    [
      row({
        itemPurchases: [
          { itemId: 3006, atSec: 600 },
          { itemId: 3031, atSec: 900 },
          { itemId: 3172, atSec: 1500 },
        ],
      }),
    ],
    222,
    kinds,
  )
  expect(c?.boots.map((b) => b.value)).toEqual([3006])
  expect(c?.coreItems[0]?.value).toEqual([3031])
  expect(c?.items.map((i) => i.value).sort()).toEqual([3006, 3031])
})

test('trinkets are not starter items', () => {
  const [c] = riotBuildCandidates(
    [
      row({
        itemPurchases: [
          { itemId: 1055, atSec: 5 },
          { itemId: 3340, atSec: 6 },
        ],
      }),
    ],
    222,
    kinds,
  )
  expect(c?.starterItems[0]?.value).toEqual([1055])
})

test('patch: the newest needs 200 rows in the role, else the previous; off-roles (< 5%) are dropped', () => {
  const many = (n: number, o: Partial<CrawledBuildRow>) => Array.from({ length: n }, () => row(o))
  const thin = riotBuildCandidates([...many(150, { patch: '16.24' }), ...many(190, { patch: '16.9' })], 222, kinds)
  expect(thin.map((c) => c.patch)).toEqual(['16.9']) // 16.24 is under 200 and 16.9 (numerically older) has more
  const enough = riotBuildCandidates([...many(200, { patch: '16.24' }), ...many(50, { patch: '16.9' })], 222, kinds)
  expect(enough.map((c) => c.patch)).toEqual(['16.24'])
  const off = riotBuildCandidates([...many(400, {}), ...many(10, { role: 'TOP' })], 222, kinds) // 10 / 410 = 2.4%
  expect(off.map((c) => c.role)).toEqual(['BOTTOM'])
})

test('patch: the previous patch is used only when it has more rows than the thin newest', () => {
  const many = (n: number, o: Partial<CrawledBuildRow>) => Array.from({ length: n }, () => row(o))
  const c = riotBuildCandidates([...many(150, { patch: '16.24' }), ...many(40, { patch: '16.23' })], 222, kinds)
  expect(c.map((x) => x.patch)).toEqual(['16.24'])
})

test('itemKinds reads boots (tier-2, built from Boots of Speed), trinkets and legendaries from Data Dragon', async () => {
  const item = (o: object) => ({ gold: { total: 0 }, maps: { '11': true }, ...o })
  const data = {
    1001: item({ tags: ['Boots'], into: ['3006', '2422'], gold: { total: 300 } }),
    3006: item({ tags: ['Boots'], from: ['1001'], into: ['3172'], gold: { total: 1100 } }),
    3172: item({ tags: ['Boots'], from: ['3006'], gold: { total: 2500 } }),
    2422: item({ tags: ['Boots'], from: ['1001'], maps: { '11': false }, gold: { total: 900 } }),
    3340: item({ tags: ['Trinket', 'Vision'] }),
    3031: item({ tags: ['Damage'], from: ['1038'], gold: { total: 3450 } }),
  }
  vi.stubGlobal('fetch', async (url: string) =>
    Response.json(String(url).endsWith('versions.json') ? ['16.24.1'] : { data }),
  )
  const k = await itemKinds()
  expect([...k.boots]).toEqual([3006])
  expect([...(k.trinket ?? [])]).toEqual([3340])
  expect(k.legendary.has(3031)).toBe(true)
  expect(k.legendary.has(3172) || k.boots.has(3172) || k.boots.has(2422)).toBe(false)
})
