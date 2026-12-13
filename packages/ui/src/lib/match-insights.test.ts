import { mockProfile } from '@towerdive/shared'
import { expect, test } from 'vitest'
import { baseline, baselineLabel, matchInsights, vsFigures } from './match-insights.ts'

test('match insights compare against the rest of the window', () => {
  const { matches } = mockProfile('ready')
  const m = matches[0]
  if (!m) throw new Error('fixture has matches')
  const out = matchInsights(m, matches)
  expect(out.length).toBeGreaterThanOrEqual(3)
  expect(out[0]?.text).toMatch(/CS\/min/)
  expect(matchInsights(m, matches.slice(0, 3))).toEqual([])
})

test('late-session note is data-backed and toned by result', () => {
  const base = mockProfile('ready').matches[0]
  if (!base) throw new Error('fixture has matches')
  const g = (id: string, sessionGame: number, result: 'WIN' | 'LOSS') => ({ ...base, id, sessionGame, result })
  const cold = [
    g('e1', 1, 'WIN'),
    g('e2', 2, 'WIN'),
    g('e3', 3, 'LOSS'),
    g('l1', 4, 'LOSS'),
    g('l2', 5, 'LOSS'),
    g('l3', 6, 'WIN'),
  ]
  const late = (m: ReturnType<typeof g>, w: ReturnType<typeof g>[]) =>
    matchInsights(m, w).find((i) => /session/.test(i.text))
  expect(late(g('x', 5, 'WIN'), cold)).toMatchObject({
    tone: 'up',
    text: 'Won game 5 of a session, where you usually win 33%',
  })
  expect(late(g('x', 5, 'LOSS'), cold)).toMatchObject({ tone: 'down' })
  const warm = cold.map((x) => ({ ...x, result: x.sessionGame >= 4 ? ('WIN' as const) : x.result }))
  expect(late(g('x', 5, 'LOSS'), warm)).toBeUndefined()
})

const make = () => {
  const base = mockProfile('ready').matches[0]
  if (!base) throw new Error('fixture has matches')
  return (id: string, o: Partial<typeof base>) => ({
    ...base,
    id,
    durationSec: 1800,
    deaths: 5,
    kills: 5,
    assists: 5,
    damage: 20000,
    visionScore: 30,
    ...o,
  })
}

test('the baseline is your games in the same role, with every role as the low-sample fallback', () => {
  const g = make()
  const jungle = Array.from({ length: 12 }, (_, i) => g(`j${i}`, { role: 'JUNGLE', cs: 240 }))
  const top = Array.from({ length: 12 }, (_, i) => g(`t${i}`, { role: 'TOP', cs: 120 }))
  const m = g('x', { role: 'JUNGLE', cs: 240 })
  const b = baseline(m, [m, ...jungle, ...top])
  expect(b).toMatchObject({ role: 'JUNGLE', fallback: false })
  expect(b?.games).toHaveLength(12)
  expect(baselineLabel(b)).toBe('vs your 12 Jungle games')
  // Same CS/min as the other jungle games: flat, though the all-roles average is far lower.
  expect(matchInsights(m, [m, ...jungle, ...top])[0]).toMatchObject({ tone: 'flat' })

  const few = g('y', { role: 'TOP', cs: 120 })
  const fb = baseline(few, [few, ...jungle, ...top.slice(0, 3)])
  expect(fb).toMatchObject({ role: 'TOP', fallback: true, roleGames: 3 })
  expect(fb?.games).toHaveLength(15)
  expect(baselineLabel(fb)).toBe('vs all your 15 games (only 3 Top)')
  expect(baseline(few, [few, ...top.slice(0, 4)])).toBeNull()
})

test('vs figures mark better, worse and about-usual with a glyph-ready tone', () => {
  const g = make()
  const others = Array.from({ length: 10 }, (_, i) => g(`o${i}`, { role: 'JUNGLE', cs: 204 }))
  const m = g('x', { role: 'JUNGLE', cs: 225, deaths: 2, kills: 12, assists: 14, damage: 44400, visionScore: 31 })
  const b = baseline(m, [m, ...others])
  if (!b) throw new Error('baseline')
  const f = Object.fromEntries(vsFigures(m, b).map((x) => [x.label, x]))
  expect(Object.keys(f)).toEqual(['CS/min', 'Deaths', 'KDA', 'Damage', 'Vision'])
  expect(f['CS/min']).toMatchObject({ value: '7.5', usual: '6.8', tone: 'up' })
  expect(f.Deaths).toMatchObject({ value: '2', usual: '5.0', tone: 'up' })
  expect(f.KDA).toMatchObject({ value: '13.0', usual: '2.0', tone: 'up' })
  expect(f.Damage).toMatchObject({ value: '44.4k', usual: '20.0k', tone: 'up' })
  expect(f.Vision).toMatchObject({ value: '31', usual: '30', tone: 'flat' })
})

test('non-SR and role-less games get no baseline or insights, and non-SR games are excluded from SR baselines', () => {
  const g = make()
  const srGames = Array.from({ length: 10 }, (_, i) => g(`sr${i}`, { queue: 'RANKED_SOLO', role: 'MIDDLE', cs: 210 }))
  const aramGames = Array.from({ length: 10 }, (_, i) =>
    g(`a${i}`, { queue: 'ARAM', role: null, laneOpponentId: null, laneOpponentName: '', cs: 40, deaths: 12 }),
  )
  const aram = aramGames[0]
  if (!aram) throw new Error('aram fixture')
  expect(baseline(aram, [...srGames, ...aramGames])).toBeNull()
  expect(matchInsights(aram, [...srGames, ...aramGames])).toEqual([])

  const srTarget = g('target', {
    queue: 'RANKED_SOLO',
    role: 'MIDDLE',
    cs: 210,
    laneOpponentId: null,
    laneOpponentName: '',
  })
  const b = baseline(srTarget, [srTarget, ...srGames, ...aramGames])
  expect(b?.games).toHaveLength(10)
  // ARAM cs (40) did not drag the SR baseline down; null laneOpponentId does not emit a "vs" line.
  const out = matchInsights(srTarget, [srTarget, ...srGames, ...aramGames])
  expect(out[0]).toMatchObject({ tone: 'flat' })
  expect(out.find((i) => /other games vs/.test(i.text))).toBeUndefined()
})
