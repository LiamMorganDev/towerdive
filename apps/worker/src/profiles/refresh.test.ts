import type { ProfileWrite } from '@towerdive/db'
import type { RiotClient } from '@towerdive/riot'
import type { ProfileRefreshJob, ProfileSource } from '@towerdive/shared'
import { expect, test } from 'vitest'
import { champion, opggCandidate, riotMatchFixture, uggCandidate } from './fixtures.ts'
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

/** Riot fake: knows the player (puuid "riot-puuid") and one game; its low-priority lane must never be touched by a profile. */
function fakeRiot(down = false): RiotClient {
  const unused = async (): Promise<never> => {
    throw new Error('not used')
  }
  const riot: RiotClient = {
    accountByRiotId: async () => {
      if (down) throw new Error('503')
      return { puuid: 'riot-puuid', ...job.riotId }
    },
    summonerByPuuid: async () => ({ puuid: 'riot-puuid', summonerLevel: 900, profileIconId: 9 }),
    leagueEntriesByPuuid: async () => [],
    matchIdsByPuuid: async () => ['KR_8421752997'],
    match: async () => riotMatchFixture,
    timeline: async () => {
      throw new Error('404')
    },
    activeGame: unused,
    mastery: unused,
    apexLadder: unused,
    tierEntries: unused,
    get lowPriority(): RiotClient {
      throw new Error('profiles must use the normal-priority lane')
    },
  }
  return riot
}

test("Riot is primary: normal-priority client, its puuid / level / unranked win, op.gg's puuid is the alias, a lost timeline keeps the game", async () => {
  const saved: ProfileWrite[] = []
  const r = await refreshProfile(job, {
    ...deps([src('opgg', async () => opggCandidate())], saved),
    riot: fakeRiot(),
  })
  expect(r.riot).toBe(true)
  const w = saved[0]
  expect(w?.account).toMatchObject({ puuid: 'riot-puuid', level: 900, profileIconId: 9, rank: null })
  expect(w?.aliases).toEqual(['puuid-subject'])
  expect(w?.matches.find((m) => m.row.id === 'KR_8421752997')?.participants[0]).toMatchObject({
    source: 'riot',
    skillOrder: null,
  })
})

test('light (live-triggered): normal lane, no backfill, no timelines', async () => {
  const calls: string[] = []
  const normal = Object.defineProperties(fakeRiot(), {
    match: {
      value: async (_p: string, id: string) => {
        calls.push(`match ${id}`)
        return riotMatchFixture
      },
    },
    timeline: {
      value: async () => {
        calls.push('timeline')
        return null
      },
    },
  })
  const low = fakeRiot()
  Object.defineProperty(low, 'accountByRiotId', {
    value: async () => {
      throw new Error('a light refresh must use the normal lane')
    },
  })
  Object.defineProperty(normal, 'lowPriority', { get: () => low })
  const saved: ProfileWrite[] = []
  const r = await refreshProfile(
    { ...job, light: true },
    {
      ...deps([], saved),
      riot: normal,
      // A stored game without timeline fields: a normal refresh would re-fetch it (backfill).
      stored: async () => [{ id: 'KR_1', startedAt: '2026-10-01T00:00:00.000Z', kit: true, tl: false }],
    },
  )
  expect(r.riot).toBe(true)
  expect(calls).toEqual(['match KR_8421752997'])
})

test("Riot down: the scrapers answer under op.gg's puuid, nothing aliased", async () => {
  const saved: ProfileWrite[] = []
  const r = await refreshProfile(job, {
    ...deps([src('opgg', async () => opggCandidate())], saved),
    riot: fakeRiot(true),
  })
  expect(r.failed[0]).toMatch(/^riot: .*503/)
  expect(saved[0]?.account).toMatchObject({ puuid: 'puuid-subject', level: 946, rank: { tier: 'DIAMOND' } })
  expect(saved[0]?.aliases).toEqual([])
})

test('kitBackfill: stored SR games without timeline fields come back too, even with runes', () => {
  const stored = [
    { id: 'KR_1', startedAt: '2026-10-01T00:00:00.000Z', kit: true, tl: false },
    { id: 'KR_2', startedAt: '2026-10-02T00:00:00.000Z', kit: true, tl: true },
    { id: 'opgg:x', startedAt: '2026-10-04T00:00:00.000Z', kit: true, tl: false },
  ]
  expect(kitBackfill(stored, [])).toEqual(['KR_1'])
})

test('scrapers off (no sources): Riot alone saves the profile, pool derived on save, no alias', async () => {
  const saved: ProfileWrite[] = []
  const r = await refreshProfile(job, { ...deps([], saved), riot: fakeRiot() })
  expect(r).toMatchObject({ riot: true, sources: ['riot'] })
  expect(saved[0]).toMatchObject({ account: { puuid: 'riot-puuid', level: 900 }, aliases: [], derivePool: true })
})

test('scrapers off and Riot down: a retryable error, nothing saved (stored profile untouched), never PlayerNotFound', async () => {
  const saved: ProfileWrite[] = []
  const stored = async () => [{ id: 'KR_1', startedAt: '2026-01-01T00:00:00Z' }]
  const run = refreshProfile(job, { ...deps([], saved), stored, riot: fakeRiot(true) })
  await expect(run).rejects.toThrow(/every profile source failed.*riot: .*503/)
  await expect(run).rejects.not.toBeInstanceOf(PlayerNotFound)
  expect(saved).toEqual([])
})

test('scrapers off: Riot says the player does not exist → PlayerNotFound', async () => {
  const riot = fakeRiot()
  riot.accountByRiotId = async () => null
  await expect(refreshProfile(job, { ...deps([]), riot })).rejects.toBeInstanceOf(PlayerNotFound)
})

test("Riot-only refresh of an account stored under op.gg's puuid: aliased when Riot lists a stored game, not otherwise", async () => {
  const run = async (storedId: string) => {
    const saved: ProfileWrite[] = []
    const stored = async () => [{ id: storedId, startedAt: '2026-01-01T00:00:00Z', owner: 'puuid-subject' }]
    await refreshProfile(job, { ...deps([], saved), stored, riot: fakeRiot() })
    return saved[0]?.aliases
  }
  expect(await run('KR_8421752997')).toEqual(['puuid-subject'])
  expect(await run('KR_1')).toEqual([])
  expect(await run('opgg:x')).toEqual([])
})
