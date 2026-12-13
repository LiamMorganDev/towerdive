import { expect, test } from 'vitest'
import { createRiotClient } from './index.ts'

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers })

test('routes account/match to the regional host and summoner to the platform host', async () => {
  const urls: string[] = []
  const riot = createRiotClient({
    apiKey: 'k',
    fetch: (async (url: string) => {
      urls.push(url)
      return url.includes('by-riot-id') ? json(404, {}) : json(200, { puuid: 'p', summonerLevel: 1, profileIconId: 1 })
    }) as typeof fetch,
  })
  expect(await riot.accountByRiotId('euw1', 'Some One', 'EUW')).toBeNull()
  await riot.summonerByPuuid('euw1', 'p')
  expect(urls).toEqual([
    'https://europe.api.riotgames.com/riot/account/v1/accounts/by-riot-id/Some%20One/EUW',
    'https://euw1.api.riotgames.com/lol/summoner/v4/summoners/by-puuid/p',
  ])
})

test('waits out a 429 using Retry-After, then succeeds', async () => {
  const slept: number[] = []
  let n = 0
  const riot = createRiotClient({
    apiKey: 'k',
    sleep: async (ms) => void slept.push(ms),
    fetch: (async () =>
      n++ === 0 ? json(429, {}, { 'retry-after': '2' }) : json(200, ['KR_1'])) as unknown as typeof fetch,
  })
  expect(await riot.matchIdsByPuuid('kr', 'p', { type: 'ranked' })).toEqual(['KR_1'])
  expect(slept).toEqual([2000])
})

test('throttles to 20 calls per second per host', async () => {
  const slept: number[] = []
  const riot = createRiotClient({
    apiKey: 'k',
    sleep: async (ms) => {
      slept.push(ms)
      await new Promise((r) => setTimeout(r, ms))
    },
    fetch: (async () => json(200, [])) as unknown as typeof fetch,
  })
  for (let i = 0; i < 21; i++) await riot.leagueEntriesByPuuid('kr', 'p')
  expect(slept.length).toBeGreaterThan(0)
})

test('spectator and mastery hit the platform host; 404 means not in game / never played', async () => {
  const urls: string[] = []
  const riot = createRiotClient({
    apiKey: 'k',
    fetch: (async (url: string) => {
      urls.push(url)
      return json(404, {})
    }) as typeof fetch,
  })
  expect(await riot.activeGame('euw1', 'p')).toBeNull()
  expect(await riot.mastery('euw1', 'p', 103)).toBeNull()
  expect(urls).toEqual([
    'https://euw1.api.riotgames.com/lol/spectator/v5/active-games/by-summoner/p',
    'https://euw1.api.riotgames.com/lol/champion-mastery/v4/champion-masteries/by-puuid/p/by-champion/103',
  ])
})

test('matchIdsByPuuid omits type query param when undefined so Riot returns all queues', async () => {
  const urls: string[] = []
  const riot = createRiotClient({
    apiKey: 'k',
    fetch: (async (url: string) => {
      urls.push(url)
      return json(200, ['EUW1_1'])
    }) as typeof fetch,
  })
  await riot.matchIdsByPuuid('euw1', 'p', { type: 'ranked', count: 20 })
  await riot.matchIdsByPuuid('euw1', 'p', { count: 20 })
  await riot.matchIdsByPuuid('euw1', 'p')
  expect(urls).toEqual([
    'https://europe.api.riotgames.com/lol/match/v5/matches/by-puuid/p/ids?count=20&type=ranked',
    'https://europe.api.riotgames.com/lol/match/v5/matches/by-puuid/p/ids?count=20',
    'https://europe.api.riotgames.com/lol/match/v5/matches/by-puuid/p/ids?count=20',
  ])
})
