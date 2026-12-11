import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { addRecent, readRecents, removeRecent } from './recents.ts'
import type { Row } from './search-index.ts'

const row = (n: number): Row => ({
  key: `champion:C${n}`,
  type: 'champion',
  id: `C${n}`,
  name: `Champ ${n}`,
  meta: '',
  icon: `C${n}`,
  href: `/champions/c${n}`,
})

const store = new Map<string, string>()
beforeEach(() => {
  store.clear()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  })
})
afterEach(() => vi.unstubAllGlobals())

test('keeps the last 5, newest first, no duplicates', () => {
  for (const n of [1, 2, 3, 4, 5, 6, 3]) addRecent(row(n))
  expect(readRecents().map((r) => r.id)).toEqual(['C3', 'C6', 'C5', 'C4', 'C2'])
})

test('a typed Riot ID is stored as a player', () => {
  addRecent({ ...row(1), key: 'typed:euw/a#b', type: 'player', typed: true })
  expect(readRecents()[0]).toMatchObject({ key: 'player:euw/a#b' })
  expect(readRecents()[0]?.typed).toBeUndefined()
})

test('each recent is removable', () => {
  addRecent(row(1))
  addRecent(row(2))
  expect(removeRecent('champion:C1').map((r) => r.id)).toEqual(['C2'])
})

test('junk, off-site hrefs and blocked storage give no recents instead of throwing', () => {
  store.set(
    'towerdive:recent',
    JSON.stringify([{ ...row(1), href: 'https://evil.example' }, { ...row(3), href: '//evil.example' }, 'x', row(2)]),
  )
  expect(readRecents().map((r) => r.id)).toEqual(['C2'])
  store.set('towerdive:recent', '{not json')
  expect(readRecents()).toEqual([])
  vi.stubGlobal('localStorage', {
    getItem: () => {
      throw new Error('blocked')
    },
    setItem: () => {
      throw new Error('blocked')
    },
  })
  expect(readRecents()).toEqual([])
  expect(() => addRecent(row(1))).not.toThrow()
})
