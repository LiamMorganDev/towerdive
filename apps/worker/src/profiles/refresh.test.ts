import type { ProfileWrite } from '@towerdive/db'
import type { ProfileSource } from '@towerdive/shared'
import { expect, test } from 'vitest'
import { champion, opggCandidate, uggCandidate } from './fixtures.ts'
import { PlayerNotFound, refreshProfile } from './refresh.ts'

const job = { platform: 'KR' as const, riotId: { gameName: 'Hide on bush', tagLine: 'KR1' }, renew: false }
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
