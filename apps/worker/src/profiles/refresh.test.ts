import type { ProfileWrite } from '@towerdive/db'
import type { ProfileRefreshJob, ProfileSource } from '@towerdive/shared'
import { expect, test } from 'vitest'
import { champion, opggCandidate, uggCandidate } from './fixtures.ts'
import { kitBackfill, PlayerNotFound, refreshProfile } from './refresh.ts'

const job: ProfileRefreshJob = {
  platform: 'KR',
  riotId: { gameName: 'Hide on bush', tagLine: 'KR1' },
  renew: false,
  history: 'recent',
}
const src = (id: ProfileSource['id'], f: ProfileSource['fetchProfile']): ProfileSource => ({ id, fetchProfile: f })
const deps = (sources: ProfileSource[], saved: ProfileWrite[] = []) => ({
  sources,
  riot: null,
  champions: async () => champion,
  stored: async () => [],
  save: async (w: ProfileWrite) => void saved.push(w),
})

test('saves the merge of every source that answered; a failing source is reported, not fatal', async () => {
  const saved: ProfileWrite[] = []
  const r = await refreshProfile(
    job,
    deps(
      [
        src('opgg', async () => opggCandidate()),
        src('ugg', async () => {
          throw new Error('403')
        }),
      ],
      saved,
    ),
  )
  expect(r).toMatchObject({ matches: 3, sources: ['opgg'], riot: false })
  expect(r.failed[0]).toMatch(/^ugg: .*403/)
  expect(saved).toHaveLength(1)
})

test('stored Riot ids are passed on so sources can skip them', async () => {
  let seen: string[] = []
  await refreshProfile(job, {
    ...deps([
      src('opgg', async (_p, _r, o) => {
        seen = [...o.knownMatchIds]
        return opggCandidate()
      }),
      src('ugg', async () => uggCandidate()),
    ]),
    stored: async () => [
      { id: 'KR_1', startedAt: '2026-01-01T00:00:00Z' },
      { id: 'opgg:x', startedAt: '2026-01-02T00:00:00Z' },
    ],
  })
  expect(seen).toEqual(['KR_1'])
})

test('nobody knows the player → PlayerNotFound; everyone down → retryable error', async () => {
  await expect(refreshProfile(job, deps([src('opgg', async () => null)]))).rejects.toBeInstanceOf(PlayerNotFound)
  const down = src('opgg', async () => {
    throw new Error('503')
  })
  await expect(refreshProfile(job, deps([down]))).rejects.toThrow(/every profile source failed/)
})

test('history: recent lists 20 games, deep pages back 100, full also renews and drops known ids', async () => {
  const seen: { depth: number; renew: boolean; known: number }[] = []
  const stored = async () => [{ id: 'KR_1', startedAt: '2026-01-01T00:00:00Z' }]
  const run = (j: Partial<typeof job>, withStored: boolean) =>
    refreshProfile(
      { ...job, ...j },
      {
        ...deps([
          src('opgg', async (_p, _r, o) => {
            seen.push({ depth: o.depth, renew: o.renew, known: o.knownMatchIds.size })
            return opggCandidate()
          }),
        ]),
        ...(withStored ? { stored } : {}),
      },
    )
  await run({ history: 'deep' }, false) // first view
  await run({}, true) // stale on view, live game, squads
  await run({ renew: true, history: 'deep' }, true) // Update button
  await run({ history: 'full' }, true) // admin full refresh
  expect(seen).toEqual([
    { depth: 100, renew: false, known: 0 },
    { depth: 20, renew: false, known: 1 },
    { depth: 100, renew: true, known: 1 },
    { depth: 100, renew: true, known: 0 },
  ])
})

test('kitBackfill: stored Riot-id games without spells/runes, newest first, minus ones a scraper just returned with them', () => {
  const scraped = opggCandidate() // its first game starts 2026-10-16T16:36:23Z, with runes
  const stored = [
    { id: 'KR_1', startedAt: '2026-10-01T00:00:00.000Z', kit: false },
    { id: 'KR_2', startedAt: '2026-10-02T00:00:00.000Z', kit: false },
    { id: 'KR_3', startedAt: '2026-10-03T00:00:00.000Z', kit: true },
    { id: 'opgg:x', startedAt: '2026-10-04T00:00:00.000Z', kit: false },
    { id: 'KR_8421752997', startedAt: '2026-10-16T16:36:23.474Z', kit: false },
  ]
  expect(kitBackfill(stored, [scraped])).toEqual(['KR_2', 'KR_1'])
})
