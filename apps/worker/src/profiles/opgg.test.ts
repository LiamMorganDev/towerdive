import { expect, test } from 'vitest'
import games from './fixtures/opgg-games.json' with { type: 'json' }
import search from './fixtures/opgg-search.json' with { type: 'json' }
import summary from './fixtures/opgg-summary.json' with { type: 'json' }
import type { Http } from './http.ts'
import { createOpgg, type OpggGames, type OpggSummary, parseOpggProfile } from './opgg.ts'

const opts = { knownMatchIds: new Set<string>(), renew: false }

test('decodes summary + games into a candidate', () => {
  const p = parseOpggProfile(summary as unknown as OpggSummary, games as unknown as OpggGames)
  expect(p).toMatchObject({ source: 'opgg', puuid: 'puuid-subject', level: 946, profileIconId: 6 })
  expect(p.riotId).toEqual({ gameName: 'Hide on bush', tagLine: 'KR1' })
  expect(p.rank).toEqual({ queue: 'RANKED_SOLO_5x5', tier: 'DIAMOND', division: 'I', lp: 75, wins: 448, losses: 371 })
  expect(p.championPool?.[0]).toEqual({ championKey: 777, role: null, games: 63, wins: 31 })
  expect(p.matches).toHaveLength(3)
  const [m] = p.matches
  // created_at is the game end; start = end - duration, matching u.gg's matchCreationTime to the second.
  expect(m).toMatchObject({ riotMatchId: null, queueId: 420, patch: '16.20', startedAt: '2026-10-16T16:36:23.000Z' })
  expect(m?.firstDragon).toBe('BLUE')
  const me = m?.participants.find((x) => x.puuid === 'puuid-subject')
  expect(me).toMatchObject({
    championKey: 3,
    team: 'RED',
    role: 'MIDDLE',
    win: true,
    kills: 7,
    cs: 123,
    profileIconId: 6,
  })
  expect(me?.items).toEqual([3152, 3173, 2055, 4005, 1056, 1082, 3364])
})

test('fetchProfile: unknown player → null; renew polls until op.gg says fresh', async () => {
  const calls: string[] = []
  let renewals = 0
  const get: Http = async (url, init) => {
    calls.push(`${init?.method ?? 'GET'} ${url.replace(/\?.*/, '')}`)
    if (url.includes('riot_id=Nobody')) return { status: 200, body: { data: [] } }
    if (url.includes('riot_id=')) return { status: 200, body: search }
    if (url.endsWith('/renewal'))
      return ++renewals < 2
        ? { status: 200, body: { data: { finish: false, delay: 1 } } }
        : { status: 202, body: { message: 'Already renewed.' } }
    return { status: 200, body: url.includes('/games') ? games : summary }
  }
  const src = createOpgg(get)
  expect(await src.fetchProfile('KR', { gameName: 'Nobody', tagLine: 'KR1' }, opts)).toBeNull()
  const p = await src.fetchProfile('KR', { gameName: 'Hide on bush', tagLine: 'KR1' }, { ...opts, renew: true })
  expect(p?.matches).toHaveLength(3)
  expect(renewals).toBe(2)
  expect(calls).toContain('GET https://lol-api-summoner.op.gg/api/kr/summoners/sid-subject/summary')
})
