import { expect, test } from 'vitest'
import matches from './fixtures/ugg-matches.json' with { type: 'json' }
import profile from './fixtures/ugg-profile.json' with { type: 'json' }
import type { Http } from './http.ts'
import { createUgg, matchesToFetch, parseUggProfile, type UggMatches, type UggProfile, uggSeason } from './ugg.ts'

const p = profile as unknown as UggProfile

test('decodes profile + match details into a candidate', () => {
  const c = parseUggProfile('KR', p, matchesToFetch(p, 'KR', new Set()), matches as unknown as UggMatches, 26)
  expect(c).toMatchObject({ source: 'ugg', puuid: null, level: 946, profileIconId: 6 })
  // Season 25's final rank; Master has no division even though u.gg says "I".
  expect(c?.lastSeasonRank).toEqual({ tier: 'MASTER', division: null, lp: 285 })
  expect(c?.rank).toMatchObject({ tier: 'DIAMOND', division: 'I', lp: 75, wins: 448, losses: 371 })
  // Per role per queue, with season totals but no game time (CS/min unknown).
  expect(c?.championPool?.find((x) => x.championKey === 777)).toMatchObject({
    role: 'MIDDLE',
    queue: 'RANKED_SOLO',
    games: 61,
    stats: { kills: 300, deaths: 270, assists: 362, cs: 14562, doubleKills: 23, seconds: null },
  })
  expect(c?.matches).toHaveLength(3)
  const m = c?.matches[0]
  expect(m).toMatchObject({ riotMatchId: 'KR_8421752997', patch: '16.20', startedAt: '2026-10-16T16:36:23.474Z' })
  const me = m?.participants.find((x) => x.gameName === 'Hide on bush')
  expect(me).toMatchObject({ championKey: 3, team: 'RED', role: 'MIDDLE', win: true, cs: 123 })
  // Jungler: lane minions + jungle camps.
  expect(m?.participants.find((x) => x.role === 'JUNGLE' && x.team === 'BLUE')?.cs).toBe(119)
})

test('skips matches already stored', () => {
  expect(matchesToFetch(p, 'KR', new Set(['KR_8421752997'])).map((s) => s.matchId)).not.toContain(8421752997)
})

test('fetchProfile: unknown player → null, renew calls updatePlayerProfile first', async () => {
  const sent: string[] = []
  const post: Http = async (_url, init) => {
    const { query } = (init?.body ?? {}) as { query: string }
    sent.push(query.slice(0, 15))
    if (query.includes('updatePlayerProfile')) return { status: 200, body: { data: { updatePlayerProfile: {} } } }
    if (query.startsWith('query Matches')) return { status: 200, body: matches }
    return { status: 200, body: profile }
  }
  const src = createUgg(post, () => new Date('2026-12-09T00:00:00Z'))
  const c = await src.fetchProfile(
    'KR',
    { gameName: 'Hide on bush', tagLine: 'KR1' },
    { knownMatchIds: new Set(), renew: true, depth: 20 },
  )
  expect(c?.matches).toHaveLength(3)
  expect(sent).toEqual(['query U($region', 'query Profile($', 'query Matches($'])

  const missing: Http = async () => ({
    status: 200,
    body: { data: { info: null }, errors: [{ message: 'player_info_not_found' }] },
  })
  expect(
    await createUgg(missing).fetchProfile(
      'KR',
      { gameName: 'x', tagLine: 'y' },
      { knownMatchIds: new Set(), renew: false, depth: 20 },
    ),
  ).toBeNull()
  expect(uggSeason(new Date('2026-12-09'))).toBe(26)
})

test('last season: unranked then → null; no history field → no opinion', () => {
  const none = parseUggProfile('KR', p, [], { data: {} }, 27)
  expect(none?.lastSeasonRank).toBeNull()
  const old = { ...p, data: { ...p.data, history: undefined } } as unknown as UggProfile
  expect(parseUggProfile('KR', old, [], { data: {} }, 26)?.lastSeasonRank).toBeUndefined()
})

test('maps ARAM and rotating modes while skipping Arena/bots/missing queueType and nulling non-SR roles', () => {
  const baseSummary = p.data.matches?.matchSummaries[0]
  const baseDetail = (matches as unknown as UggMatches).data.m0
  if (!baseSummary || !baseDetail) throw new Error('expected u.gg fixture match')
  const syntheticProfile: UggProfile = {
    ...p,
    data: {
      ...p.data,
      matches: {
        matchSummaries: [
          { ...baseSummary, matchId: 101, queueType: 'howling_abyss_aram' },
          { ...baseSummary, matchId: 102, queueType: 'urf' },
          { ...baseSummary, matchId: 103, queueType: 'brawl' },
          { ...baseSummary, matchId: 104, queueType: 'ARAM_MAYHEM' },
          { ...baseSummary, matchId: 105, queueType: 'arena' },
          { ...baseSummary, matchId: 106, queueType: 'coop_vs_ai' },
          { ...baseSummary, matchId: 107, queueType: null },
        ],
      },
    },
  }
  const todo = matchesToFetch(syntheticProfile, 'KR', new Set())
  expect(todo.map((s) => s.matchId)).toEqual([101, 102, 103, 104])
  const details: UggMatches = {
    data: { m0: baseDetail, m1: baseDetail, m2: baseDetail, m3: baseDetail },
  }
  const c = parseUggProfile('KR', syntheticProfile, todo, details, 26)
  expect(c?.matches.map((m) => m.queueId)).toEqual([450, 1900, 2300, 2400])
  for (const m of c?.matches ?? []) {
    expect(m.firstDragon).toBeNull()
    expect(m.participants.every((x) => x.role === null)).toBe(true)
  }
})

test('pool per queue: Flex rows map to RANKED_FLEX; a row with a missing total keeps games/wins, stats null', () => {
  const flex = { championId: 103, totalMatches: 4, wins: 3, kills: 20, deaths: null }
  const withFlex = { ...p, data: { ...p.data, mid_440: [{ basicChampionPerformances: [flex] }] } } as UggProfile
  const pool = parseUggProfile('KR', withFlex, [], { data: {} }, 26)?.championPool ?? []
  expect(pool.find((x) => x.queue === 'RANKED_FLEX')).toEqual({
    championKey: 103,
    role: 'MIDDLE',
    queue: 'RANKED_FLEX',
    games: 4,
    wins: 3,
    stats: null,
  })
  expect(pool.filter((x) => x.queue === 'RANKED_5S')).toEqual([])
})

test('fetchProfile: a deep refresh pages summaries until a short page and fetches detail 10 matches per request; a failed batch drops only its games', async () => {
  const base = p.data.matches?.matchSummaries[0]
  const detail = (matches as unknown as UggMatches).data.m0
  if (!base || !detail) throw new Error('expected u.gg fixtures')
  const summaries = (from: number, n: number) =>
    Array.from({ length: n }, (_, i) => ({ ...base, matchId: from + i, queueType: 'ranked_solo_5x5' }))
  const first = { ...p, data: { ...p.data, matches: { matchSummaries: summaries(1000, 20) } } }
  const pages: string[] = []
  let batches = 0
  const post: Http = async (_url, init) => {
    const { query } = (init?.body ?? {}) as { query: string }
    if (query.startsWith('query Page')) {
      const page = Number(/page: (\d+)/.exec(query)?.[1])
      pages.push(String(page))
      const list = page === 2 ? summaries(2000, 20) : page === 3 ? summaries(3000, 5) : []
      return { status: 200, body: { data: { matches: { matchSummaries: list } } } }
    }
    if (query.startsWith('query Matches')) {
      if (++batches === 2) return { status: 503, body: 'busy' }
      const aliases = [...query.matchAll(/(m\d+): match\(/g)].map((x) => x[1] as string)
      return { status: 200, body: { data: Object.fromEntries(aliases.map((a) => [a, detail])) } }
    }
    return { status: 200, body: first }
  }
  const c = await createUgg(post, () => new Date('2026-12-09T00:00:00Z')).fetchProfile(
    'KR',
    { gameName: 'Hide on bush', tagLine: 'KR1' },
    { knownMatchIds: new Set(['KR_1000']), renew: false, depth: 100 },
  )
  expect(pages).toEqual(['2', '3'])
  expect(batches).toBe(5)
  expect(c?.matches).toHaveLength(34)
  expect(p.data.matches?.matchSummaries).toHaveLength(3) // fixture untouched
})
