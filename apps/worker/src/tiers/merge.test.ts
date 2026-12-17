import type { MatchupCandidate, TierCandidate } from '@towerdive/shared'
import { describe, expect, test } from 'vitest'
import { refreshTiers, type TierStore } from './jobs.ts'
import { mergeTiers, prevRankKey, shrunkWinRate, tierAt, tierScore } from './merge.ts'

const scope = { bracket: 'EMERALD_PLUS', region: 'GLOBAL', patch: '16.24' } as const
const tier = (o: Partial<TierCandidate> & Pick<TierCandidate, 'championKey' | 'games' | 'wins'>): TierCandidate => ({
  source: 'ugg',
  role: 'TOP',
  pickRate: null,
  banRate: null,
  ...scope,
  ...o,
})
const mu = (
  o: Partial<MatchupCandidate> & Pick<MatchupCandidate, 'opponentKey' | 'games' | 'wins'>,
): MatchupCandidate => ({
  source: 'ugg',
  championKey: 1,
  role: 'TOP',
  goldAt15: null,
  xpAt15: null,
  csAt15: null,
  ...scope,
  ...o,
})
const ids = (k: number) => `C${k}`

describe('tier formula', () => {
  test('win rate shrinks toward 50% on thin samples', () => {
    expect(shrunkWinRate(10, 10)).toBeCloseTo(510 / 1010)
    expect(shrunkWinRate(6000, 10000)).toBeCloseTo(6500 / 11000)
  })

  test('score: win-rate points + pick share + ban rate', () => {
    expect(tierScore({ wins: 5100, games: 10000, pickShare: 0.1, banRate: 0.2 })).toBeCloseTo(
      100 * (5600 / 11000 - 0.5) + 1.5 + 1,
    )
    expect(tierScore({ wins: 50, games: 100, pickShare: 0, banRate: null })).toBe(0)
  })

  test('percentile cut-offs', () => {
    expect([0, 3, 14, 15, 34, 35, 64, 65, 84, 85, 99].map((i) => tierAt(i, 100))).toEqual([
      'S+',
      'S',
      'S',
      'A',
      'A',
      'B',
      'B',
      'C',
      'C',
      'D',
      'D',
    ])
    expect(tierAt(0, 1)).toBe('S+')
  })
})

describe('mergeTiers', () => {
  test('sums games across sources; pick/ban from op.gg; drops off-role picks', () => {
    const { tiers } = mergeTiers(
      '16.24',
      {
        tiers: [
          tier({ championKey: 1, games: 1000, wins: 520 }),
          tier({ championKey: 1, games: 30, wins: 10, role: 'BOTTOM' }), // 2.9% of its games: off-role
          tier({ source: 'opgg', championKey: 1, games: 500, wins: 260, pickRate: 0.08, banRate: 0.1 }),
          tier({ championKey: 2, games: 900, wins: 400 }),
          tier({ championKey: 3, games: 100, wins: 50, patch: '16.23' }), // another patch: ignored
        ],
        matchups: [],
      },
      ids,
    )
    expect(tiers.map((t) => [t.championId, t.role])).toEqual([
      ['C1', 'TOP'],
      ['C2', 'TOP'],
    ])
    expect(tiers[0]).toMatchObject({ games: 1500, wins: 780, pickRate: 0.08, banRate: 0.1, rank: 1, rankDelta: null })
    expect(tiers[0]?.sources).toEqual([
      { source: 'ugg', games: 1000 },
      { source: 'opgg', games: 500 },
    ])
    expect(tiers[1]).toMatchObject({ pickRate: null, rank: 2 })
  })

  test('counters: worst 3 with enough games; matchups merged across sources, lane leads from u.gg', () => {
    const { tiers, matchups } = mergeTiers(
      '16.24',
      {
        tiers: [tier({ championKey: 1, games: 10000, wins: 5000 })],
        matchups: [
          mu({ opponentKey: 10, games: 400, wins: 160, goldAt15: -120, xpAt15: -50, csAt15: -3 }),
          mu({ source: 'opgg', opponentKey: 10, games: 100, wins: 40 }),
          mu({ opponentKey: 11, games: 300, wins: 135 }),
          mu({ opponentKey: 12, games: 300, wins: 150 }),
          mu({ opponentKey: 13, games: 300, wins: 180 }),
          mu({ opponentKey: 14, games: 50, wins: 5 }), // under 1% of 10000: not a counter
          mu({ opponentKey: 15, games: 4, wins: 0 }), // under 5: not stored
          mu({ opponentKey: 16, games: 50, wins: 25, role: 'JUNGLE' }), // no JUNGLE tier row: off-role
        ],
      },
      ids,
    )
    expect(tiers[0]?.counters.map((c) => c.championId)).toEqual(['C10', 'C11', 'C12'])
    expect(matchups.find((m) => m.opponentKey === 10)).toMatchObject({ games: 500, wins: 200, goldAt15: -120 })
    expect(matchups.map((m) => m.opponentKey).sort()).toEqual([10, 11, 12, 13, 14])
  })

  test('rank change against the previous patch places', () => {
    const prev = new Map([[prevRankKey({ ...scope, role: 'TOP', championKey: 2 }), 5]])
    const { tiers } = mergeTiers(
      '16.24',
      {
        tiers: [tier({ championKey: 1, games: 1000, wins: 560 }), tier({ championKey: 2, games: 1000, wins: 500 })],
        matchups: [],
      },
      ids,
      prev,
    )
    expect(tiers.find((t) => t.championKey === 2)).toMatchObject({ rank: 2, rankDelta: 3 })
  })
})

describe('refreshTiers', () => {
  const store = (stored: string[]) => {
    const replaced: string[] = []
    const trims: string[][] = []
    const s: TierStore = {
      patches: async () => stored,
      ranks: async () => new Map(),
      replace: async (p) => void replaced.push(p),
      trim: async (k) => void trims.push(k),
    }
    return { s, replaced, trims }
  }
  const src = (id: 'ugg' | 'opgg', has: string[]) => ({
    id,
    fetchPatch: async (patch: string) =>
      has.includes(patch)
        ? { tiers: [tier({ source: id, championKey: 1, games: 10, wins: 5, patch })], matchups: [] }
        : null,
  })
  const live = { patches: ['16.24', '16.23'], championKeys: [1], championId: ids }

  test('previous patch fetched once then frozen; current always; old patches trimmed', async () => {
    const first = store([])
    const r = await refreshTiers(first.s, [src('ugg', ['16.23']), src('opgg', ['16.24', '16.23'])], live)
    expect(first.replaced).toEqual(['16.23', '16.24'])
    expect(r['16.24']).toMatchObject({ sources: ['opgg'] }) // u.gg lags on patch day
    expect(first.trims).toEqual([['16.24', '16.23']])

    const next = store(['16.24', '16.23'])
    expect((await refreshTiers(next.s, [src('opgg', ['16.24', '16.23'])], live))['16.23']).toBe('frozen')
    expect(next.replaced).toEqual(['16.24'])
  })

  test('a source throwing is logged, the other still saves', async () => {
    const { s, replaced } = store(['16.23'])
    const broken = { id: 'ugg' as const, fetchPatch: async () => Promise.reject(new Error('403')) }
    await refreshTiers(s, [broken, src('opgg', ['16.24'])], live)
    expect(replaced).toEqual(['16.24'])
  })

  test('crawler rows are one more input, and enough alone with every scraper off', async () => {
    const { s, replaced } = store(['16.23'])
    const crawled = async (patch: string) => ({
      tiers: [tier({ source: 'riot', championKey: 1, games: 300, wins: 150, patch })],
      matchups: [],
    })
    const r = await refreshTiers({ ...s, crawled }, [], live)
    expect(replaced).toEqual(['16.24'])
    expect(r['16.24']).toMatchObject({ sources: ['riot'] })
  })
})

describe('crawler threshold (riot)', () => {
  const riotRow = (games: number) => tier({ source: 'riot', championKey: 1, games, wins: Math.round(games * 0.6) })
  const sites = [
    tier({ source: 'ugg', championKey: 1, games: 1000, wins: 500 }),
    tier({ source: 'opgg', championKey: 1, games: 500, wins: 250, pickRate: 0.08, banRate: 0.1 }),
  ]

  test('tier row: 199 games pools with the sites, 200 is riot alone (pick / ban stay op.gg)', () => {
    const pooled = mergeTiers('16.24', { tiers: [...sites, riotRow(199)], matchups: [] }, ids).tiers[0]
    expect(pooled).toMatchObject({ games: 1699, wins: 500 + 250 + 119 })
    expect(pooled?.sources.map((s) => s.source)).toEqual(['ugg', 'opgg', 'riot'])
    const primary = mergeTiers('16.24', { tiers: [...sites, riotRow(200)], matchups: [] }, ids).tiers[0]
    expect(primary).toMatchObject({ games: 200, wins: 120, pickRate: 0.08, banRate: 0.1 })
    expect(primary?.sources).toEqual([{ source: 'riot', games: 200 }])
  })

  test('matchups: the threshold is per pairing; lane diffs from riot only when it is primary there, else the biggest source', () => {
    const lane = { goldAt15: 120, xpAt15: 80, csAt15: 3 }
    const m = (opponentKey: number, source: MatchupCandidate['source'], games: number, over = {}) =>
      mu({ source, opponentKey, games, wins: Math.round(games / 2), ...over })
    const { matchups } = mergeTiers(
      '16.24',
      {
        tiers: [tier({ championKey: 1, games: 5000, wins: 2500 })],
        matchups: [
          m(2, 'ugg', 1000, { goldAt15: -50, xpAt15: -10, csAt15: -1 }),
          m(2, 'riot', 200, lane), // 200: riot primary
          m(3, 'ugg', 1000, { goldAt15: -50, xpAt15: -10, csAt15: -1 }),
          m(3, 'riot', 199, lane), // 199: pooled
          m(4, 'ugg', 100, { goldAt15: -50, xpAt15: -10, csAt15: -1 }),
        ],
      },
      ids,
    )
    const by = (o: number) => matchups.find((x) => x.opponentKey === o)
    expect(by(2)).toMatchObject({ games: 200, wins: 100, ...lane })
    expect(by(3)).toMatchObject({ games: 1199, wins: 500 + 100, goldAt15: -50 }) // riot not primary: u.gg has more games
    expect(by(4)).toMatchObject({ games: 100, goldAt15: -50 }) // no crawler: u.gg's
  })

  test('riot-primary champion keeps the pick share of its pooled games; win rate shrinks on the games used', () => {
    const { tiers } = mergeTiers(
      '16.24',
      {
        tiers: [
          tier({ source: 'ugg', championKey: 1, games: 80000, wins: 40000 }),
          tier({ source: 'riot', championKey: 1, games: 300, wins: 180 }),
          tier({ source: 'ugg', championKey: 2, games: 80000, wins: 40000 }),
        ],
        matchups: [],
      },
      ids,
    )
    const roleMatches = (80300 + 80000) / 2
    expect(tiers.find((t) => t.championKey === 1)).toMatchObject({ games: 300, wins: 180 })
    expect(tiers.find((t) => t.championKey === 1)?.score).toBeCloseTo(
      tierScore({ wins: 180, games: 300, pickShare: 80300 / roleMatches, banRate: null }),
    )
  })

  test('counters: the floor is judged on every source’s games, the shown numbers are the ones used', () => {
    const m = (opponentKey: number, source: MatchupCandidate['source'], games: number, wins: number) =>
      mu({ source, opponentKey, games, wins })
    const { tiers } = mergeTiers(
      '16.24',
      {
        tiers: [
          tier({ source: 'ugg', championKey: 1, games: 80000, wins: 40000 }),
          tier({ source: 'riot', championKey: 1, games: 300, wins: 180 }),
        ],
        matchups: [
          m(2, 'ugg', 900, 450),
          m(2, 'riot', 250, 100), // pooled 1150 >= 1% of 80300 → counter, shown as riot's 250
          m(3, 'ugg', 500, 250),
          m(3, 'riot', 210, 90), // pooled 710 < 803 → not a counter
        ],
      },
      ids,
    )
    expect(tiers[0]?.counters).toEqual([{ championKey: 2, championId: 'C2', games: 250, wins: 100 }])
  })
})

describe('refreshTiers crawler gate', () => {
  const store = () => {
    const rows: { tiers: unknown[]; matchups: unknown[] }[] = []
    const s: TierStore = {
      patches: async () => ['16.23'],
      ranks: async () => new Map(),
      replace: async (_p, r) => void rows.push(r),
      trim: async () => {},
      crawled: async (patch) => ({
        tiers: [tier({ source: 'riot', championKey: 1, games: 199, wins: 100, patch })],
        matchups: [],
      }),
    }
    return { s, rows }
  }
  const live = { patches: ['16.24', '16.23'], championKeys: [1], championId: ids }
  const down = [{ id: 'ugg' as const, fetchPatch: async () => Promise.reject(new Error('403')) }]

  test('scrapers on but all down: a sample under the threshold does not replace stored rows', async () => {
    const { s, rows } = store()
    expect((await refreshTiers(s, down, live))['16.24']).toBe('no data')
    expect(rows).toEqual([])
  })

  test('with every scraper off the crawler saves alone, whatever its size', async () => {
    const { s, rows } = store()
    await refreshTiers(s, [], live)
    expect(rows).toHaveLength(1)
  })
})
