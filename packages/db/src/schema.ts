// Drizzle schema. Keep in lockstep with the Zod schemas in @towerdive/shared (docs/ARCHITECTURE.md).
import type { MergedBuild } from '@towerdive/shared'
import { integer, jsonb, pgTable, primaryKey, text, timestamp } from 'drizzle-orm/pg-core'

/** One merged build per champion / role / patch (`mergedBuildSchema`); `data` is the full validated object. */
export const mergedBuilds = pgTable(
  'merged_builds',
  {
    championKey: integer('champion_key').notNull(),
    role: text('role').$type<MergedBuild['role']>().notNull(),
    patch: text('patch').notNull(),
    data: jsonb('data').$type<MergedBuild>().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.championKey, t.role, t.patch] })],
)
