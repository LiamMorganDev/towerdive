import type { MergedBuild } from '@towerdive/shared'
import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, test } from 'vitest'
import {
  championPatchStats,
  itemChampions,
  itemStats,
  latestMergedBuilds,
  runeChampions,
  runeStats,
  upsertMergedBuild,
} from './builds.ts'
import { createDb } from './index.ts'
import { mergedBuilds } from './schema.ts'

// Needs a migrated Postgres: DATABASE_URL=... pnpm --filter @towerdive/db test
const url = process.env.DATABASE_URL
const KEY = 999_001 // not a real champion, so the test never touches real rows

describe.skipIf(!url)('merged_builds retention', () => {
  const db = createDb(url ?? '')
  afterAll(async () => {
    await db.delete(mergedBuilds).where(eq(mergedBuilds.championKey, KEY))
    await db.$client.end()
  })
  const build = (patch: string): MergedBuild => ({
    championKey: KEY,
    role: 'TOP',
    patch,
    games: 1,
    wins: 1,
    patchGames: 0,
    patchWins: 0,
    sources: [],
    runes: [],
    spells: [],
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
    updatedAt: new Date().toISOString(),
  })

  test('keeps only the current and previous patch, ordered numerically', async () => {
    for (const p of ['16.8', '16.9', '16.10']) await upsertMergedBuild(db, build(p))
    const rows = await db
      .select({ patch: mergedBuilds.patch })
      .from(mergedBuilds)
      .where(eq(mergedBuilds.championKey, KEY))
    expect(rows.map((r) => r.patch).sort()).toEqual(['16.10', '16.9'])
    expect((await latestMergedBuilds(db, KEY)).map((b) => [b.role, b.patch])).toEqual([['TOP', '16.10']])
  })

  test('patch stats list both stored patches; all-champion stats use only the newest build per role', async () => {
    const ITEM = 999_901 // not a real item: stats for it can only come from this test's rows
    const stat = (games: number, wins: number) => ({ games, wins, score: 1 })
    const withStats = (patch: string, games: number): MergedBuild => ({
      ...build(patch),
      games,
      wins: games / 2,
      patchGames: games,
      patchWins: games / 2,
      items: [{ ...stat(games, games / 2), value: ITEM }],
      itemSlots: [
        {
          ...stat(games, games / 2),
          value: { slot: 2, item: ITEM, minute: patch === '16.10' && games === 40 ? 10 : 20 },
        },
      ],
      runeStats: [
        { ...stat(games, games / 2), value: { id: ITEM, shard: 'flex' as const } },
        { ...stat(7, 3), value: { id: ITEM } }, // same id outside a shard row (keystone/minor)
      ],
    })
    await upsertMergedBuild(db, withStats('16.9', 100))
    await upsertMergedBuild(db, withStats('16.10', 40))
    // patch day: 60 summed games, only 50 of them (25 wins) from sources on 16.10
    await upsertMergedBuild(db, { ...withStats('16.10', 60), role: 'JUNGLE', patchGames: 50, patchWins: 25 })
    // a row saved before patchGames existed (0) falls back to the totals
    await upsertMergedBuild(db, { ...withStats('16.9', 100), patchGames: 0, patchWins: 0 })
    expect(await championPatchStats(db, KEY)).toEqual([
      { role: 'JUNGLE', patch: '16.10', games: 50, wins: 25 },
      { role: 'TOP', patch: '16.10', games: 40, wins: 20 },
      { role: 'TOP', patch: '16.9', games: 100, wins: 50 },
    ])
    // TOP's older 16.9 is ignored; TOP 16.10 and JUNGLE 16.10 each count as 1000 normalised games (item bought in all of theirs)
    const { items, slots } = await itemStats(db)
    expect(items.find((i) => i.item === ITEM)).toEqual({ item: ITEM, games: 2000, wins: 1000 })
    expect(slots.find((i) => i.item === ITEM)).toEqual({ slot: 2, item: ITEM, games: 2000, wins: 1000, minute: 15 })
    // drill-down: newest build per champion + role only, top 10 by games
    expect(await itemChampions(db, ITEM)).toEqual([
      { championKey: KEY, role: 'JUNGLE', games: 60, wins: 30 },
      { championKey: KEY, role: 'TOP', games: 40, wins: 20 },
    ])
    expect(await itemChampions(db, ITEM, 2)).toHaveLength(2)
    expect(await itemChampions(db, ITEM, 3)).toEqual([])
    expect(await runeChampions(db, ITEM, 'flex')).toHaveLength(2)
    expect(await runeChampions(db, ITEM, 'offense')).toEqual([])
    // no shard = not a shard row: the flex rows are not mixed in
    // equal games: order between the two roles is unspecified
    expect((await runeChampions(db, ITEM)).sort((a, b) => (a.role ?? '').localeCompare(b.role ?? ''))).toEqual([
      { championKey: KEY, role: 'JUNGLE', games: 7, wins: 3 },
      { championKey: KEY, role: 'TOP', games: 7, wins: 3 },
    ])
    expect((await runeStats(db)).find((r) => r.id === ITEM && r.shard === 'flex')).toEqual({
      id: ITEM,
      shard: 'flex',
      games: 2000,
      wins: 1000,
    })
  })

  test('all-champion stats weigh a 300-game crawler build, a 30,000-game scraper build and a mixed-source build equally at the same pick share', async () => {
    const ITEM = 999_902
    // `games` = the row's summed source samples; `block` = what the sources carrying the items block saw (score = its pick share)
    const withItem = (role: 'MIDDLE' | 'BOTTOM' | 'UTILITY', games: number, block: number): MergedBuild => ({
      ...build('16.10'),
      role,
      games,
      wins: games / 2,
      // bought in 60% of the games that carried the block, 55% of those won
      items: [{ games: block * 0.6, wins: block * 0.33, score: 0.6, value: ITEM }],
      runeStats: [{ games: block * 0.6, wins: block * 0.33, score: 0.6, value: { id: ITEM } }],
    })
    await upsertMergedBuild(db, withItem('MIDDLE', 300, 300))
    await upsertMergedBuild(db, withItem('UTILITY', 30_000, 30_000))
    // 300 crawler games + 30,000 op.gg games, but only the crawler carried the items block: row games 30,300, item games 180
    await upsertMergedBuild(db, withItem('BOTTOM', 30_300, 300))
    expect((await itemChampions(db, ITEM)).map((c) => c.games)).toEqual([18_000, 180, 180]) // drill-down stays raw
    const item = (await itemStats(db)).items.find((i) => i.item === ITEM)
    expect(item).toEqual({ item: ITEM, games: 1800, wins: 990 }) // 3 x (600 of 1000) normalised games
    expect((await runeStats(db)).find((r) => r.id === ITEM && !r.shard)).toMatchObject({ games: 1800, wins: 990 })
  })
})
