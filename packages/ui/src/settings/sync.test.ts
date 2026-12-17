import { afterEach, expect, test, vi } from 'vitest'
import {
  DEFAULTS_VERSION,
  LOCAL_KEYS,
  mergeSettings,
  readLocalSettings,
  resetAccountDefaults,
  resetToDefaultsOnce,
} from './sync.ts'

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

test('defaults reset: once per device, then the account drops its synced defaults once', () => {
  const store = new Map<string, string>([
    [LOCAL_KEYS.autoAccept, '1'],
    [LOCAL_KEYS.addressBar, '1'],
    [LOCAL_KEYS.autoImport, '1'],
  ])
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
  })
  resetToDefaultsOnce()
  expect(store.get(LOCAL_KEYS.autoAccept)).toBe('0')
  expect(store.get(LOCAL_KEYS.addressBar)).toBe('0')
  expect(store.get(LOCAL_KEYS.quietInGame)).toBe('1')
  store.set(LOCAL_KEYS.autoAccept, '1')
  resetToDefaultsOnce()
  expect(store.get(LOCAL_KEYS.autoAccept)).toBe('1')

  const old = resetAccountDefaults({ autoImport: true, flashKey: 'D' })
  expect(old).toEqual({ account: { flashKey: 'D' }, reset: true })
  const { merged, patch } = mergeSettings(old.account, readLocalSettings())
  expect(merged.autoImport).toBe(false)
  expect(patch.autoImport).toBe(false)
  expect(resetAccountDefaults({ autoImport: true, defaultsVersion: DEFAULTS_VERSION }).reset).toBe(false)
})
