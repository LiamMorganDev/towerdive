import type { Favourite, FavouritePresence } from '@towerdive/shared'
import { describe, expect, it } from 'vitest'
import { moveBy, moveTo, presenceText, sortFavourites } from './favourites-order.ts'

const fav = (gameName: string): Favourite => ({
  riotId: { gameName, tagLine: 'EUW' },
  platform: 'EUW1',
  profileIconId: null,
  rank: null,
  streak: null,
  addedAt: '2026-12-15T10:00:00.000Z',
  towerdive: true,
})
const at = '2026-12-15T10:00:00.000Z'

describe('sortFavourites', () => {
  const favs = ['A', 'B', 'C', 'D', 'E', 'F'].map(fav)
  it('keeps the manual order until presence loads', () => {
    expect(sortFavourites(favs, null).map((r) => r.fav.riotId.gameName)).toEqual(['A', 'B', 'C', 'D', 'E', 'F'])
  })
  it('online first by activity, ties in manual order, offline after in manual order', () => {
    const p: FavouritePresence = {
      'euw1:b#euw': { state: 'online', since: at },
      'euw1:c#euw': { state: 'queue', since: at },
      'euw1:d#euw': { state: 'inGame', since: at },
      'euw1:e#euw': { state: 'queue', since: at },
      'euw1:f#euw': null,
    }
    expect(sortFavourites(favs, p).map((r) => r.fav.riotId.gameName)).toEqual(['D', 'C', 'E', 'B', 'A', 'F'])
  })
  it('post-game sits between idle and online', () => {
    const p: FavouritePresence = {
      'euw1:a#euw': { state: 'online', since: at },
      'euw1:b#euw': { state: 'postGame', since: at },
      'euw1:c#euw': { state: 'idle', since: at },
    }
    expect(sortFavourites(favs.slice(0, 3), p).map((r) => r.fav.riotId.gameName)).toEqual(['C', 'B', 'A'])
  })
})

it('presenceText: minutes in game, plain labels otherwise', () => {
  const now = Date.parse(at) + 14 * 60_000 + 59_000
  expect(presenceText({ state: 'inGame', since: at }, now)).toBe('In game · 14m')
  expect(presenceText({ state: 'inGame', since: at }, Date.parse(at) - 5000)).toBe('In game · 0m')
  expect(presenceText({ state: 'champSelect', since: at }, now)).toBe('Champ select')
  expect(presenceText({ state: 'online', since: at }, now)).toBe('Online')
})

it('moveBy / moveTo reorder the manual keys', () => {
  expect(moveBy(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c'])
  expect(moveBy(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c'])
  expect(moveBy(['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'b', 'c'])
  expect(moveTo(['a', 'b', 'c', 'd'], 'a', 'c')).toEqual(['b', 'c', 'a', 'd'])
  expect(moveTo(['a', 'b', 'c', 'd'], 'd', 'b')).toEqual(['a', 'd', 'b', 'c'])
  expect(moveTo(['a', 'b'], 'a', 'x')).toEqual(['a', 'b'])
})
