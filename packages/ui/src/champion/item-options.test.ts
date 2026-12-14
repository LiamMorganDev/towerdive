import { expect, test } from 'vitest'
import { formatPicks, itemOptions } from './champion-page.tsx'

const o = (games: number, score: number) => ({ games, score })

test('always shows the top 3, even on thin data', () => {
  expect(itemOptions([o(5, 0.01), o(2, 0.005), o(1, 0.001), o(1, 0.001)])).toHaveLength(3)
})

test('adds options past 3 only with real data, capped at 6', () => {
  const good = Array.from({ length: 8 }, () => o(800, 0.05))
  expect(itemOptions(good)).toHaveLength(6)
  // 4th has a tiny pick share, 5th too few games: neither shows.
  expect(itemOptions([o(900, 0.3), o(500, 0.2), o(300, 0.1), o(5000, 0.01), o(8, 0.05)])).toHaveLength(3)
})

test('sorts by games and flags counts at least twice the box average', () => {
  // score order != games order: a small source's favourite can outrank on score.
  const r = itemOptions([o(1077, 0.3), o(48565, 0.26), o(12445, 0.07)])
  expect(r.map((x) => x.games)).toEqual([48565, 12445, 1077])
  expect(r.map((x) => x.popular)).toEqual([true, false, false]) // avg ≈ 20.7k
  expect(itemOptions([o(100, 0.5), o(90, 0.4)]).some((x) => x.popular)).toBe(false)
})

test('formatPicks normalises thousands and millions without trailing .0', () => {
  expect(formatPicks(71000)).toBe('71k')
  expect(formatPicks(20063)).toBe('20.1k')
  expect(formatPicks(1000)).toBe('1k')
  expect(formatPicks(738)).toBe('738')
  expect(formatPicks(1_000_000)).toBe('1M')
  expect(formatPicks(1_250_000)).toBe('1.3M')
})
