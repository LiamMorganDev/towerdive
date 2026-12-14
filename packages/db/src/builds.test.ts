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
    // TOP's older 16.9 (100 games) is ignored; 40 (TOP 16.10) + 60 (JUNGLE 16.10)
    const { items, slots } = await itemStats(db)
    expect(items.find((i) => i.item === ITEM)).toEqual({ item: ITEM, games: 100, wins: 50 })
    expect(slots.find((i) => i.item === ITEM)).toEqual({ slot: 2, item: ITEM, games: 100, wins: 50, minute: 16 })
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
    expect((await runeStats(db)).find((r) => r.id === ITEM)).toEqual({ id: ITEM, shard: 'flex', games: 100, wins: 50 })
  })
})
