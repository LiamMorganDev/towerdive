import { type MatchSummary, mockMatchDetail, mockProfile, type Queue } from '@towerdive/shared'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test } from 'vitest'
import { bests, MatchDetailView, Scoreboard, sortTeamParticipants } from './match-detail.tsx'
import {
  championFilterOptions,
  filterMatchesByChampion,
  filterMatchesByQueue,
  MatchHistory,
  queueFilterOptions,
  recentWinRate,
  recordSummary,
  rowMetaText,
} from './match-history.tsx'
import { WinLevers } from './win-levers.tsx'

const profile = mockProfile('ready')
const baseMatch = profile.matches[0] as MatchSummary

const match = (id: string, o: Partial<MatchSummary> = {}): MatchSummary => ({
  ...baseMatch,
  id,
  queue: 'RANKED_SOLO',
  role: 'MIDDLE',
  result: 'WIN',
  ...o,
})

describe('queueFilterOptions', () => {
  test('returns empty for 0 or 1 distinct queue group', () => {
    expect(queueFilterOptions([])).toEqual([])
    expect(queueFilterOptions([match('1'), match('2')])).toEqual([])
    // Multiple Normal sub-queues collapse to a single NORMAL group → still hidden.
    expect(
      queueFilterOptions([
        match('1', { queue: 'NORMAL_DRAFT' }),
        match('2', { queue: 'SWIFTPLAY' }),
        match('3', { queue: 'QUICKPLAY' }),
        match('4', { queue: 'NORMAL_BLIND' }),
      ]),
    ).toEqual([])
  })

  test('returns ALL plus present groups in canonical order with labels only', () => {
    const matches = [
      match('1', { queue: 'ARAM_MAYHEM', role: null }),
      match('2', { queue: 'URF', role: null }),
      match('3', { queue: 'SWIFTPLAY' }),
      match('4', { queue: 'ARAM', role: null }),
      match('5', { queue: 'RANKED_FLEX' }),
      match('6', { queue: 'RANKED_SOLO' }),
      match('7', { queue: 'NORMAL_DRAFT' }),
    ]
    expect(queueFilterOptions(matches)).toEqual([
      { value: 'ALL', label: 'All' },
      { value: 'RANKED_SOLO', label: 'Solo/Duo' },
      { value: 'RANKED_FLEX', label: 'Flex' },
      { value: 'NORMAL', label: 'Normal' },
      { value: 'ARAM', label: 'ARAM' },
      { value: 'URF', label: 'URF' },
      { value: 'ARAM_MAYHEM', label: 'ARAM Mayhem' },
    ])
  })
})

describe('filterMatchesByQueue', () => {
  const mixed = [
    match('solo', { queue: 'RANKED_SOLO' }),
    match('flex', { queue: 'RANKED_FLEX' }),
    match('draft', { queue: 'NORMAL_DRAFT' }),
    match('blind', { queue: 'NORMAL_BLIND' }),
    match('quick', { queue: 'QUICKPLAY' }),
    match('swift', { queue: 'SWIFTPLAY' }),
    match('aram', { queue: 'ARAM', role: null }),
    match('urf', { queue: 'URF', role: null }),
  ]

  test('ALL returns every match', () => {
    expect(filterMatchesByQueue(mixed, 'ALL').map((m) => m.id)).toEqual(mixed.map((m) => m.id))
  })

  test('NORMAL groups all 4 Normal queues together', () => {
    expect(filterMatchesByQueue(mixed, 'NORMAL').map((m) => m.id)).toEqual(['draft', 'blind', 'quick', 'swift'])
  })

  test('non-Normal filters match only their own queue', () => {
    expect(filterMatchesByQueue(mixed, 'ARAM').map((m) => m.id)).toEqual(['aram'])
    expect(filterMatchesByQueue(mixed, 'URF').map((m) => m.id)).toEqual(['urf'])
    expect(filterMatchesByQueue(mixed, 'RANKED_SOLO').map((m) => m.id)).toEqual(['solo'])
  })
})

describe('champion filter', () => {
  const list = [
    match('1', { championId: 'Ahri', championName: 'Ahri' }),
    match('2', { championId: 'Syndra', championName: 'Syndra' }),
    match('3', { championId: 'Ahri', championName: 'Ahri' }),
    match('4', { championId: 'Annie', championName: 'Annie' }),
  ]

  test('options sort by games then name', () => {
    expect(championFilterOptions(list)).toEqual([
      { championId: 'Ahri', championName: 'Ahri', games: 2 },
      { championId: 'Annie', championName: 'Annie', games: 1 },
      { championId: 'Syndra', championName: 'Syndra', games: 1 },
    ])
  })

  test('filters by champion; null keeps all', () => {
    expect(filterMatchesByChampion(list, 'Ahri').map((m) => m.id)).toEqual(['1', '3'])
    expect(filterMatchesByChampion(list, null)).toBe(list)
  })

  test('trigger shows only with 2+ champions', () => {
    const one = renderToStaticMarkup(
      createElement(MatchHistory, { matches: [list[0] as MatchSummary], asOf: profile.asOf }),
    )
    expect(one).not.toContain('Filter by champion')
    const many = renderToStaticMarkup(createElement(MatchHistory, { matches: list, asOf: profile.asOf }))
    expect(many).toContain('aria-label="Filter by champion: All champions"')
  })
})

describe('recordSummary', () => {
  test('counts wins and losses while excluding remakes from W/L but keeping them in total', () => {
    const list = [
      match('1', { result: 'WIN' }),
      match('2', { result: 'WIN' }),
      match('3', { result: 'LOSS' }),
      match('4', { result: 'REMAKE' }),
    ]
    expect(recordSummary(list)).toEqual({ total: 4, wins: 2, losses: 1 })
  })

  test('sums every stored game under the queue + champion filter when the server sends a record', () => {
    const record = [
      { queue: 'RANKED_SOLO', championId: 'Ahri', games: 150, wins: 80, losses: 68 },
      { queue: 'NORMAL_DRAFT', championId: 'Ahri', games: 10, wins: 5, losses: 5 },
      { queue: 'QUICKPLAY', championId: 'Zed', games: 4, wins: 1, losses: 3 },
    ] as const
    const list = [match('1', { result: 'WIN' })]
    expect(recordSummary(list, record)).toEqual({ total: 164, wins: 86, losses: 76 })
    expect(recordSummary(list, record, 'NORMAL')).toEqual({ total: 14, wins: 6, losses: 8 })
    expect(recordSummary(list, record, 'ALL', 'Ahri')).toEqual({ total: 160, wins: 85, losses: 73 })
  })
})

describe('recentWinRate', () => {
  test('reads the newest 20 decided games, skipping remakes; null with none decided', () => {
    const list = [
      match('r', { result: 'REMAKE' }),
      ...Array.from({ length: 15 }, (_, i) => match(`w${i}`, { result: 'WIN' })),
      ...Array.from({ length: 10 }, (_, i) => match(`l${i}`, { result: 'LOSS' })),
    ]
    expect(recentWinRate(list)).toEqual({ games: 20, wins: 15 })
    expect(recentWinRate(list.slice(0, 4))).toEqual({ games: 3, wins: 3 })
    expect(recentWinRate([match('r', { result: 'REMAKE' })])).toBeNull()
  })
})

describe('rowMetaText', () => {
  test('uses exact sub-queue on phone and role on desktop, em-dash on role-less modes', () => {
    expect(rowMetaText({ queue: 'RANKED_SOLO', role: 'MIDDLE' })).toEqual({
      desktop: 'Mid',
      mobile: 'Solo/Duo · Mid',
    })
    expect(rowMetaText({ queue: 'SWIFTPLAY', role: 'BOTTOM' })).toEqual({
      desktop: 'Bottom',
      mobile: 'Swiftplay · Bottom',
    })
    expect(rowMetaText({ queue: 'NORMAL_DRAFT', role: 'TOP' })).toEqual({
      desktop: 'Top',
      mobile: 'Draft · Top',
    })
    expect(rowMetaText({ queue: 'ARAM', role: null })).toEqual({
      desktop: '—',
      mobile: 'ARAM',
    })
    expect(rowMetaText({ queue: 'URF', role: null })).toEqual({
      desktop: '—',
      mobile: 'URF',
    })
  })
})

test('a loss in first place earns VALOR and the top winner still earns MVP', () => {
  const loss = match('1', { result: 'LOSS', placement: 1 })
  const detail = mockMatchDetail(loss, { gameName: 'Test', tagLine: 'EUW' })
  const players = detail.participants
  expect(players.find((p) => p.isPlayer)?.award).toBe('VALOR')
  const winner = players.filter((p) => p.team === detail.winningTeam).sort((a, b) => a.placement - b.placement)[0]
  expect(winner?.award).toBe('MVP')
  expect(players.filter((p) => p.award)).toHaveLength(2)
  const html = renderToStaticMarkup(createElement(Scoreboard, { detail }))
  expect(html).toContain('>VALOR<')
  expect(html).toContain('>MVP<')
  const remake = mockMatchDetail({ ...loss, result: 'REMAKE' }, { gameName: 'Test', tagLine: 'EUW' })
  expect(remake.participants.some((p) => p.award)).toBe(false)
})

describe('sortTeamParticipants', () => {
  test('sorts SR teams by Role Order and non-SR teams by placement ascending', () => {
    const srMatch = match('sr1', { queue: 'RANKED_SOLO', role: 'MIDDLE' })
    const srDetail = mockMatchDetail(srMatch, profile.riotId)
    const srBlue = sortTeamParticipants(srDetail.participants, 'BLUE', true)
    expect(srBlue.map((p) => p.role)).toEqual(['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'])

    const aramMatch = match('aram1', { queue: 'ARAM', role: null, laneOpponentId: null, laneOpponentName: '' })
    const aramDetail = mockMatchDetail(aramMatch, profile.riotId)
    const aramBlue = sortTeamParticipants(aramDetail.participants, 'BLUE', false)
    const placements = aramBlue.map((p) => p.placement)
    expect(placements).toEqual([...placements].sort((a, b) => a - b))
  })
})

describe('bests', () => {
  test('KDA by K + A/2 − D score, not ratio; CS, damage and gold by max', () => {
    const [p] = mockMatchDetail(match('b1'), profile.riotId).participants
    const ps = [
      // ratio 12, score 20
      { ...p!, kills: 20, deaths: 2, assists: 4, cs: 300, damage: 50_000, gold: 12_000 },
      // ratio 22 (old winner), score 11
      { ...p!, kills: 2, deaths: 1, assists: 20, cs: 50, damage: 10_000, gold: 14_000 },
    ]
    expect(bests(ps)).toEqual([20, 300, 50_000, 14_000])
  })
})

describe('MatchHistory & MatchDetailView rendering', () => {
  test('hides Segmented when single queue and renders W-L summary at all widths', () => {
    const soloOnly = [match('1', { result: 'WIN' }), match('2', { result: 'LOSS' }), match('3', { result: 'REMAKE' })]
    const html = renderToStaticMarkup(createElement(MatchHistory, { matches: soloOnly, asOf: profile.asOf }))
    expect(html).not.toContain('aria-label="Filter by queue"')
    expect(html).toContain('3 games')
    expect(html).toContain('1W')
    expect(html).toContain('1L')
    expect(html).not.toContain('max-sm:hidden"><span>3 games')
  })

  test('renders Segmented pills (labels only), W-L summary, and exact sub-queue on rows for multi-queue', () => {
    const mixed = [
      match('1', { queue: 'RANKED_SOLO', role: 'MIDDLE', result: 'WIN' }),
      match('2', { queue: 'SWIFTPLAY', role: 'TOP', result: 'LOSS' }),
      match('3', { queue: 'ARAM', role: null, laneOpponentId: null, laneOpponentName: '', result: 'WIN' }),
    ]
    const html = renderToStaticMarkup(createElement(MatchHistory, { matches: mixed, asOf: profile.asOf }))
    expect(html).toContain('aria-label="Filter by queue"')
    expect(html).toContain('Solo/Duo')
    expect(html).toContain('Normal')
    expect(html).toContain('Swiftplay')
    expect(html).toContain('ARAM')
    expect(html).toContain('3 games')
    expect(html).toContain('2W')
    expect(html).toContain('1L')
    expect(html).toContain('role="status"')
  })

  test('squad scoreboard keeps the member side first without selecting a player in either layout', () => {
    const detail = mockMatchDetail(baseMatch, profile.riotId)
    const member = detail.participants.find((p) => p.isPlayer)
    expect(member).toBeDefined()
    const html = renderToStaticMarkup(createElement(Scoreboard, { detail, squad: true, sr: true }))
    expect(html).toContain(member?.team === 'RED' ? 'Red side · Squad' : 'Blue side · Squad')
    expect(html).not.toMatch(/\byou(?:r|rs)?\b|bg-accent\/8/i)
    expect(member?.isPlayer).toBe(true)
  })

  test.each<[Queue, boolean]>([
    ['ARAM', true],
    ['ARAM_CLASH', true],
    ['ARAM_MAYHEM', true],
    ['BRAWL', true],
    ['URF', false],
  ])('non-SR detail (%s) shows SR-only note, hides Lane tag, and omits Vision=%s', (queue, omitVision) => {
    const m = match(`non-sr-${queue}`, { queue, role: null, laneOpponentId: null, laneOpponentName: '' })
    const detail = mockMatchDetail(m, profile.riotId)
    const html = renderToStaticMarkup(createElement(MatchDetailView, { match: m, detail, window: profile.matches }))
    expect(html).toContain('SR Insights. Scoreboard and Encounters still track every match.')
    expect(html).not.toContain('Your lane opponent')
    if (omitVision) {
      expect(html).not.toContain('>Vision<')
      expect(html).toContain('grid-cols-4')
    } else {
      expect(html).toContain('>Vision<')
      expect(html).toContain('grid-cols-5')
    }
  })

  test('SR detail shows Vision, 5-stat grid, and Lane opponent tag', () => {
    const m = match('sr-detail', { queue: 'RANKED_SOLO', role: 'MIDDLE' })
    const detail = mockMatchDetail(m, profile.riotId)
    const html = renderToStaticMarkup(createElement(MatchDetailView, { match: m, detail, window: profile.matches }))
    expect(html).toContain('>Vision<')
    expect(html).toContain('grid-cols-5')
    expect(html).toContain('Your lane opponent')
    expect(html).not.toContain('SR Insights')
  })

  test('SR scoreboard pairs each lane: own player and their opponent share one row, role between', () => {
    const m = match('sr-pairs', { queue: 'RANKED_SOLO', role: 'MIDDLE' })
    const detail = mockMatchDetail(m, profile.riotId)
    const me = detail.participants.find((p) => p.isPlayer)
    const opp = detail.participants.find((p) => p.team !== me?.team && p.role === 'MIDDLE')
    const html = renderToStaticMarkup(createElement(MatchDetailView, { match: m, detail, window: profile.matches }))
    const pairs = html.slice(html.indexOf('lane by lane'))
    const midRow = pairs.split('<tr').find((r) => r.includes('>Mid<'))
    expect(midRow).toContain(`>${me?.gameName}`)
    expect(midRow).toContain(`>${opp?.gameName}<`)
  })

  test('WinLevers reads SR totals from insights even when matches is mostly ARAM', () => {
    const aramHeavyMatches = [
      ...Array.from({ length: 5 }, (_, i) => match(`sr${i}`, { queue: 'RANKED_SOLO', result: 'WIN' })),
      ...Array.from({ length: 20 }, (_, i) =>
        match(`aram${i}`, { queue: 'ARAM', role: null, laneOpponentId: null, laneOpponentName: '', result: 'LOSS' }),
      ),
    ]
    const insights = {
      ...profile.insights,
      games: 30,
      sides: { blue: { games: 15, wins: 10 }, red: { games: 15, wins: 8 } },
    }
    const html = renderToStaticMarkup(
      createElement(WinLevers, {
        levers: profile.levers.slice(0, 1),
        insights,
        matches: aramHeavyMatches,
        asOf: profile.asOf,
      }),
    )
    expect(html).toContain('Last 30 games · 60% overall')
    expect(html).not.toContain('every lever here is a guess')
  })
})

test('a linked game outside the first page is included in match history', () => {
  const target = profile.matches[21] as MatchSummary
  const props = {
    matches: profile.matches,
    asOf: profile.asOf,
    loadDetail: async (m: MatchSummary) => mockMatchDetail(m, profile.riotId),
  }
  const row = `aria-controls="match-${target.id}"`
  expect(renderToStaticMarkup(createElement(MatchHistory, props))).not.toContain(row)
  expect(renderToStaticMarkup(createElement(MatchHistory, { ...props, targetMatch: target.id }))).toContain(row)
})
