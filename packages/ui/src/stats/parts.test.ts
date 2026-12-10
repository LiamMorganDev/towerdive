import { describe, expect, it } from 'vitest'
import { avgWr, mins } from './parts.tsx'

describe('mins', () => {
  it('rounds to whole minutes', () => {
    expect(mins(12)).toBe('12 min')
    expect(mins(0)).toBe('Start')
    expect(mins(12.6)).toBe('13 min')
  })
})

describe('avgWr', () => {
  it('weights by games', () => {
    expect(
      avgWr([
        { games: 100, wins: 60 },
        { games: 300, wins: 150 },
      ]),
    ).toBeCloseTo(52.5)
  })
  it('falls back to 50 with no games', () => {
    expect(avgWr([])).toBe(50)
  })
})
