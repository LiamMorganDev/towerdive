import { expect, test } from 'vitest'
import matches from './fixtures/ugg-matches.json' with { type: 'json' }
import profile from './fixtures/ugg-profile.json' with { type: 'json' }
import type { Http } from './http.ts'
import { createUgg, matchesToFetch, parseUggProfile, type UggMatches, type UggProfile, uggSeason } from './ugg.ts'

const p = profile as unknown as UggProfile

test('decodes profile + match details into a candidate', () => {
  const c = parseUggProfile('KR', p, matchesToFetch(p, 'KR', new Set()), matches as unknown as UggMatches)
  expect(c).toMatchObject({ source: 'ugg', puuid: null, level: 946, profileIconId: 6 })
  expect(c?.rank).toMatchObject({ tier: 'DIAMOND', division: 'I', lp: 75, wins: 448, losses: 371 })
  expect(c?.championPool?.find((x) => x.championKey === 777)).toMatchObject({ role: 'MIDDLE' })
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
    { knownMatchIds: new Set(), renew: true },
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
      { knownMatchIds: new Set(), renew: false },
    ),
  ).toBeNull()
  expect(uggSeason(new Date('2026-12-09'))).toBe(26)
})
