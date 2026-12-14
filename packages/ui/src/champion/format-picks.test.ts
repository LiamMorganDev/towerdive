import { expect, test } from 'vitest'
import { formatPicks } from './champion-page.tsx'

test('formatPicks normalises thousands and millions without trailing .0', () => {
  expect(formatPicks(71000)).toBe('71k')
  expect(formatPicks(20063)).toBe('20.1k')
  expect(formatPicks(1000)).toBe('1k')
  expect(formatPicks(738)).toBe('738')
  expect(formatPicks(1_000_000)).toBe('1M')
  expect(formatPicks(1_250_000)).toBe('1.3M')
})
