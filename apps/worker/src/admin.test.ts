import { LIMITS, LOW_SHARE } from '@towerdive/riot'
import { type BuildCandidate, type BuildSource, CRAWLER_CAP_CALLS, RIOT_WINDOW_CALLS } from '@towerdive/shared'
import type { Job } from 'bullmq'
import { expect, test } from 'vitest'
import {
  countOk,
  crawlErrorText,
  flushRiotCalls,
  pushHealthSnapshot,
  recordCrawlError,
  recordLadderError,
  recordSourceRun,
  type SourceControl,
  scrapersEnabled,
  sourceControl,
} from './admin.ts'
import { refreshChampionBuilds } from './builds/refresh.ts'
import { profilesProcessor } from './profiles/jobs.ts'
import { refreshProfile } from './profiles/refresh.ts'
import { refreshTiers } from './tiers/jobs.ts'

/** Records every chained Redis command; `exec` resolves. */
function fakeMulti() {
  const cmds: unknown[][] = []
  const chain: Record<string, unknown> = {}
  for (const c of ['hincrby', 'hset', 'expire', 'lpush', 'ltrim']) {
    chain[c] = (...a: unknown[]) => {
      cmds.push([c, ...a])
      return chain
    }
  }
  chain.exec = async () => []
  return { redis: { multi: () => chain } as never, cmds }
}

test('recordSourceRun: day hash with counts and times, 8-day TTL; the Riot API has no card', async () => {
  const { redis, cmds } = fakeMulti()
  const at = new Date('2026-12-12T10:00:00Z')
  await recordSourceRun(redis, 'ugg', true, at)
  await recordSourceRun(redis, 'opgg', false, at)
  await recordSourceRun(redis, 'riot', true, at)
  expect(cmds).toEqual([
    ['hincrby', 'td:source:ugg:2026-12-12', 'ok', 1],
    ['hset', 'td:source:ugg:2026-12-12', 'lastRunAt', at.toISOString()],
    ['hset', 'td:source:ugg:2026-12-12', 'lastOkAt', at.toISOString()],
    ['expire', 'td:source:ugg:2026-12-12', 8 * 86_400],
    ['hincrby', 'td:source:opgg:2026-12-12', 'failed', 1],
    ['hset', 'td:source:opgg:2026-12-12', 'lastRunAt', at.toISOString()],
    ['expire', 'td:source:opgg:2026-12-12', 8 * 86_400],
  ])
})

test('countOk: failing and throwing probes are down, null (switched off) is not counted', async () => {
  const n = await countOk([
    async () => true,
    async () => false,
    async () => {
      throw new Error('down')
    },
    null,
    async () => true,
  ])
  expect(n).toBe(2)
})

test('pushHealthSnapshot: newest first, capped at 30 days of 5-minute snapshots', async () => {
  const { redis, cmds } = fakeMulti()
  await pushHealthSnapshot(redis, 5, 1234)
  expect(cmds).toEqual([
    ['lpush', 'td:health:snapshots', '1234:5'],
    ['ltrim', 'td:health:snapshots', 0, 8639],
  ])
})

const src = (id: string, fails = false) =>
  ({
    id,
    fetchChampion: async () => {
      if (fails) throw new Error('403')
      return []
    },
  }) as unknown as BuildSource

test('refreshChampionBuilds reports each source ok/failed', async () => {
  const seen: string[] = []
  await expect(
    refreshChampionBuilds(
      266,
      async () => {},
      [src('ugg'), src('opgg', true)],
      (id, ok) => void seen.push(`${id}:${ok}`),
    ),
  ).rejects.toThrow() // nothing returned options
  expect(seen).toEqual(['ugg:true', 'opgg:false'])
})

test('refreshChampionBuilds with every scraper off: crawler rows still save, nothing crawled is a quiet no-op', async () => {
  const saved: unknown[] = []
  const riot = async (): Promise<BuildCandidate[]> => [
    {
      source: 'riot',
      championKey: 266,
      role: 'TOP',
      patch: '16.24',
      games: 10,
      wins: 5,
      runes: [],
      spells: [{ games: 10, wins: 5, value: [4, 14] }],
      starterItems: [],
      coreItems: [],
      boots: [],
      situationalItems: [],
      skillOrder: [],
      itemSlots: [],
      items: [],
      runeStats: [],
      history: { all: [], emerald_plus: [] },
      variants: [],
    },
  ]
  await refreshChampionBuilds(266, async (b) => void saved.push(b), [], undefined, riot)
  expect(saved).toHaveLength(1)
  expect(
    await refreshChampionBuilds(
      266,
      async () => {},
      [],
      undefined,
      async () => [],
    ),
  ).toEqual({
    roles: 0,
    failed: [],
  })
})

/** One stub for every processor: switches some adapters off and records what each fetch reported. */
function stubControl(off: string[] = []) {
  const recorded: string[] = []
  const control: SourceControl = {
    enabled: async (sources) => sources.filter((s) => !off.includes(s.id)),
    record: async (id, ok) => void recorded.push(`${id}:${ok}`),
  }
  return { control, recorded }
}

test('profiles processor: all sources off → refused, before any network or db call', async () => {
  const everything = ['ugg', 'opgg', 'blitz', 'lolalytics', 'deeplol', 'xdx']
  const { control } = stubControl(everything)
  const data = { platform: 'EUW1', riotId: { gameName: 'Alice', tagLine: 'EUW' }, renew: false }
  await expect(profilesProcessor({} as never, null, control)({ name: 'p', data } as Job)).rejects.toThrow(
    'every profile source is switched off',
  )
})

test('tiers + profiles refreshes report each adapter through the same record callback', async () => {
  const { control, recorded } = stubControl()
  const report = (id: string, ok: boolean) => void control.record(id, ok)
  const live = { patches: ['16.24', '16.23'], championKeys: [1], championId: () => 'Annie' }
  const store = {
    patches: async () => ['16.23'],
    ranks: async () => new Map(),
    replace: async () => {},
    trim: async () => {},
  }
  await refreshTiers(
    store,
    [
      { id: 'opgg', fetchPatch: async () => null },
      { id: 'ugg', fetchPatch: async () => Promise.reject(new Error('403')) },
    ],
    live,
    report,
  )
  expect(recorded).toEqual(['opgg:true', 'ugg:false'])

  recorded.length = 0
  const job = {
    platform: 'KR' as const,
    riotId: { gameName: 'Hide on bush', tagLine: 'KR1' },
    renew: false,
    history: 'recent' as const,
  }
  await expect(
    refreshProfile(job, {
      sources: [
        { id: 'opgg', fetchProfile: async () => null },
        { id: 'xdx', fetchProfile: async () => Promise.reject(new Error('503')) },
      ],
      riot: null,
      champions: async () => ({}) as never,
      stored: async () => [],
      save: async () => {},
      onResult: report,
    }),
  ).rejects.toThrow()
  expect(recorded).toEqual(['opgg:true', 'xdx:false'])
})

test('crawlErrorText masks match ids and puuids so one failure groups, and caps the length', () => {
  const puuid = 'a'.repeat(78)
  expect(crawlErrorText(new Error(`Riot /lol/match/v5/matches/EUW1_7412093318 → 503`))).toBe(
    'Riot /lol/match/v5/matches/… → 503',
  )
  expect(crawlErrorText(new Error(`Riot /lol/match/v5/matches/by-puuid/${puuid}/ids → 429`))).toBe(
    'Riot /lol/match/v5/matches/by-puuid/…/ids → 429',
  )
  expect(crawlErrorText('boom '.repeat(100))).toHaveLength(200)
})

test('recordCrawlError: newest first per platform, capped, 25 h TTL; a Redis failure is swallowed', async () => {
  const { redis, cmds } = fakeMulti()
  await recordCrawlError(redis, 'EUW1', new Error('Riot 503'), 1000)
  expect(cmds).toEqual([
    ['lpush', 'td:crawl:errors:EUW1', JSON.stringify({ at: 1000, message: 'Riot 503' })],
    ['ltrim', 'td:crawl:errors:EUW1', 0, 499],
    ['expire', 'td:crawl:errors:EUW1', 25 * 3600],
  ])
  const broken = {
    multi: () => ({
      lpush: () => ({ ltrim: () => ({ expire: () => ({ exec: () => Promise.reject(new Error('down')) }) }) }),
    }),
  }
  await expect(recordCrawlError(broken as never, 'KR', 'x')).resolves.toBeUndefined()
})

test('flushRiotCalls: one 5-minute bucket per host, entries older than 24 h trimmed in the same go, platform hosts skipped', async () => {
  const cmds: unknown[][] = []
  const chain: Record<string, unknown> = {}
  for (const c of ['zadd', 'zremrangebyscore'])
    chain[c] = (...a: unknown[]) => {
      cmds.push([c, ...a])
      return chain
    }
  chain.exec = async () => []
  const now = 10 * 24 * 3_600_000 + 7 * 60_000 // 7 min into a day: the bucket starts at minute 5
  await flushRiotCalls(
    { multi: () => chain } as never,
    { europe: { crawler: 40, onDemand: 12 }, asia: { crawler: 1, onDemand: 0 }, kr: { crawler: 3, onDemand: 0 } },
    now,
  )
  const bucket = 10 * 24 * 3_600_000 + 5 * 60_000
  expect(cmds).toEqual([
    ['zadd', 'td:riot:calls:europe', bucket, `${bucket}:40:12:${now}`],
    ['zremrangebyscore', 'td:riot:calls:europe', 0, now - 24 * 3_600_000],
    ['zadd', 'td:riot:calls:asia', bucket, `${bucket}:1:0:${now}`],
    ['zremrangebyscore', 'td:riot:calls:asia', 0, now - 24 * 3_600_000],
  ])
})

test('shared call-budget constants match the riot limiter', () => {
  const window = LIMITS.find((l) => l.windowMs === 120_000)
  expect(RIOT_WINDOW_CALLS).toBe(window?.max)
  expect(CRAWLER_CAP_CALLS).toBe(Math.floor((window?.max ?? 0) * LOW_SHARE))
})

test('recordLadderError: newest failure per platform, 25 h TTL, never rejects', async () => {
  const sets: unknown[][] = []
  await recordLadderError({ set: async (...a: unknown[]) => sets.push(a) } as never, 'KR', new Error('boom'), 5)
  expect(sets).toEqual([['td:crawl:ladder-error:KR', JSON.stringify({ at: 5, message: 'boom' }), 'EX', 90_000]])
  const broken = { set: async () => Promise.reject(new Error('down')) }
  await expect(recordLadderError(broken as never, 'KR', 'x')).resolves.toBeUndefined()
})

test('SCRAPERS_ENABLED=false: every scraper skipped, no db read; unset or anything else = on', async () => {
  const sources = [{ id: 'ugg' }, { id: 'opgg' }]
  expect(await sourceControl({} as never, {} as never, false).enabled(sources)).toEqual([])
  expect(scrapersEnabled({})).toBe(true)
  expect(scrapersEnabled({ SCRAPERS_ENABLED: 'true' })).toBe(true)
  expect(scrapersEnabled({ SCRAPERS_ENABLED: 'false' })).toBe(false)
})
