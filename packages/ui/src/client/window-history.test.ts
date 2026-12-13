import { describe, expect, it } from 'vitest'
import { canGoBack, canGoForward, initialHistoryNav, stepHistoryNav } from './window-history.ts'

describe('window-history', () => {
  it('starts with both directions disabled at index 0', () => {
    const s = initialHistoryNav(0)
    expect(canGoBack(s)).toBe(false)
    expect(canGoForward(s)).toBe(false)
  })

  it('tracks back and forward across push, back, forward and replace', () => {
    let s = initialHistoryNav(0)
    s = stepHistoryNav(s, 1, 'PUSH')
    s = stepHistoryNav(s, 2, 'PUSH')
    expect(canGoBack(s)).toBe(true)
    expect(canGoForward(s)).toBe(false)

    s = stepHistoryNav(s, 1, 'BACK')
    expect(canGoBack(s)).toBe(true)
    expect(canGoForward(s)).toBe(true)

    // Replacing search params on the middle entry keeps forward history reachable.
    s = stepHistoryNav(s, 1, 'REPLACE')
    expect(canGoBack(s)).toBe(true)
    expect(canGoForward(s)).toBe(true)

    s = stepHistoryNav(s, 0, 'BACK')
    expect(canGoBack(s)).toBe(false)
    expect(canGoForward(s)).toBe(true)

    s = stepHistoryNav(s, 1, 'FORWARD')
    expect(canGoBack(s)).toBe(true)
    expect(canGoForward(s)).toBe(true)
  })

  it('truncates forward history when pushing from a middle entry', () => {
    let s = initialHistoryNav(0)
    s = stepHistoryNav(s, 1, 'PUSH')
    s = stepHistoryNav(s, 2, 'PUSH')
    s = stepHistoryNav(s, 1, 'BACK')
    expect(canGoForward(s)).toBe(true)

    s = stepHistoryNav(s, 2, 'PUSH')
    expect(canGoBack(s)).toBe(true)
    expect(canGoForward(s)).toBe(false)
  })

  it('clamps negative indices safely', () => {
    expect(initialHistoryNav(-3)).toEqual({ index: 0, maxIndex: 0 })
    expect(stepHistoryNav(initialHistoryNav(1), -1, 'GO')).toEqual({ index: 0, maxIndex: 1 })
  })
})
