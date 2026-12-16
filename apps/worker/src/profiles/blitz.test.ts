import { expect, test } from 'vitest'
import { type BlitzAccount, type BlitzChampions, createBlitz, parseBlitz } from './blitz.ts'
import account from './fixtures/blitz-account.json' with { type: 'json' }
import champions from './fixtures/blitz-champions.json' with { type: 'json' }
import { blitzCandidate } from './fixtures.ts'
import type { Http } from './http.ts'

test('maps account, rank, current-season pool; puuid is never taken', () => {
  const c = blitzCandidate()
  expect(c).toMatchObject({
    source: 'blitz',
    puuid: null,
    riotId: { gameName: 'Hide on bush', tagLine: 'KR1' },
    level: 946,
    profileIconId: 6,
    rank: { tier: 'DIAMOND', division: 'I', lp: 75, wins: 448, losses: 371 },
    matches: [],
  })
  expect(c.championPool).toHaveLength(8)
  const azir = c.championPool?.find((x) => x.championKey === 777)
  expect(azir).toMatchObject({ championKey: 777, role: 'MIDDLE', queue: 'RANKED_SOLO', games: 63, wins: 31 })
  // Season totals incl. game time; CS = lane minions + neutral monsters.
  expect(azir?.stats?.seconds).toBeGreaterThan(0)
  // Ranked 5s (queue 710) from a real aggregate row.
  expect(c.championPool?.find((x) => x.queue === 'RANKED_5S')).toEqual({
    championKey: 131,
    role: 'MIDDLE',
    queue: 'RANKED_5S',
    games: 1,
    wins: 1,
    stats: {
      kills: 23,
      deaths: 6,
      assists: 9,
      cs: 193,
      damage: 48943,
      gold: 16124,
      doubleKills: 2,
      tripleKills: 0,
      quadraKills: 0,
      pentaKills: 0,
      seconds: 1416,
    },
  })
  expect(c.matchRefs).toBeUndefined()
})

test('older seasons and unranked accounts', () => {
  const rows = [
    ...(champions as BlitzChampions),
    { ...(champions as BlitzChampions)[0], riot_season_id: 15 },
  ] as BlitzChampions
  expect(parseBlitz(account as BlitzAccount, rows).championPool).toHaveLength(8)
  // A row without stat fields keeps games/wins with stats null; unknown queues are dropped.
  const bare = { champion_id: 1, role: 'TOP', queue_id: 440, riot_season_id: 16, game_count: 2, wins: 1 }
  const pool = parseBlitz(account as BlitzAccount, [bare, { ...bare, queue_id: 450 }]).championPool
  expect(pool).toEqual([{ championKey: 1, role: 'TOP', queue: 'RANKED_FLEX', games: 2, wins: 1, stats: null }])
  const none = parseBlitz({ ...(account as BlitzAccount), league_lol: null }, [])
  expect(none.rank).toBeNull()
  expect(none.championPool).toEqual([])
})

test('fetchProfile: 404 or a fuzzy-matched other Riot ID → null; account + pool use the platform and encoded name', async () => {
  const urls: string[] = []
  const get: Http = async (url) => {
    urls.push(url)
    if (url.includes('zzz')) return { status: 404, body: '' }
    if (url.includes('aggregate'))
      return { status: 200, body: (champions as BlitzChampions).filter((c) => url.endsWith(`/${c.queue_id}`)) }
    return { status: 200, body: account }
  }
  const src = createBlitz(get)
  const opts = { knownMatchIds: new Set<string>(), renew: false, depth: 20 }
  expect(await src.fetchProfile('KR', { gameName: 'zzz', tagLine: '1' }, opts)).toBeNull()
  // Blitz answers "Caps" with "Cäps"-style near matches: here the fixture is Hide on bush.
  expect(await src.fetchProfile('KR', { gameName: 'Hide on bus', tagLine: 'KR1' }, opts)).toBeNull()
  urls.length = 0
  const c = await src.fetchProfile('KR', { gameName: 'hide on BUSH', tagLine: 'kr1' }, opts)
  expect(c?.level).toBe(946)
  expect(c?.championPool).toHaveLength(8)
  expect(urls).toEqual([
    'https://lol.v2.iesdev.com/riot_account/lol/KR/hide%20on%20BUSH/kr1',
    ...[420, 440, 710].map(
      (q) => `https://lol.v2.iesdev.com/lol/player_champion_aggregate/KR/hide%20on%20BUSH/kr1/${q}`,
    ),
  ])
})
