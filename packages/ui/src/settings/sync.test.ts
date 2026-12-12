import { afterEach, expect, test, vi } from 'vitest'
import { LOCAL_KEYS, readLocalSettings } from './sync.ts'

afterEach(() => vi.unstubAllGlobals())

test('LCU automation keys stay local: account sync never reads them', () => {
  const store = new Map<string, string>([
    [LOCAL_KEYS.autoAccept, '1'],
    [LOCAL_KEYS.autoRequeue, '1'],
    [LOCAL_KEYS.autoHover, '1'],
    [LOCAL_KEYS.quietInGame, '0'],
    [LOCAL_KEYS.hoverLists, '{"middle":{"picks":[103],"bans":[]}}'],
  ])
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null })
  expect(readLocalSettings()).toEqual({})
})
