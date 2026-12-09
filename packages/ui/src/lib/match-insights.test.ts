import { mockProfile } from '@towerdive/shared'
import { expect, test } from 'vitest'
import { matchInsights } from './match-insights.ts'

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
