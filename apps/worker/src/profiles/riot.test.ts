import type { RiotClient } from '@towerdive/riot'
import { expect, test } from 'vitest'
import { deeplolCandidate, opggCandidate, riotMatchFixture, SUBJECT, uggCandidate } from './fixtures.ts'
import { BACKFILL, parseRiotMatch, riotGapFill } from './riot.ts'

function fakeRiot(rankedIds: string[], allIds: string[] = []) {
  const calls: string[] = []
  const log = <T>(call: string, value: T) => {
    calls.push(call)
    return value
  }
  const unused = async (): Promise<never> => {
    throw new Error('not used by gap fill')
  }
  const riot: RiotClient = {
    accountByRiotId: async () => log('account', { puuid: 'puuid-subject', ...SUBJECT }),
    summonerByPuuid: async () => log('summoner', { puuid: 'p', summonerLevel: 946, profileIconId: 6 }),
    leagueEntriesByPuuid: async () => log('league', []),
    matchIdsByPuuid: async (_p, _u, q) =>
      log(`ids:${q?.type ?? 'all'}:${q?.count}`, q?.type === 'ranked' ? rankedIds : allIds),
    match: async (_p, id) => log(`match:${id}`, riotMatchFixture),
    activeGame: async () => null,
    mastery: async () => null,
    timeline: unused,
    apexLadder: unused,
    tierEntries: unused,
    get lowPriority() {
      return riot
    },
  }
  return { riot, calls }
}

test('match-v5 → candidate (SR keeps roles, ARAM/rotating set role null, Arena/Co-op/Custom skipped)', () => {
  const m = parseRiotMatch(riotMatchFixture)
  expect(m).toMatchObject({ riotMatchId: 'KR_8421752997', patch: '16.20', firstDragon: 'BLUE', remake: false })
  expect(m?.startedAt).toBe('2026-10-16T16:36:23.474Z')
  expect(m?.participants.every((p) => p.role !== null)).toBe(true)
  expect(m?.participants[0]).toMatchObject({ spells: [12, 4], keystone: 8230, subStyle: 8400 })
  // Older fixtures without perks/spells: the source has no opinion.
  expect(m?.participants[1]?.keystone).toBeUndefined()

  const aram = parseRiotMatch({ ...riotMatchFixture, info: { ...riotMatchFixture.info, queueId: 450 } })
  expect(aram).toMatchObject({ queueId: 450, firstDragon: null })
  expect(aram?.participants.every((p) => p.role === null)).toBe(true)

  const urf = parseRiotMatch({ ...riotMatchFixture, info: { ...riotMatchFixture.info, queueId: 1900 } })
  expect(urf).toMatchObject({ queueId: 1900, firstDragon: null })
  expect(urf?.participants.every((p) => p.role === null)).toBe(true)

  for (const skipped of [0, 850, 1700, 1710]) {
    expect(parseRiotMatch({ ...riotMatchFixture, info: { ...riotMatchFixture.info, queueId: skipped } })).toBeNull()
  }
})

test('with full scraper data, Riot lists ranked + all queues (deduped) and fetches the ones nobody had', async () => {
  const { riot, calls } = fakeRiot(['KR_8421752997', 'KR_9000000000'], ['KR_9000000000', 'KR_9000000001'])
  const c = await riotGapFill(riot, 'KR', SUBJECT, [opggCandidate(), uggCandidate()], new Set(), 20)
  expect(calls).toEqual(['account', 'ids:ranked:20', 'ids:all:20', 'match:KR_9000000001', 'match:KR_9000000000'])
  expect(c?.rank).toBeUndefined()
  expect(c?.level).toBeNull()
})

test('scrapers all down: Riot fills account, summoner, rank and matches', async () => {
  const { riot, calls } = fakeRiot(['KR_8421752997'])
  const c = await riotGapFill(riot, 'KR', SUBJECT, [], new Set(), 20)
  expect(calls).toEqual(['account', 'summoner', 'league', 'ids:ranked:20', 'ids:all:20', 'match:KR_8421752997'])
  expect(c).toMatchObject({ source: 'riot', puuid: 'puuid-subject', level: 946, rank: null })
  expect(c?.matches).toHaveLength(1)
})

test('games only deeplol detailed are still fetched from Riot (deeplol has no puuids or vision score)', async () => {
  const { riot, calls } = fakeRiot(['KR_8421752997'])
  await riotGapFill(riot, 'KR', SUBJECT, [uggCandidate(), deeplolCandidate()], new Set(), 20)
  expect(calls).not.toContain('match:KR_8421752997') // u.gg has it too
  const { riot: r2, calls: c2 } = fakeRiot(['KR_8421752997'])
  await riotGapFill(r2, 'KR', SUBJECT, [deeplolCandidate()], new Set(), 20)
  expect(c2).toContain('match:KR_8421752997')
})

test('20 newer non-ranked games do not truncate older ranked IDs out of gap-fill', async () => {
  const newerNonRanked = Array.from({ length: 20 }, (_, i) => `KR_${9_000_000_020 - i}`)
  const olderRanked = ['KR_8500000002', 'KR_8500000001']
  const { riot, calls } = fakeRiot(olderRanked, newerNonRanked)
  await riotGapFill(riot, 'KR', SUBJECT, [opggCandidate()], new Set(newerNonRanked), 20)
  expect(calls).toEqual(['account', 'ids:ranked:20', 'ids:all:20', 'match:KR_8500000002', 'match:KR_8500000001'])
})

test('a deep refresh asks Riot for up to 100 ids per list', async () => {
  const { riot, calls } = fakeRiot([])
  await riotGapFill(riot, 'KR', SUBJECT, [opggCandidate()], new Set(), 100)
  expect(calls).toEqual(['account', 'ids:ranked:100', 'ids:all:100'])
})

test('backfill: stored games without spells/runes are re-fetched, at most BACKFILL per refresh, after new games', async () => {
  const old = Array.from({ length: BACKFILL + 2 }, (_, i) => `KR_${8_000_000_100 - i}`)
  const { riot, calls } = fakeRiot(['KR_9000000000'])
  await riotGapFill(riot, 'KR', SUBJECT, [opggCandidate()], new Set(), 20, ['KR_9000000000', ...old])
  expect(calls.filter((c) => c.startsWith('match:'))).toEqual([
    'match:KR_9000000000',
    ...old.slice(0, BACKFILL).map((id) => `match:${id}`),
  ])
})
