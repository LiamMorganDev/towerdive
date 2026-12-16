import { expect, test } from 'vitest'
import profile from './fixtures/xdx-profile.json' with { type: 'json' }
import { SUBJECT, xdxCandidate } from './fixtures.ts'
import type { Http } from './http.ts'
import { createXdx, parseXdx, type XdxProfile } from './xdx.ts'

const p = profile as unknown as XdxProfile

test('maps rank, level, icon and Riot match ids with their start times; puuid is never taken', () => {
  expect(xdxCandidate()).toMatchObject({
    source: 'xdx',
    puuid: null,
    riotId: SUBJECT,
    level: 946,
    profileIconId: 6,
    rank: { tier: 'DIAMOND', division: 'I', lp: 75, wins: 448, losses: 371 },
    matches: [],
  })
  const refs = xdxCandidate().matchRefs
  expect(refs).toHaveLength(7)
  // The oldest entries have no time.
  expect(refs?.at(-1)).toEqual({ riotMatchId: 'KR_8398881550' })
  expect(refs?.[0]).toEqual({ riotMatchId: 'KR_8421752997', startedAt: '2026-10-16T16:36:23.000Z' })
})

test('rejects a profile that is another region or another Riot ID (the slug has no region)', () => {
  expect(parseXdx('EUW1', SUBJECT, p)).toBeNull()
  expect(parseXdx('KR', { gameName: 'Other', tagLine: 'KR1' }, p)).toBeNull()
  expect(parseXdx('KR', SUBJECT, {} as XdxProfile)).toBeNull()
  // Unranked: empty rank fields.
  expect(parseXdx('KR', SUBJECT, { ...p, 'solo-tier': '' })?.rank).toBeNull()
})

test('fetchProfile requests the lower-case slug without spaces', async () => {
  const urls: string[] = []
  const get: Http = async (url) => {
    urls.push(url)
    return { status: 200, body: profile }
  }
  const c = await createXdx(get).fetchProfile('KR', SUBJECT, { knownMatchIds: new Set(), renew: false, depth: 20 })
  expect(c?.level).toBe(946)
  expect(urls).toEqual(['https://p1.xdx.gg/rid/1/hideonbush-kr1'])
})
