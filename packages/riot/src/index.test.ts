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

test('retries once when the connection drops, then gives up', async () => {
  let n = 0
  const drop = (ok: number) =>
    createRiotClient({
      apiKey: 'k',
      fetch: (async () => {
        if (n++ < ok) throw new TypeError('terminated')
        return json(200, ['KR_1'])
      }) as unknown as typeof fetch,
    })
  expect(await drop(1).matchIdsByPuuid('kr', 'p')).toEqual(['KR_1'])
  n = 0
  await expect(drop(2).matchIdsByPuuid('kr', 'p')).rejects.toThrow('terminated')
  expect(n).toBe(2)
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
  await riot.matchIdsByPuuid('euw1', 'p', { count: 20, queue: 420, startTime: 1700000000 })
  await riot.matchIdsByPuuid('euw1', 'p')
  expect(urls).toEqual([
    'https://europe.api.riotgames.com/lol/match/v5/matches/by-puuid/p/ids?count=20&type=ranked',
    'https://europe.api.riotgames.com/lol/match/v5/matches/by-puuid/p/ids?count=20',
    'https://europe.api.riotgames.com/lol/match/v5/matches/by-puuid/p/ids?count=20&queue=420&startTime=1700000000',
    'https://europe.api.riotgames.com/lol/match/v5/matches/by-puuid/p/ids?count=20',
  ])
})

test('ladders, division pages and timeline hit the right hosts and paths', async () => {
  const urls: string[] = []
  const riot = createRiotClient({
    apiKey: 'k',
    fetch: (async (url: string) => {
      urls.push(url)
      if (url.includes('/timeline'))
        return json(200, {
          metadata: { matchId: 'EUW1_1' },
          info: {
            frameInterval: 60_000,
            participants: [{ participantId: 1, puuid: 'p' }],
            frames: [
              {
                timestamp: 0,
                participantFrames: {
                  '1': { participantId: 1, totalGold: 500, xp: 0, level: 1, minionsKilled: 0, jungleMinionsKilled: 0 },
                },
                events: [
                  { type: 'SKILL_LEVEL_UP', timestamp: 1, participantId: 1, skillSlot: 1, levelUpType: 'NORMAL' },
                ],
              },
            ],
          },
        })
      if (url.includes('leagues/by-queue'))
        return json(200, {
          tier: 'CHALLENGER',
          queue: 'RANKED_SOLO_5x5',
          entries: [{ puuid: 'p', rank: 'I', leaguePoints: 1500, wins: 300, losses: 250 }],
        })
      return json(200, [
        { puuid: 'p', queueType: 'RANKED_SOLO_5x5', tier: 'EMERALD', rank: 'IV', leaguePoints: 1, wins: 1, losses: 0 },
      ])
    }) as typeof fetch,
  })
  const ladder = await riot.apexLadder('kr', 'CHALLENGER', 'RANKED_SOLO_5x5')
  expect(ladder.entries[0]?.puuid).toBe('p')
  await riot.apexLadder('kr', 'GRANDMASTER', 'RANKED_SOLO_5x5')
  await riot.apexLadder('na1', 'MASTER', 'RANKED_FLEX_SR')
  expect((await riot.tierEntries('euw1', 'RANKED_SOLO_5x5', 'EMERALD', 'IV'))[0]?.puuid).toBe('p')
  await riot.tierEntries('euw1', 'RANKED_SOLO_5x5', 'DIAMOND', 'I', 3)
  const tl = await riot.timeline('euw1', 'EUW1_1')
  expect(tl.info.frames[0]?.events[0]?.skillSlot).toBe(1)
  expect(urls).toEqual([
    'https://kr.api.riotgames.com/lol/league/v4/challengerleagues/by-queue/RANKED_SOLO_5x5',
    'https://kr.api.riotgames.com/lol/league/v4/grandmasterleagues/by-queue/RANKED_SOLO_5x5',
    'https://na1.api.riotgames.com/lol/league/v4/masterleagues/by-queue/RANKED_FLEX_SR',
    'https://euw1.api.riotgames.com/lol/league/v4/entries/RANKED_SOLO_5x5/EMERALD/IV?page=1',
    'https://euw1.api.riotgames.com/lol/league/v4/entries/RANKED_SOLO_5x5/DIAMOND/I?page=3',
    'https://europe.api.riotgames.com/lol/match/v5/matches/EUW1_1/timeline',
  ])
})

test('low-priority calls wait while default-priority calls are queued on the same host', async () => {
  const order: string[] = []
  const timers: (() => void)[] = []
  // Manual clock: sleeps resolve only when the test releases them.
  const riot = createRiotClient({
    apiKey: 'k',
    sleep: () => new Promise<void>((r) => timers.push(r)),
    fetch: (async (url: string) => {
      order.push(url.replace(/^https:\/\/([^.]+)\..*\/([^/]+)$/, '$1:$2'))
      return json(200, [])
    }) as typeof fetch,
  })
  // Fill the 20/s window on kr so every later call has to wait.
  for (let i = 0; i < 20; i++) await riot.leagueEntriesByPuuid('kr', `f${i}`)
  order.length = 0
  const low = riot.lowPriority.leagueEntriesByPuuid('kr', 'low')
  const otherHost = riot.lowPriority.leagueEntriesByPuuid('euw1', 'other')
  await otherHost
  const high = [riot.leagueEntriesByPuuid('kr', 'high1'), riot.leagueEntriesByPuuid('kr', 'high2')]
  // A different host is not blocked by kr's queue.
  expect(order).toEqual(['euw1:other'])
  const realNow = Date.now
  Date.now = () => realNow() + 5_000 // window passed
  try {
    while (order.length < 4) {
      for (const wake of timers.splice(0)) wake()
      await new Promise((r) => setTimeout(r, 0))
    }
    await Promise.all([low, ...high])
  } finally {
    Date.now = realNow
  }
  expect(order).toEqual(['euw1:other', 'kr:high1', 'kr:high2', 'kr:low'])
})

test('low-priority calls stop at 85% of each window so on-demand calls keep headroom', async () => {
  const slept: number[] = []
  const riot = createRiotClient({
    apiKey: 'k',
    sleep: async (ms) => {
      slept.push(ms)
      throw new Error('stop') // the 18th low call would have to wait: end the loop
    },
    fetch: (async () => json(200, [])) as unknown as typeof fetch,
  })
  for (let i = 0; i < 17; i++) await riot.lowPriority.leagueEntriesByPuuid('kr', `l${i}`)
  expect(slept).toEqual([])
  await expect(riot.lowPriority.leagueEntriesByPuuid('kr', 'l17')).rejects.toThrow('stop')
  expect(slept).toHaveLength(1)
  // A default-priority call still fits in the same window (17 of 20 used).
  await riot.leagueEntriesByPuuid('kr', 'on-demand')
  expect(slept).toHaveLength(1)
})

test('counts calls per host by lane: a 2-minute window and a drain that resets', async () => {
  const riot = createRiotClient({ apiKey: 'k', fetch: (async () => json(200, [])) as unknown as typeof fetch })
  await riot.leagueEntriesByPuuid('kr', 'a')
  await riot.lowPriority.leagueEntriesByPuuid('kr', 'b')
  await riot.lowPriority.matchIdsByPuuid('kr', 'b') // regional host: europe/asia counted apart from kr
  const realNow = Date.now
  expect(riot.windowCalls()).toEqual({ kr: { crawler: 1, onDemand: 1 }, asia: { crawler: 1, onDemand: 0 } })
  Date.now = () => realNow() + 121_000 // the window slides past all of them
  try {
    expect(riot.windowCalls()).toEqual({ kr: { crawler: 0, onDemand: 0 }, asia: { crawler: 0, onDemand: 0 } })
  } finally {
    Date.now = realNow
  }
  // Drain returns everything since the last drain (both clients share it), then starts again from zero.
  expect(riot.drainCalls()).toEqual({ kr: { crawler: 1, onDemand: 1 }, asia: { crawler: 1, onDemand: 0 } })
  expect(riot.drainCalls()).toEqual({})
})
