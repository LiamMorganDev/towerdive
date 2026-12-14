import { LIVE_CACHE_MS, LIVE_IDLE_CACHE_MS, type LiveResponse } from '@towerdive/shared'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { checkCachedInGame, resetLiveStatusCache } from './in-game-button.tsx'

const id = { gameName: 'Velvetfang', tagLine: 'EUW' }

const ready = (inGame: boolean): LiveResponse =>
  inGame
    ? {
        state: 'ready',
        live: {
          inGame: true,
          checkedAt: '2026-12-14T10:00:00.000Z',
          championKey: 103,
          championName: 'Ahri',
          queueId: 420,
          startedAt: '2026-12-14T09:50:00.000Z',
          game: null,
        },
      }
    : { state: 'ready', live: { inGame: false, checkedAt: '2026-12-14T10:00:00.000Z' } }

describe('checkCachedInGame', () => {
  beforeEach(() => resetLiveStatusCache())

  test('caches idle for LIVE_IDLE_CACHE_MS and re-checks once stale', async () => {
    let t = 1_000
    const load = vi.fn().mockResolvedValueOnce(ready(false)).mockResolvedValueOnce(ready(true))

    expect(await checkCachedInGame('EUW1', id, load, { now: () => t, pollMs: 0 })).toBe(false)
    t += LIVE_IDLE_CACHE_MS - 1
    expect(await checkCachedInGame('EUW1', id, load, { now: () => t, pollMs: 0 })).toBe(false)
    expect(load).toHaveBeenCalledTimes(1)

    t += 1
    expect(await checkCachedInGame('EUW1', id, load, { now: () => t, pollMs: 0 })).toBe(true)
    expect(load).toHaveBeenCalledTimes(2)
  })

  test('caches in-game for LIVE_CACHE_MS and polls while queued', async () => {
    let t = 1_000
    const load = vi
      .fn()
      .mockResolvedValueOnce({ state: 'queued', live: null })
      .mockResolvedValueOnce(ready(true))
      .mockResolvedValueOnce(ready(false))

    expect(await checkCachedInGame('EUW1', id, load, { now: () => t, pollMs: 0 })).toBe(true)
    expect(load).toHaveBeenCalledTimes(2)

    t += LIVE_CACHE_MS - 1
    expect(await checkCachedInGame('EUW1', id, load, { now: () => t, pollMs: 0 })).toBe(true)
    expect(load).toHaveBeenCalledTimes(2)

    t += 1
    expect(await checkCachedInGame('EUW1', id, load, { now: () => t, pollMs: 0 })).toBe(false)
    expect(load).toHaveBeenCalledTimes(3)
  })

  test('does not cache null/failed network responses', async () => {
    const load = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(ready(true))
    expect(await checkCachedInGame('EUW1', id, load, { pollMs: 0 })).toBe(false)
    expect(await checkCachedInGame('EUW1', id, load, { pollMs: 0 })).toBe(true)
    expect(load).toHaveBeenCalledTimes(2)
  })
})
