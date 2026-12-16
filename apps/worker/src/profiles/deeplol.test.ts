import { expect, test } from 'vitest'
import { createDeeplol, type DeeplolMatches, type DeeplolRank, type DeeplolSummoner, parseDeeplol } from './deeplol.ts'
import matches from './fixtures/deeplol-matches.json' with { type: 'json' }
import rank from './fixtures/deeplol-rank.json' with { type: 'json' }
import unranked from './fixtures/deeplol-rank-unranked.json' with { type: 'json' }
import summoner from './fixtures/deeplol-summoner.json' with { type: 'json' }
import { deeplolCandidate } from './fixtures.ts'
import type { Http } from './http.ts'

test('maps summoner, rank and 10-player matches; puuid is never taken', () => {
  const c = deeplolCandidate()
  expect(c).toMatchObject({
    source: 'deeplol',
    puuid: null,
    riotId: { gameName: 'Hide on bush', tagLine: 'KR1' },
    level: 946,
    profileIconId: 6,
    rank: { tier: 'DIAMOND', division: 'I', lp: 75, wins: 448, losses: 371 },
  })
  expect(c.championPool).toBeUndefined()
  expect(c.matches).toHaveLength(3)
  const m = c.matches[0]
  expect(m).toMatchObject({
    riotMatchId: 'KR_8421752997',
    queueId: 420,
    patch: '16.20',
    startedAt: '2026-10-16T16:36:23.474Z',
    durationSec: 1011,
    remake: false,
  })
  const me = m?.participants.find((p) => p.gameName === 'Hide on bush')
  expect(me).toMatchObject({
    puuid: null,
    profileIconId: 6,
    championKey: 3,
    team: 'RED',
    role: 'MIDDLE',
    win: true,
    kills: 7,
    cs: 123,
    damage: 13660,
    gold: 8205,
  })
  expect(me?.items).toEqual([3152, 3173, 2055, 4005, 1056, 1082, 3364])
})

test('skips stored matches, non-5v5 queues and short rosters; keeps ARAM/rotating with role null', () => {
  const s = summoner as unknown as DeeplolSummoner
  const all = matches as unknown as DeeplolMatches
  const known = parseDeeplol(s, rank as unknown as DeeplolRank, all, new Set(['KR_8421752997']))
  expect(known.matches).toHaveLength(2)
  const first = all.match_json_list[0] as DeeplolMatches['match_json_list'][number]
  const odd = {
    match_json_list: [
      {
        ...first,
        match_basic_dict: { ...first.match_basic_dict, match_id: 'KR_1', queue_id: 450 },
        participants_list: first.participants_list.map((p) => ({ ...p, position: '' })),
      },
      { ...first, match_basic_dict: { ...first.match_basic_dict, match_id: 'KR_2', queue_id: 1700 } },
      { ...first, match_basic_dict: { ...first.match_basic_dict, match_id: 'KR_3', queue_id: 850 } },
      { ...first, participants_list: first.participants_list.slice(0, 9) },
    ],
  }
  const parsed = parseDeeplol(s, rank as unknown as DeeplolRank, odd, new Set())
  expect(parsed.matches.map((m) => [m.riotMatchId, m.queueId])).toEqual([['KR_1', 450]])
  expect(parsed.matches[0]?.participants.every((p) => p.role === null)).toBe(true)
})

test('unranked player: the empty real response gives rank null', () => {
  const c = parseDeeplol(
    summoner as unknown as DeeplolSummoner,
    unranked as unknown as DeeplolRank,
    { match_json_list: [] },
    new Set(),
  )
  expect(c.rank).toBeNull()
  expect(
    parseDeeplol(summoner as unknown as DeeplolSummoner, {} as DeeplolRank, { match_json_list: [] }, new Set()).rank,
  ).toBeNull()
})

test("fetchProfile: 404 or a fuzzy-matched other Riot ID → null; matches are asked with deeplol's own puuid", async () => {
  const urls: string[] = []
  const get: Http = async (url) => {
    urls.push(url)
    if (url.includes('zzz')) return { status: 404, body: { msg: 'not found' } }
    if (url.includes('/summoner/summoner?')) return { status: 200, body: summoner }
    if (url.includes('summoner-realtime')) return { status: 200, body: rank }
    return { status: 200, body: matches }
  }
  const src = createDeeplol(get)
  const opts = { knownMatchIds: new Set<string>(), renew: false, depth: 20 }
  expect(await src.fetchProfile('KR', { gameName: 'zzz', tagLine: '1' }, opts)).toBeNull()
  expect(await src.fetchProfile('KR', { gameName: 'Hide on bus', tagLine: 'KR1' }, opts)).toBeNull()
  const c = await src.fetchProfile('KR', { gameName: 'hide on bush', tagLine: 'KR1' }, opts)
  expect(c?.matches).toHaveLength(3)
  expect(urls.some((u) => u.includes('champion-stat'))).toBe(false)
  expect(urls.find((u) => u.includes('/match/matches'))).toContain('puu_id=deeplol-puuid-subject')
})
