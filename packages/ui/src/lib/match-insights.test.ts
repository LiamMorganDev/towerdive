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
