import {
  type BuildAgg,
  type CrawledBuildAggregates,
  crawledBuildAggregates,
  createDb,
  type Db,
  matches,
  matchParticipants,
} from '@towerdive/db'
import { afterAll, describe, expect, test, vi } from 'vitest'
import { type ItemKinds, itemKinds, riotBuildCandidates } from './riot.ts'

// The candidate tests run the real SQL aggregation (needs a migrated Postgres: DATABASE_URL=... pnpm --filter @towerdive/worker test).
const url = process.env.DATABASE_URL

// Real ids: 3006 (Berserker's) is built from Boots of Speed and upgrades into 3172; 3172 itself is not a boots pick.
const kinds: ItemKinds = {
  legendary: new Set([3031, 3072, 3036, 6676]),
  boots: new Set([3006]),
  trinket: new Set([3340]),
}
/** One crawled game of the champion under test (the columns a build is derived from). */
type GameRow = {
  role: 'TOP' | 'JUNGLE' | 'MIDDLE' | 'BOTTOM' | 'UTILITY'
  patch: string
  win: boolean
  spells: number[] | null
  primaryStyle: number | null
  subStyle: number | null
  perks: number[] | null
  shards: number[] | null
  skillOrder: string[] | null
  itemPurchases: { itemId: number; atSec: number }[] | null
}
const row = (o: Partial<GameRow> = {}): GameRow => ({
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

const CHAMP = 'T8ChampX'
const db: Db | undefined = url ? createDb(url) : undefined
afterAll(async () => {
  if (!db) return
  await db.$client`delete from matches where id like 'T8%'`
  await db.$client.end()
})

/** Stores `rows` as crawled games of CHAMP, then runs the SQL aggregation + `riotBuildCandidates` on them. */
async function candidates(rows: GameRow[]) {
  if (!db) throw new Error('DATABASE_URL')
  await db.$client`delete from matches where id like 'T8%'`
  const ids = rows.map((_, i) => `T8_${i}`)
  await db.insert(matches).values(
    rows.map((r, i) => ({
      id: ids[i] ?? '',
      platform: 'EUW1' as const,
      queue: 'RANKED_SOLO' as const,
      patch: r.patch,
      season: 16,
      startedAt: new Date(),
      durationSec: 1800,
      remake: false,
      winningTeam: 'BLUE' as const,
      tierBracket: 'EMERALD' as const,
      crawled: true,
    })),
  )
  await db.insert(matchParticipants).values(
    rows.map((r, i) => ({
      matchId: ids[i] ?? '',
      slot: 0,
      puuid: `p${i}`,
      gameName: 'n',
      tagLine: 't',
      championId: CHAMP,
      championName: 'x',
      team: 'BLUE' as const,
      role: r.role,
      win: r.win,
      kills: 1,
      deaths: 1,
      assists: 1,
      cs: 1,
      damage: 1,
      gold: 1,
      visionScore: 1,
      items: [1],
      placement: 1,
      spells: r.spells as [number, number] | null,
      primaryStyle: r.primaryStyle,
      subStyle: r.subStyle,
      perks: r.perks,
      shards: r.shards,
      skillOrder: r.skillOrder as never,
      itemPurchases: r.itemPurchases,
    })),
  )
  return riotBuildCandidates(
    await crawledBuildAggregates(db, CHAMP, [...new Set(rows.map((r) => r.patch))], kinds),
    222,
  )
}

// Hand-built aggregates: these run without Postgres, so the gate covers the patch / role / skill logic.
const empty: CrawledBuildAggregates = {
  base: [],
  spells: [],
  runes: [],
  runeStats: [],
  skills: [],
  itemGames: [],
  starters: [],
  cores: [],
  situational: [],
  slots: [],
  boots: [],
  items: [],
}
const base = (role: GameRow['role'], patch: string, n: number): BuildAgg => ({
  role,
  patch,
  n,
  wins: 0,
  key: null,
  x: null,
})

test('aggregates: a thin newest patch falls back to the previous one only when that has more games', () => {
  const pick = (n0: number, n1: number) =>
    riotBuildCandidates({ ...empty, base: [base('BOTTOM', '16.24', n0), base('BOTTOM', '16.9', n1)] }, 222).map(
      (c) => c.patch,
    )
  expect(pick(150, 190)).toEqual(['16.9']) // 16.24 is under 200 and 16.9 (numerically older) has more
  expect(pick(200, 50)).toEqual(['16.24'])
  expect(pick(150, 40)).toEqual(['16.24'])
})

test('aggregates: a role under ROLE_SHARE_MIN of the champion games on the patch is dropped', () => {
  const roles = riotBuildCandidates({ ...empty, base: [base('BOTTOM', '16.24', 400), base('TOP', '16.24', 10)] }, 222) // 10 / 410 = 2.4%
  expect(roles.map((c) => c.role)).toEqual(['BOTTOM'])
})

test('aggregates: skill sequences with the same max order merge into one entry led by the most common sequence', () => {
  const a = row().skillOrder as ('Q' | 'W' | 'E' | 'R')[]
  const b = [...a]
  ;[b[1], b[2]] = ['E', 'W'] // same level-5 order: Q, W, E
  const skill = (key: typeof a, n: number, wins: number): BuildAgg<typeof a> => ({
    ...base('BOTTOM', '16.24', n),
    wins,
    key,
  })
  const [c] = riotBuildCandidates(
    { ...empty, base: [base('BOTTOM', '16.24', 250)], skills: [skill(b, 1, 0), skill(a, 3, 2)] },
    222,
  )
  expect(c?.skillOrder).toEqual([{ games: 4, wins: 2, value: { levels: a, maxOrder: ['Q', 'W', 'E'] } }])
  expect(c?.blockGames?.skillOrder).toBe(4)
})

describe.skipIf(!url)('riot build candidates from crawled games (SQL aggregates)', () => {
  test('derives every block from purchase order', async () => {
    const [c, ...rest] = await candidates([row(), row({ win: false })])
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

  test('a row without perks / purchases still counts for the rest and is left out of those blocks', async () => {
    const [c] = await candidates([
      row(),
      row({ perks: null, primaryStyle: null, itemPurchases: null, skillOrder: null }),
    ])
    expect(c?.games).toBe(2)
    expect(c?.spells[0]).toMatchObject({ games: 2 })
    expect(c?.blockGames).toMatchObject({ runes: 1, runeStats: 1, skillOrder: 1, items: 1, spells: 2 })
  })

  test('boots are the first tier-2 pair bought; a later tier-3 upgrade (3172) is neither boots nor core', async () => {
    const [c] = await candidates([
      row({
        itemPurchases: [
          { itemId: 3006, atSec: 600 },
          { itemId: 3031, atSec: 900 },
          { itemId: 3172, atSec: 1500 },
        ],
      }),
    ])
    expect(c?.boots.map((b) => b.value)).toEqual([3006])
    expect(c?.coreItems[0]?.value).toEqual([3031])
    expect(c?.items.map((i) => i.value).sort()).toEqual([3006, 3031])
  })

  test('counts across games: slot minutes average, a repeat purchase counts once, rune and shard slots are counted per id', async () => {
    const [c] = await candidates([
      row(),
      row({
        win: false,
        itemPurchases: [
          { itemId: 3072, atSec: 600 },
          { itemId: 3031, atSec: 800 },
          { itemId: 3072, atSec: 900 }, // bought again: not a second slot
          { itemId: 3036, atSec: 1200 },
        ],
      }),
    ])
    const slot = (n: number, item: number) => c?.itemSlots.find((s) => s.value.slot === n && s.value.item === item)
    expect(slot(1, 3031)).toMatchObject({ games: 1, wins: 1, value: { minute: 15 } })
    expect(slot(1, 3072)).toMatchObject({ games: 1, wins: 0, value: { minute: 10 } })
    expect(slot(3, 3036)?.games).toBe(2)
    expect(slot(3, 3036)?.value.minute).toBeCloseTo((1700 + 1200) / 2 / 60)
    expect(slot(4, 6676)).toMatchObject({ games: 1 })
    expect(c?.items.find((i) => i.value === 3072)).toMatchObject({ games: 2, wins: 1 })
    expect(c?.coreItems.map((x) => x.value).sort()).toEqual([
      [3031, 3072, 3036],
      [3072, 3031, 3036],
    ])
    expect(c?.runeStats.find((r) => r.value.id === 8008)).toMatchObject({ games: 2, wins: 1, value: { id: 8008 } })
    expect(c?.runeStats.find((r) => r.value.shard === 'flex')).toMatchObject({
      games: 2,
      value: { id: 5008, shard: 'flex' },
    })
    expect(c?.runes).toHaveLength(1) // same page in both games
  })

  test('trinkets are not starter items', async () => {
    const [c] = await candidates([
      row({
        itemPurchases: [
          { itemId: 1055, atSec: 5 },
          { itemId: 3340, atSec: 6 },
        ],
      }),
    ])
    expect(c?.starterItems[0]?.value).toEqual([1055])
  })

  test('patch: the newest needs 200 rows in the role, else the previous; off-roles (< 5%) are dropped', async () => {
    const many = (n: number, o: Partial<GameRow>) => Array.from({ length: n }, () => row(o))
    const thin = await candidates([...many(150, { patch: '16.24' }), ...many(190, { patch: '16.9' })])
    expect(thin.map((c) => c.patch)).toEqual(['16.9']) // 16.24 is under 200 and 16.9 (numerically older) has more
    const enough = await candidates([...many(200, { patch: '16.24' }), ...many(50, { patch: '16.9' })])
    expect(enough.map((c) => c.patch)).toEqual(['16.24'])
    const off = await candidates([...many(400, {}), ...many(10, { role: 'TOP' })]) // 10 / 410 = 2.4%
    expect(off.map((c) => c.role)).toEqual(['BOTTOM'])
  })

  test('patch: the previous patch is used only when it has more rows than the thin newest', async () => {
    const many = (n: number, o: Partial<GameRow>) => Array.from({ length: n }, () => row(o))
    const c = await candidates([...many(150, { patch: '16.24' }), ...many(40, { patch: '16.23' })])
    expect(c.map((x) => x.patch)).toEqual(['16.24'])
  })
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
