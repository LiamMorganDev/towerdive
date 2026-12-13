import { describe, expect, it } from 'vitest'
import { bannerHash } from '../components/site-banner.tsx'
import { patchBoundaries, trendDomain } from './trend-chart.tsx'

const pt = (date: string) => ({ date, wr: 50, pr: 5, br: 5, games: 1000 })

describe('trendDomain', () => {
  it('keeps 50% inside the win-rate range and pads 15%', () => {
    const { lo, hi, ticks } = trendDomain([51, 52], 'wr')
    expect(lo).toBeLessThan(50)
    expect(hi).toBeGreaterThan(52)
    expect(ticks).toHaveLength(4)
    expect(ticks[0]).toBe(lo)
  })
  it('does not force 50% for pick rate', () => {
    expect(trendDomain([5, 6], 'pr').hi).toBeLessThan(10)
  })
  it('handles a flat series', () => {
    const { lo, hi } = trendDomain([7, 7], 'br')
    expect(hi).toBeGreaterThan(lo)
  })
})

describe('patchBoundaries', () => {
  const points = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'].map(pt)
  it('marks the first point on or after a patch start, never the first point', () => {
    const b = patchBoundaries(points, [
      { patch: '16.23', date: '2026-11-20' },
      { patch: '16.24', date: '2026-12-03' },
    ])
    expect(b).toEqual([{ patch: '16.24', i: 2, date: '2026-12-03' }])
  })
  it('is empty without starts', () => expect(patchBoundaries(points, undefined)).toEqual([]))
})

describe('bannerHash', () => {
  it('changes with the text', () => {
    expect(bannerHash('a')).not.toBe(bannerHash('b'))
    expect(bannerHash('same')).toBe(bannerHash('same'))
  })
})
