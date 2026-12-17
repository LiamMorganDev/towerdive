import type { RiotClient, RiotLeagueEntry, RiotMatch, RiotTimeline } from '@towerdive/riot'
import { expect, test } from 'vitest'
import matchFixture from '../crawl/fixtures/match.json' with { type: 'json' }
import timelineFixture from '../crawl/fixtures/timeline.json' with { type: 'json' }
import { champion, deeplolCandidate, opggCandidate, riotMatchFixture, SUBJECT, uggCandidate } from './fixtures.ts'
import { BACKFILL, parseRiotMatch, riotGapFill, TIMELINES } from './riot.ts'

const crawlMatch = matchFixture as unknown as RiotMatch
const crawlTimeline = timelineFixture as unknown as RiotTimeline

type Fake = {
  entries?: RiotLeagueEntry[]
  failLeague?: boolean
  failTimeline?: boolean
  failMatch?: (id: string) => boolean
  failIds?: boolean
  summoner?: 'fail' | '404'
  match?: RiotMatch
}

function fakeRiot(rankedIds: string[], allIds: string[] = [], o: Fake = {}) {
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
    summonerByPuuid: async () => {
      if (o.summoner === 'fail') throw new Error('503')
      return log('summoner', o.summoner === '404' ? null : { puuid: 'p', summonerLevel: 946, profileIconId: 6 })
    },
    leagueEntriesByPuuid: async () => {
      if (o.failLeague) throw new Error('503')
      return log('league', o.entries ?? [])
    },
    matchIdsByPuuid: async (_p, _u, q) =>
      o.failIds
        ? Promise.reject(new Error('500'))
        : log(`ids:${q?.type ?? 'all'}:${q?.count}`, q?.type === 'ranked' ? rankedIds : allIds),
    match: async (_p, id) => {
      if (o.failMatch?.(id)) throw new Error('500')
      return log(`match:${id}`, o.match ?? riotMatchFixture)
    },
    activeGame: async () => null,
    mastery: async () => null,
    timeline: async (_p, id) => {
      calls.push(`timeline:${id}`)
      if (o.failTimeline) throw new Error('404')
      return crawlTimeline
    },
    apexLadder: unused,
    tierEntries: unused,
    // Profiles are on-demand: they must never queue behind the crawler's lane.
    get lowPriority(): RiotClient {
      throw new Error('profile gap fill used the low-priority lane')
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
  const c = await riotGapFill(riot, 'KR', SUBJECT, [opggCandidate(), uggCandidate()], new Set(), 20, champion)
  // Riot is primary: account, level/icon and ranks are always fetched, scrapers or not.
  expect(calls).toEqual([
    'account',
    'summoner',
    'league',
    'ids:ranked:20',
    'ids:all:20',
    'match:KR_9000000001',
    'timeline:KR_9000000001',
    'match:KR_9000000000',
    'timeline:KR_9000000000',
  ])
  expect(c).toMatchObject({ level: 946, profileIconId: 6, rank: null, flexRank: null })
})

test('scrapers all down: Riot fills account, summoner, rank and matches', async () => {
  const { riot, calls } = fakeRiot(['KR_8421752997'])
  const c = await riotGapFill(riot, 'KR', SUBJECT, [], new Set(), 20, champion)
  expect(calls).toEqual([
    'account',
    'summoner',
    'league',
    'ids:ranked:20',
    'ids:all:20',
    'match:KR_8421752997',
    'timeline:KR_8421752997',
  ])
  expect(c).toMatchObject({ source: 'riot', puuid: 'puuid-subject', level: 946, rank: null })
  expect(c?.matches).toHaveLength(1)
})

test('games only deeplol detailed are still fetched from Riot (deeplol has no puuids or vision score)', async () => {
  const { riot, calls } = fakeRiot(['KR_8421752997'])
  await riotGapFill(riot, 'KR', SUBJECT, [uggCandidate(), deeplolCandidate()], new Set(), 20, champion)
  expect(calls).not.toContain('match:KR_8421752997') // u.gg has it too
  const { riot: r2, calls: c2 } = fakeRiot(['KR_8421752997'])
  await riotGapFill(r2, 'KR', SUBJECT, [deeplolCandidate()], new Set(), 20, champion)
  expect(c2).toContain('match:KR_8421752997')
})

test('20 newer non-ranked games do not truncate older ranked IDs out of gap-fill', async () => {
  const newerNonRanked = Array.from({ length: 20 }, (_, i) => `KR_${9_000_000_020 - i}`)
  const olderRanked = ['KR_8500000002', 'KR_8500000001']
  const { riot, calls } = fakeRiot(olderRanked, newerNonRanked)
  await riotGapFill(riot, 'KR', SUBJECT, [opggCandidate()], new Set(newerNonRanked), 20, champion)
  expect(calls.filter((c) => c.startsWith('match:'))).toEqual(['match:KR_8500000002', 'match:KR_8500000001'])
})

test('a deep refresh asks Riot for up to 100 ids per list', async () => {
  const { riot, calls } = fakeRiot([])
  await riotGapFill(riot, 'KR', SUBJECT, [opggCandidate()], new Set(), 100, champion)
  expect(calls).toEqual(['account', 'summoner', 'league', 'ids:ranked:100', 'ids:all:100'])
})

test('backfill: stored games without spells/runes are re-fetched, at most BACKFILL per refresh, before new games (so they get a timeline within the cap)', async () => {
  const old = Array.from({ length: BACKFILL + 2 }, (_, i) => `KR_${8_000_000_100 - i}`)
  const { riot, calls } = fakeRiot(['KR_9000000000'])
  await riotGapFill(riot, 'KR', SUBJECT, [opggCandidate()], new Set(), 20, champion, ['KR_9000000000', ...old])
  expect(calls.filter((c) => c.startsWith('match:'))).toEqual([
    ...old.slice(0, BACKFILL).map((id) => `match:${id}`),
    'match:KR_9000000000',
  ])
})

const ranked = (tier: string, rank: string) =>
  ({ queueType: 'RANKED_SOLO_5x5', tier, rank, leaguePoints: 40, wins: 30, losses: 20 }) as RiotLeagueEntry

test('rank: Riot answers per queue; no entry for a queue is unranked (null), not a gap', async () => {
  const { riot } = fakeRiot([], [], { entries: [ranked('GOLD', 'II')] })
  const c = await riotGapFill(riot, 'KR', SUBJECT, [opggCandidate()], new Set(), 20, champion)
  expect(c?.rank).toMatchObject({
    queue: 'RANKED_SOLO_5x5',
    tier: 'GOLD',
    division: 'II',
    lp: 40,
    wins: 30,
    losses: 20,
  })
  expect(c?.flexRank).toBeNull()
})

test('a failed league / summoner call is a gap (undefined / null level), the matches are kept', async () => {
  const { riot } = fakeRiot(['KR_8421752997'], [], { failLeague: true })
  const c = await riotGapFill(riot, 'KR', SUBJECT, [], new Set(), 20, champion)
  expect(c?.rank).toBeUndefined()
  expect(c?.flexRank).toBeUndefined()
  expect(c?.matches).toHaveLength(1)
})

test('timeline: every player gets perks, shards, skill order, purchases, @15 and lane opponent, source riot', async () => {
  const { riot } = fakeRiot(['EUW1_1001'], [], { match: crawlMatch })
  const c = await riotGapFill(riot, 'EUW1', SUBJECT, [], new Set(), 20, champion)
  const top = c?.matches[0]?.participants.find((p) => p.puuid === 't4-p0')
  expect(top?.detail).toMatchObject({
    primaryStyle: 8100,
    perks: [8112, 8139, 8138, 8135, 8304, 8345],
    shards: [5008, 5008, 5011],
    skillOrder: ['Q', 'W', 'Q', 'E'],
    goldAt15: 15000,
    xpAt15: 7500,
    laneOpponentPuuid: 't4-p5',
    laneOpponentChampionId: 'C6',
    source: 'riot',
  })
  expect(top?.detail?.itemPurchases).toHaveLength(3)
  expect(c?.matches[0]?.participants.every((p) => p.detail?.source === 'riot')).toBe(true)
})

test('a failed timeline keeps the match without its timeline fields (perks and lane opponent stay)', async () => {
  const { riot, calls } = fakeRiot(['EUW1_1001'], [], { match: crawlMatch, failTimeline: true })
  const c = await riotGapFill(riot, 'EUW1', SUBJECT, [], new Set(), 20, champion)
  expect(calls).toContain('timeline:EUW1_1001')
  expect(c?.matches).toHaveLength(1)
  expect(c?.matches[0]?.participants.find((p) => p.puuid === 't4-p0')?.detail).toMatchObject({
    perks: [8112, 8139, 8138, 8135, 8304, 8345],
    skillOrder: null,
    itemPurchases: null,
    goldAt15: null,
    laneOpponentPuuid: 't4-p5',
    source: 'riot',
  })
})

test('a game that is not stored (Arena) costs no timeline call', async () => {
  const arena = { ...riotMatchFixture, info: { ...riotMatchFixture.info, queueId: 1700 } }
  const { riot, calls } = fakeRiot(['KR_1'], [], { match: arena })
  await riotGapFill(riot, 'KR', SUBJECT, [], new Set(), 20, champion)
  expect(calls.some((c) => c.startsWith('timeline:'))).toBe(false)
})

test('one game whose fetch fails is skipped; the rest of the Riot candidate (puuid, rank, other games) survives', async () => {
  const { riot, calls } = fakeRiot(['KR_3', 'KR_2', 'KR_1'], [], { failMatch: (id) => id === 'KR_2' })
  const c = await riotGapFill(riot, 'KR', SUBJECT, [], new Set(), 20, champion)
  expect(c).toMatchObject({ puuid: 'puuid-subject', level: 946 })
  expect(c?.matches).toHaveLength(2)
  expect(calls.filter((x) => x.startsWith('timeline:'))).toEqual(['timeline:KR_3', 'timeline:KR_1'])
})

test("timelines: Summoner's Rift only, the newest TIMELINES per refresh; the rest keep their match without timeline fields", async () => {
  const ids = Array.from({ length: TIMELINES + 3 }, (_, i) => `KR_${9_000_000_100 - i}`)
  const { riot, calls } = fakeRiot(ids)
  const c = await riotGapFill(riot, 'KR', SUBJECT, [], new Set(), 100, champion)
  expect(calls.filter((x) => x.startsWith('timeline:'))).toHaveLength(TIMELINES)
  expect(calls.filter((x) => x.startsWith('timeline:')).at(-1)).toBe(`timeline:${ids[TIMELINES - 1]}`)
  expect(c?.matches).toHaveLength(TIMELINES + 3)
  expect(c?.matches.at(-1)?.participants[0]?.detail).toMatchObject({ skillOrder: null, source: 'riot' })
  // ARAM: stored, no timeline call.
  const aram = { ...riotMatchFixture, info: { ...riotMatchFixture.info, queueId: 450 } }
  const { riot: r2, calls: c2 } = fakeRiot(['KR_5'], [], { match: aram })
  expect((await riotGapFill(r2, 'KR', SUBJECT, [], new Set(), 20, champion))?.matches).toHaveLength(1)
  expect(c2.some((x) => x.startsWith('timeline:'))).toBe(false)
})

test('a failed id list keeps puuid, level and rank (no games from it)', async () => {
  const { riot } = fakeRiot([], [], { failIds: true })
  const c = await riotGapFill(riot, 'KR', SUBJECT, [], new Set(), 20, champion)
  expect(c).toMatchObject({ puuid: 'puuid-subject', level: 946, rank: null })
  expect(c?.matches).toEqual([])
})

test('summoner-v4 down with no scraped level: fails before any match call; a scraped level carries on; 404 = unknown player', async () => {
  const down = fakeRiot(['KR_8421752997'], [], { summoner: 'fail' })
  await expect(riotGapFill(down.riot, 'KR', SUBJECT, [], new Set(), 20, champion)).rejects.toThrow(
    'riot summoner unavailable',
  )
  expect(down.calls.some((c) => c.startsWith('ids') || c.startsWith('match'))).toBe(false)
  const withLevel = fakeRiot(['KR_8421752997'], [], { summoner: 'fail' })
  expect(await riotGapFill(withLevel.riot, 'KR', SUBJECT, [opggCandidate()], new Set(), 20, champion)).not.toBeNull()
  const none = fakeRiot(['KR_8421752997'], [], { summoner: '404' })
  expect(await riotGapFill(none.riot, 'KR', SUBJECT, [], new Set(), 20, champion)).toBeNull()
})

test('lists every Riot match id as matchRefs', async () => {
  const { riot } = fakeRiot(['KR_8421752997'], ['KR_8421752998'])
  const c = await riotGapFill(riot, 'KR', SUBJECT, [], new Set(), 20, champion)
  expect(c?.matchRefs?.map((r) => r.riotMatchId).sort()).toEqual(['KR_8421752997', 'KR_8421752998'])
})
