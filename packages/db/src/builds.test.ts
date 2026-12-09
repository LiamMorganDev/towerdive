import type { MergedBuild } from '@towerdive/shared'
import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, test } from 'vitest'
import { latestMergedBuilds, upsertMergedBuild } from './builds.ts'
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
    sources: [],
    runes: [],
    spells: [],
    starterItems: [],
    coreItems: [],
    boots: [],
    situationalItems: [],
    skillOrder: [],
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
})
