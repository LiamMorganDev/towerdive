import { createDb, matches, matchParticipants, riotAccounts } from '@towerdive/db'
import {
  type RiotClient,
  type RiotMatch,
  type Platform as RiotPlatform,
  type RiotTimeline,
  regionalRoute,
} from '@towerdive/riot'
import { CRAWL_PLATFORM_INFO, type Platform, platformSchema } from '@towerdive/shared'
import type { Job } from 'bullmq'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { champion } from '../profiles/fixtures.ts'
import ladderFixture from './fixtures/ladder.json' with { type: 'json' }
import matchFixture from './fixtures/match.json' with { type: 'json' }
import timelineFixture from './fixtures/timeline.json' with { type: 'json' }
import { toCrawledMatch } from './ingest.ts'
import { crawlProcessor, TICK_EVERY_MS } from './jobs.ts'

// Needs a migrated Postgres: DATABASE_URL=... pnpm --filter @towerdive/worker test
const url = process.env.DATABASE_URL
const baseMatch = matchFixture as unknown as RiotMatch
const baseTimeline = timelineFixture as unknown as RiotTimeline
const NOW = new Date('2026-12-16T10:00:00Z')

/** Game under another id/start with its own players, so the stored games never share Riot IDs unless a test wants it. */
function game(id: string, startedAt: string, prefix = 'Beta') {
  const m: RiotMatch = structuredClone(baseMatch)
  m.metadata.matchId = id
  m.info.gameCreation = Date.parse(startedAt)
  m.info.participants.forEach((p, i) => {
    p.riotIdGameName = `${prefix}${i}`
    p.puuid = `${id}-p${i}`
  })
  const tl: RiotTimeline = structuredClone(baseTimeline)
  tl.metadata.matchId = id
  tl.info.participants = m.info.participants.map((p, i) => ({ participantId: i + 1, puuid: p.puuid }))
  return { m, tl }
}

/** A client where only the low-priority lane works: any default-priority call fails the test. */
function fakeRiot(handlers: {
  ids?: (puuid: string, q: unknown) => string[]
  games?: Record<string, { m: RiotMatch; tl: RiotTimeline }>
}) {
  const calls: string[] = []
  const fail = async (): Promise<never> => {
    throw new Error('default-priority Riot call from the crawler')
  }
  const low: RiotClient = {
    accountByRiotId: fail,
    summonerByPuuid: fail,
    leagueEntriesByPuuid: fail,
    activeGame: fail,
    mastery: fail,
    matchIdsByPuuid: async (_p, puuid, q) => {
      calls.push(`ids:${puuid}:${JSON.stringify(q)}`)
      return handlers.ids?.(puuid, q) ?? []
    },
    match: async (_p, id) => {
      calls.push(`match:${id}`)
      const g = handlers.games?.[id]
      return g ? g.m : fail()
    },
    timeline: async (_p, id) => {
      calls.push(`timeline:${id}`)
      const g = handlers.games?.[id]
      return g ? g.tl : fail()
    },
    apexLadder: async (_p, tier) => {
      calls.push(`apex:${tier}`)
      return ladderFixture.apex[tier] as never
    },
    tierEntries: async (_p, _q, tier, division, page = 1) => {
      calls.push(`entries:${tier}:${division}:${page}`)
      return ((ladderFixture.entries as Record<string, Record<string, unknown[][]>>)[tier]?.[division]?.[page - 1] ??
        []) as never
    },
    get lowPriority() {
      return low
    },
  }
  const riot: RiotClient = {
    ...low,
    matchIdsByPuuid: fail,
    match: fail,
    timeline: fail,
    apexLadder: fail,
    tierEntries: fail,
    lowPriority: low,
  }
  return { riot, calls }
}

const job = (name: string, data: unknown = {}) => ({ name, data }) as Job

test('toCrawledMatch: perks, shards, skill order, purchases (undo/sale applied), @15, lane opponent', () => {
  const r = toCrawledMatch('EUW1', baseMatch, baseTimeline, champion, 'EMERALD')
  expect(r?.row).toMatchObject({
    id: 'EUW1_1001',
    patch: '16.98',
    season: 16,
    queue: 'RANKED_SOLO',
    firstDragon: 'BLUE',
  })
  // Slots: BLUE top→support, then RED.
  const top = r?.participants[0]
  expect(top).toMatchObject({
    puuid: 't4-p0',
    role: 'TOP',
    championId: 'C1',
    primaryStyle: 8100,
    keystone: 8112,
    subStyle: 8300,
    perks: [8112, 8139, 8138, 8135, 8304, 8345],
    shards: [5008, 5008, 5011],
    // Evolve is not a level-up of Q.
    skillOrder: ['Q', 'W', 'Q', 'E'],
    // 1001 undone, 1036 sold; the rest in buy order.
    itemPurchases: [
      { itemId: 1055, atSec: 5 },
      { itemId: 2003, atSec: 6 },
      { itemId: 3006, atSec: 300 },
    ],
    goldAt15: 15000,
    csAt15: 8 * 15 + 15,
    xpAt15: 7500,
    laneOpponentPuuid: 't4-p5',
    laneOpponentChampionId: 'C6',
    source: 'riot',
  })
  expect(r?.participants[1]?.itemPurchases).toEqual([{ itemId: 1039, atSec: 481 }])
})

test('toCrawledMatch: a game shorter than 15 min has no @15 stats; remakes and other queues are skipped', () => {
  const short: RiotTimeline = structuredClone(baseTimeline)
  short.info.frames = short.info.frames.slice(0, 15)
  short.info.frames.push({
    ...(short.info.frames[14] as RiotTimeline['info']['frames'][number]),
    timestamp: 14 * 60000 + 50000,
  })
  expect(toCrawledMatch('EUW1', baseMatch, short, champion, 'EMERALD')?.participants[0]).toMatchObject({
    goldAt15: null,
    csAt15: null,
    xpAt15: null,
  })
  const aram: RiotMatch = structuredClone(baseMatch)
  aram.info.queueId = 450
  expect(toCrawledMatch('EUW1', aram, baseTimeline, champion, 'EMERALD')).toBeNull()
  const remake: RiotMatch = structuredClone(baseMatch)
  for (const p of remake.info.participants) p.gameEndedInEarlySurrender = true
  expect(toCrawledMatch('EUW1', remake, baseTimeline, champion, 'EMERALD')).toBeNull()
})

test('toCrawledMatch: more than 18 skill level-ups (Viego possessions, Aphelios) keeps the game with no skill order', () => {
  const tl: RiotTimeline = structuredClone(baseTimeline)
  const ups = Array.from({ length: 23 }, (_, i) => ({
    type: 'SKILL_LEVEL_UP',
    participantId: 1,
    skillSlot: (i % 4) + 1,
    levelUpType: 'NORMAL',
    timestamp: 1000 * (i + 1),
  }))
  tl.info.frames[1]?.events.push(...(ups as RiotTimeline['info']['frames'][number]['events']))
  const top = toCrawledMatch('EUW1', baseMatch, tl, champion, 'EMERALD')?.participants[0]
  expect(top).toMatchObject({ skillOrder: null, goldAt15: 15000 })
})

describe.skipIf(!url)('crawler (database)', () => {
  const db = createDb(url ?? '')
  const platform: Platform = 'EUW1'
  const players = (id: string) => db.$client`select * from match_participants where match_id = ${id} order by slot`
  const wipe = async () => {
    await db.$client`delete from matches where id like 'EUW1\\_t4%' or id like 'opgg:t4%'`
    await db.$client`delete from riot_accounts where puuid = 't4-owner-opgg'`
    await db.$client`delete from crawl_players where puuid like 't4-%'`
  }
  beforeAll(wipe)
  afterAll(async () => {
    await wipe()
    await db.$client.end()
  })

  test('ladder sync: apex + Diamond/Emerald pages until empty, one row per player, all via the low lane', async () => {
    const { riot, calls } = fakeRiot({})
    const process = crawlProcessor(
      db,
      riot,
      { add: async () => ({}) as never, getJobs: async () => [] },
      { now: () => NOW },
    )
    expect(await process(job('crawl:ladder', { platform }))).toEqual({ players: 11 })
    expect(calls).toContain('entries:DIAMOND:I:2')
    expect(calls).toContain('entries:DIAMOND:I:3') // the empty page that ends the division
    expect(calls).not.toContain('entries:DIAMOND:I:4')
    const rows =
      await db.$client`select puuid, tier, division, ladder_seen_at from crawl_players where puuid like 't4-%' order by puuid`
    expect(rows).toHaveLength(11)
    expect(rows.find((r) => r.puuid === 't4-CH-1')).toMatchObject({ tier: 'CHALLENGER', division: null })
    // Listed twice (Diamond I, then Emerald IV): the later entry wins.
    expect(rows.find((r) => r.puuid === 't4-d1a')).toMatchObject({ tier: 'EMERALD', division: 'IV' })
    expect(rows.every((r) => new Date(r.ladder_seen_at).getTime() === NOW.getTime())).toBe(true)
  })

  test('tick: a region gets 5 players, platforms take turns (tier-list platforms twice); players missing from the latest sync and busy regions are skipped', async () => {
    // Fell off the ladder: an older snapshot.
    await db.$client`insert into crawl_players (platform, puuid, tier, division, ladder_seen_at) values ('EUW1', 't4-gone', 'EMERALD', 'II', ${'2026-12-01T00:00:00Z'})`
    // A second platform on the same regional host (europe).
    await db.$client`insert into crawl_players (platform, puuid, tier, division, ladder_seen_at) values ('TR1', 't4-tr-m', 'MASTER', null, ${NOW.toISOString()}), ('TR1', 't4-tr-e', 'EMERALD', 'I', ${NOW.toISOString()})`
    const added: { name: string; data: { platform: string; puuid: string; tier: string } }[] = []
    const { riot } = fakeRiot({})
    const queue = (waiting: unknown[]) => ({
      add: (async (name: string, data: never) => void added.push({ name, data })) as never,
      getJobs: async () => waiting as never,
    })
    await crawlProcessor(db, riot, queue([]), { now: () => NOW })(job('crawl:tick'))
    const mine = added.filter((x) => x.data.puuid.startsWith('t4-'))
    expect(mine).toHaveLength(5) // PLAYERS_PER_REGION, not one per tier
    expect(mine.every((x) => x.name === 'crawl:player')).toBe(true)
    expect(mine.map((x) => x.data.puuid)).not.toContain('t4-gone')
    // The platforms alternate instead of one taking every slot.
    expect(new Set(mine.map((x) => x.data.platform))).toEqual(new Set(['EUW1', 'TR1']))
    // EUW1 has its own tier-list region, TR1 only counts in GLOBAL: 2 turns to 1.
    const euw = mine.filter((x) => x.data.platform === 'EUW1').length
    expect(euw).toBeGreaterThan(mine.length - euw)
    // Backlog in europe: nothing new for it while the last batch waits.
    added.length = 0
    const out = await crawlProcessor(db, riot, queue([{ name: 'crawl:player', data: { platform: 'EUW1' } }]), {
      now: () => NOW,
    })(job('crawl:tick'))
    expect(added.filter((x) => x.data.puuid.startsWith('t4-'))).toHaveLength(0)
    expect(out).toMatchObject({ added: expect.any(Number) })
  })

  test('tick: with every pool never crawled, all 4 platforms of a region get turns across 4 ticks', async () => {
    await db.$client`insert into crawl_players (platform, puuid, tier, division, ladder_seen_at) values ('EUN1', 't4-eun', 'MASTER', null, ${NOW.toISOString()}), ('RU', 't4-ru', 'MASTER', null, ${NOW.toISOString()})`
    const seen = new Set<string>()
    const { riot } = fakeRiot({})
    const queue = {
      add: (async (_n: string, data: { platform: string; puuid: string }) => {
        if (data.puuid.startsWith('t4-')) seen.add(data.platform)
      }) as never,
      getJobs: async () => [],
    }
    for (let k = 0; k < 4; k++)
      await crawlProcessor(db, riot, queue, { now: () => new Date(NOW.getTime() + k * TICK_EVERY_MS) })(
        job('crawl:tick'),
      )
    expect(seen).toEqual(new Set(['EUW1', 'EUN1', 'TR1', 'RU']))
  })

  test('a paused platform is not sampled and its ladder sync is skipped; resuming brings it back', async () => {
    const { riot, calls } = fakeRiot({})
    const pickedPlatforms = async () => {
      const seen = new Set<string>()
      const queue = {
        add: (async (_n: string, data: { platform: string; puuid: string }) => {
          if (data.puuid.startsWith('t4-')) seen.add(data.platform)
        }) as never,
        getJobs: async () => [],
      }
      for (let k = 0; k < 4; k++)
        await crawlProcessor(db, riot, queue, { now: () => new Date(NOW.getTime() + k * TICK_EVERY_MS) })(
          job('crawl:tick'),
        )
      return seen
    }
    await db.$client`insert into crawl_platforms (platform, paused, updated_at) values ('TR1', true, now())`
    try {
      expect(await pickedPlatforms()).toEqual(new Set(['EUW1', 'EUN1', 'RU']))
      const process = crawlProcessor(
        db,
        riot,
        { add: async () => ({}) as never, getJobs: async () => [] },
        { now: () => NOW },
      )
      expect(await process(job('crawl:ladder', { platform: 'TR1' }))).toEqual({ players: 0, paused: true })
      expect(calls).toEqual([]) // no Riot call at all
      await db.$client`update crawl_platforms set paused = false where platform = 'TR1'`
      expect(await pickedPlatforms()).toEqual(new Set(['EUW1', 'EUN1', 'TR1', 'RU']))
    } finally {
      await db.$client`delete from crawl_platforms where platform = 'TR1'`
    }
  })

  describe('ladder retry', () => {
    const MIN = 60_000
    /** A queue that remembers added jobs; `delayed` jobs can be removed. */
    function retryQueue(pending: { data: object; removed?: boolean }[] = []) {
      const added: { name: string; data: { attempt: number }; opts: { delay: number } }[] = []
      const delayed = pending.map((p) => ({
        name: 'crawl:ladder',
        data: p.data,
        remove: async () => {
          p.removed = true
        },
      }))
      return {
        added,
        queue: {
          add: (async (name: string, data: never, opts: never) => void added.push({ name, data, opts })) as never,
          getJobs: (async (types: string[]) => (types[0] === 'delayed' ? delayed : [])) as never,
        },
      }
    }
    const failing = (): RiotClient => {
      const low = { ...fakeRiot({}).riot.lowPriority, apexLadder: () => Promise.reject(new Error('Riot → 503')) }
      return { ...low, lowPriority: low } as RiotClient
    }
    const run = (queue: never, riot: RiotClient, data: object) =>
      crawlProcessor(db, riot, queue, { now: () => NOW })(job('crawl:ladder', data))

    test('a failed sync schedules a retry with doubling backoff (15, 30, 60 min … capped), then stops', async () => {
      for (const [attempt, delay] of [
        [0, 15],
        [1, 30],
        [2, 60],
        [3, 120],
        [4, 240],
        [5, 360],
      ] as const) {
        const { queue, added } = retryQueue()
        await expect(run(queue as never, failing(), { platform: 'KR', attempt })).rejects.toThrow('Riot → 503')
        expect(added).toEqual([
          {
            name: 'crawl:ladder',
            data: { platform: 'KR', attempt: attempt + 1 },
            opts: expect.objectContaining({
              delay: delay * MIN,
              deduplication: { id: 'ladder-retry-KR', ttl: delay * MIN },
            }),
          },
        ])
      }
      const spent = retryQueue()
      await expect(run(spent.queue as never, failing(), { platform: 'KR', attempt: 6 })).rejects.toThrow()
      expect(spent.added).toEqual([]) // the 6th retry failed: the next daily run is next
    })

    test('no duplicate retry while one is pending', async () => {
      const { queue, added } = retryQueue([{ data: { platform: 'KR', attempt: 1 } }])
      await expect(run(queue as never, failing(), { platform: 'KR', attempt: 0 })).rejects.toThrow()
      expect(added).toEqual([])
      // Another platform's pending retry doesn't count.
      const other = retryQueue([{ data: { platform: 'EUW1', attempt: 1 } }])
      await expect(run(other.queue as never, failing(), { platform: 'KR', attempt: 0 })).rejects.toThrow()
      expect(other.added).toHaveLength(1)
    })

    test('a paused platform is neither synced nor retried', async () => {
      await db.$client`insert into crawl_platforms (platform, paused, updated_at) values ('KR', true, now())`
      try {
        const { queue, added } = retryQueue()
        expect(await run(queue as never, failing(), { platform: 'KR', attempt: 2 })).toEqual({
          players: 0,
          paused: true,
        })
        expect(added).toEqual([])
      } finally {
        await db.$client`delete from crawl_platforms where platform = 'KR'`
      }
    })

    test("a successful sync clears the platform's pending retries (and only its own)", async () => {
      const mine = { data: { platform: 'LA1', attempt: 2 }, removed: false }
      const theirs = { data: { platform: 'EUW1', attempt: 1 }, removed: false }
      const daily = { data: { platform: 'LA1' }, removed: false } // the scheduler's delayed job: no attempt
      const { queue } = retryQueue([mine, theirs, daily])
      const { riot } = fakeRiot({})
      try {
        expect(await run(queue as never, riot, { platform: 'LA1', attempt: 2 })).toEqual({ players: 11 }) // the ladder fixture
        expect([mine.removed, theirs.removed, daily.removed]).toEqual([true, false, false])
      } finally {
        // The sync stored the fixture ladder under LA1: other tests look players up by puuid alone.
        await db.$client`delete from crawl_players where platform = 'LA1' and puuid like 't4-%'`
      }
    })
    test('a Redis blip while clearing retries after a good sync does not fail the sync', async () => {
      const { queue } = retryQueue()
      const broken = { ...queue, getJobs: (async () => Promise.reject(new Error('redis down'))) as never }
      const { riot } = fakeRiot({})
      try {
        expect(await run(broken as never, riot, { platform: 'LA1' })).toEqual({ players: 11 })
      } finally {
        await db.$client`delete from crawl_players where platform = 'LA1' and puuid like 't4-%'`
      }
    })
  })

  test('a game Riot failed for is reported to onError with its platform; the player still finishes', async () => {
    const { riot } = fakeRiot({ ids: () => ['EUW1_t4err'] }) // no game registered: match() throws
    const errors: [string, unknown][] = []
    const process = crawlProcessor(
      db,
      riot,
      { add: async () => ({}) as never, getJobs: async () => [] },
      { now: () => NOW, champion: async () => champion, onError: (p, e) => void errors.push([p, e]) },
    )
    expect(
      await process(job('crawl:player', { platform, puuid: 't4-err1', tier: 'EMERALD', matchCursor: null })),
    ).toEqual({
      stored: 0,
    })
    expect(errors.map(([p]) => p)).toEqual(['EUW1'])
  })

  test('the platform table the api shows matches Riot routing', () => {
    for (const p of platformSchema.options)
      expect(CRAWL_PLATFORM_INFO[p].host).toBe(regionalRoute[p.toLowerCase() as RiotPlatform])
  })

  test('player ingest: stores new games, skips stored ids, reconciles opgg rows, moves the cursor', async () => {
    const owner = 't4-d1b' // a Diamond I player from the ladder fixture
    const a = game('EUW1_t4a', '2026-12-10T12:00:00Z')
    const b = game('EUW1_t4b', '2026-12-10T13:00:00Z')
    const c = game('EUW1_t4c', '2026-12-10T14:00:00Z', 'Gamma')
    // B is stored already (same row the crawler would write); C exists as op.gg's copy under an opaque id.
    const stored = toCrawledMatch(platform, b.m, b.tl, champion, 'DIAMOND')
    if (!stored) throw new Error('fixture')
    await db.transaction(async (tx) => {
      await tx.insert(matches).values({ ...stored.row, tierBracket: 'DIAMOND', crawled: true })
      await tx.insert(matchParticipants).values(stored.participants.map((p) => ({ ...p, matchId: stored.row.id })))
      await tx.insert(riotAccounts).values({
        puuid: 't4-owner-opgg',
        platform,
        gameName: 'Gamma0',
        tagLine: 'T4',
        riotIdKey: 'gamma0#t4',
        level: 30,
        profileIconId: 1,
        championPool: [],
        sources: ['opgg'],
        refreshedAt: NOW,
      })
      await tx.insert(matches).values({
        id: 'opgg:t4hash',
        platform,
        queue: 'RANKED_SOLO',
        patch: '16.98',
        season: 16,
        startedAt: new Date('2026-12-10T14:00:01Z'),
        durationSec: 1800,
        remake: false,
        winningTeam: 'BLUE',
        firstDragon: null,
      })
      await tx.insert(matchParticipants).values(
        c.m.info.participants.map((p, i) => ({
          matchId: 'opgg:t4hash',
          slot: i,
          // op.gg's own puuid, which only the profile owner's row keeps.
          puuid: i === 0 ? 't4-owner-opgg' : null,
          gameName: p.riotIdGameName,
          tagLine: p.riotIdTagline,
          championId: champion(p.championId).id,
          championName: champion(p.championId).name,
          team: p.teamId === 100 ? ('BLUE' as const) : ('RED' as const),
          role: null,
          win: p.win,
          kills: 0,
          deaths: 0,
          assists: 0,
          cs: 0,
          damage: 0,
          gold: 0,
          visionScore: 0,
          items: [0, 0, 0, 0, 0, 0, 0],
          placement: i + 1,
        })),
      )
    })
    const { riot, calls } = fakeRiot({
      ids: () => ['EUW1_t4c', 'EUW1_t4b', 'EUW1_t4a'],
      games: { EUW1_t4a: a, EUW1_t4c: c },
    })
    const process = crawlProcessor(
      db,
      riot,
      { add: async () => ({}) as never, getJobs: async () => [] },
      { now: () => NOW, champion: async () => champion },
    )
    const data = { platform, puuid: owner, tier: 'DIAMOND', matchCursor: null }
    expect(await process(job('crawl:player', data))).toEqual({ stored: 2 })

    // Stored B was not fetched again; every call was on the low lane (the fake fails the others).
    expect(calls.filter((x) => x.startsWith('match:'))).toEqual(['match:EUW1_t4c', 'match:EUW1_t4a'])
    expect(calls[0]).toContain(`"count":10,"queue":420`)
    expect(calls[0]).not.toContain('startTime')

    const [rowA] = await db.$client`select * from matches where id = 'EUW1_t4a'`
    expect(rowA).toMatchObject({ crawled: true, tier_bracket: 'DIAMOND', patch: '16.98', platform: 'EUW1' })
    const ps = await players('EUW1_t4a')
    expect(ps).toHaveLength(10)
    expect(ps[0]).toMatchObject({
      perks: [8112, 8139, 8138, 8135, 8304, 8345],
      skill_order: ['Q', 'W', 'Q', 'E'],
      source: 'riot',
      lane_opponent_champion_id: 'C6',
    })

    // C replaced the opgg copy: one row, Riot id, and the profile owner's puuid carried over to the same player.
    expect(await db.$client`select id from matches where id = 'opgg:t4hash'`).toHaveLength(0)
    const cs = await players('EUW1_t4c')
    expect(cs).toHaveLength(10)
    expect(cs[0]).toMatchObject({ puuid: 't4-owner-opgg', source: 'riot', game_name: 'Gamma0' })
    expect(cs[1]?.puuid).toBe('EUW1_t4c-p1')

    // lastCrawledAt + cursor = newest game start; the next visit asks only for newer games.
    const [crawl] = await db.$client`select last_crawled_at, match_cursor from crawl_players where puuid = ${owner}`
    expect(new Date(crawl?.last_crawled_at).getTime()).toBe(NOW.getTime())
    expect(new Date(crawl?.match_cursor).toISOString()).toBe('2026-12-10T14:00:00.000Z')
    const again = fakeRiot({ ids: () => [] })
    const next = crawlProcessor(
      db,
      again.riot,
      { add: async () => ({}) as never, getJobs: async () => [] },
      { now: () => NOW, champion: async () => champion },
    )
    await next(job('crawl:player', { ...data, matchCursor: new Date(crawl?.match_cursor).toISOString() }))
    expect(again.calls[0]).toContain(`"startTime":${Date.parse('2026-12-10T14:00:00Z') / 1000}`)
  })

  test('a player is rotated even when Riot fails, so one bad puuid is not re-sampled forever', async () => {
    const riot = fakeRiot({}).riot
    const boom = { ...riot.lowPriority, matchIdsByPuuid: async () => Promise.reject(new Error('Riot 500')) }
    const process = crawlProcessor(
      db,
      { ...boom, lowPriority: boom } as RiotClient,
      { add: async () => ({}) as never, getJobs: async () => [] },
      { now: () => NOW, champion: async () => champion },
    )
    await expect(
      process(job('crawl:player', { platform, puuid: 't4-e4a', tier: 'EMERALD', matchCursor: null })),
    ).rejects.toThrow('Riot 500')
    const [r] =
      await db.$client`select last_crawled_at from crawl_players where puuid = 't4-e4a' and platform = ${platform}`
    expect(new Date(r?.last_crawled_at).getTime()).toBe(NOW.getTime())
    expect(await db.$client`select id from matches where id like 'EUW1\\_t4%'`).toHaveLength(3)
  })

  test('games skipped on purpose (not ranked solo) still move the cursor, so they are not refetched', async () => {
    const aram = game('EUW1_t4d', '2026-12-11T09:00:00Z')
    aram.m.info.queueId = 450
    const { riot } = fakeRiot({ ids: () => ['EUW1_t4d'], games: { EUW1_t4d: aram } })
    const process = crawlProcessor(
      db,
      riot,
      { add: async () => ({}) as never, getJobs: async () => [] },
      { now: () => NOW, champion: async () => champion },
    )
    expect(
      await process(job('crawl:player', { platform, puuid: 't4-d1c', tier: 'DIAMOND', matchCursor: null })),
    ).toEqual({
      stored: 0,
    })
    const [r] =
      await db.$client`select match_cursor from crawl_players where puuid = 't4-d1c' and platform = ${platform}`
    expect(new Date(r?.match_cursor).toISOString()).toBe('2026-12-11T09:00:00.000Z')
  })
})
