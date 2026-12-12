import type { RiotClient } from '@towerdive/riot'
import { expect, test } from 'vitest'
import { deeplolCandidate, opggCandidate, riotMatchFixture, SUBJECT, uggCandidate } from './fixtures.ts'
import { parseRiotMatch, riotGapFill } from './riot.ts'

function fakeRiot(ids: string[]) {
  const calls: string[] = []
  const log = <T>(call: string, value: T) => {
    calls.push(call)
    return value
  }
  const riot: RiotClient = {
    accountByRiotId: async () => log('account', { puuid: 'puuid-subject', ...SUBJECT }),
    summonerByPuuid: async () => log('summoner', { puuid: 'p', summonerLevel: 946, profileIconId: 6 }),
    leagueEntriesByPuuid: async () => log('league', []),
    matchIdsByPuuid: async (_p, _u, q) => log(`ids:${q.type}`, q.type === 'ranked' ? ids : []),
    match: async (_p, id) => log(`match:${id}`, riotMatchFixture),
    activeGame: async () => null,
    mastery: async () => null,
  }
  return { riot, calls }
}

test('match-v5 → candidate', () => {
  const m = parseRiotMatch(riotMatchFixture)
  expect(m).toMatchObject({ riotMatchId: 'KR_8421752997', patch: '16.20', firstDragon: 'BLUE', remake: false })
  expect(m?.startedAt).toBe('2026-10-16T16:36:23.474Z')
  expect(parseRiotMatch({ ...riotMatchFixture, info: { ...riotMatchFixture.info, queueId: 450 } })).toBeNull()
})

test('with full scraper data, Riot only lists ids and fetches the one nobody had', async () => {
  const { riot, calls } = fakeRiot(['KR_8421752997', 'KR_9000000000'])
  const c = await riotGapFill(riot, 'KR', SUBJECT, [opggCandidate(), uggCandidate()], new Set())
  expect(calls).toEqual(['ids:ranked', 'ids:normal', 'match:KR_9000000000'])
  expect(c?.rank).toBeUndefined()
  expect(c?.level).toBeNull()
})

test('scrapers all down: Riot fills account, summoner, rank and matches', async () => {
  const { riot, calls } = fakeRiot(['KR_8421752997'])
  const c = await riotGapFill(riot, 'KR', SUBJECT, [], new Set())
  expect(calls).toEqual(['account', 'summoner', 'league', 'ids:ranked', 'ids:normal', 'match:KR_8421752997'])
  expect(c).toMatchObject({ source: 'riot', puuid: 'puuid-subject', level: 946, rank: null })
  expect(c?.matches).toHaveLength(1)
})

test('games only deeplol detailed are still fetched from Riot (deeplol has no puuids or vision score)', async () => {
  const { riot, calls } = fakeRiot(['KR_8421752997'])
  await riotGapFill(riot, 'KR', SUBJECT, [uggCandidate(), deeplolCandidate()], new Set())
  expect(calls).not.toContain('match:KR_8421752997') // u.gg has it too
  const { riot: r2, calls: c2 } = fakeRiot(['KR_8421752997'])
  await riotGapFill(r2, 'KR', SUBJECT, [deeplolCandidate()], new Set())
  expect(c2).toContain('match:KR_8421752997')
})
