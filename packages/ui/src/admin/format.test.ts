import { describe, expect, it } from 'vitest'
import { bytes, dayHeading, plural, relative, whenNext } from './format.ts'

const now = new Date(2026, 11, 12, 15, 0, 0).getTime()
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).toISOString()

describe('admin format', () => {
  it('relative time', () => {
    expect(relative(new Date(now - 20_000).toISOString(), now)).toBe('now')
    expect(relative(at(12, 14, 56), now)).toBe('4 min ago')
    expect(relative(at(12, 12), now)).toBe('3 h ago')
    expect(relative(at(11, 9), now)).toBe('yesterday')
    expect(relative(at(9, 9), now)).toBe('3 days ago')
  })
  it('next run + day headings', () => {
    expect(whenNext(at(12, 18), now)).toBe('Today 18:00')
    expect(whenNext(at(13, 3), now)).toBe('Tomorrow 03:00')
    expect(dayHeading(at(12, 1), now)).toBe('Today')
    expect(dayHeading(at(11, 23), now)).toBe('Yesterday')
    expect(dayHeading(at(7, 9), now)).toMatch(/Mon 7 Dec/)
  })
  it('counts and sizes', () => {
    expect(plural(1, 'session')).toBe('1 session')
    expect(plural(1412, 'job')).toBe('1,412 jobs')
    expect(bytes(412 * 1024 ** 2)).toBe('412 MB')
  })
})
