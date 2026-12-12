import { describe, expect, it } from 'vitest'
import { championRegion, nextAutoTheme } from './champion-region.ts'

describe('championRegion', () => {
  it('maps known champions and falls back to Runeterra', () => {
    expect(championRegion(103)).toBe('ionia') // Ahri
    expect(championRegion(3)).toBe('demacia') // Galio
    expect(championRegion(4)).toBe('bilgewater') // Twisted Fate
    expect(championRegion(99999)).toBe('runeterra')
  })
})

describe('nextAutoTheme', () => {
  it('follows the hover in champ select, holds through the game, clears after', () => {
    expect(nextAutoTheme(null, 'ChampSelect', 0)).toBeNull()
    expect(nextAutoTheme(null, 'ChampSelect', 103)).toBe('ionia')
    expect(nextAutoTheme('ionia', 'ChampSelect', 0)).toBe('ionia')
    expect(nextAutoTheme('ionia', 'GameStart', null)).toBe('ionia')
    expect(nextAutoTheme('ionia', 'InProgress', undefined)).toBe('ionia')
    expect(nextAutoTheme('ionia', 'WaitingForStats', null)).toBeNull()
    expect(nextAutoTheme('ionia', 'Lobby', null)).toBeNull() // dodge
    expect(nextAutoTheme('ionia', null, null)).toBeNull() // client closed
  })
})
