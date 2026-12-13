import { describe, expect, it } from 'vitest'
import {
  type AppUpdateState,
  downloadPercent,
  effectiveUpdateStatus,
  formatCheckedTime,
  formatMb,
  parseReleaseNotes,
  RELEASES_URL,
  readStoredUpdate,
  releaseUrlFor,
  sanitizeLaunchUpdate,
  UPDATER_STORAGE_KEY,
  writeStoredUpdate,
} from './updater.ts'

const baseState = (over: Partial<AppUpdateState> = {}): AppUpdateState => ({
  currentVersion: '0.3.0',
  status: 'idle',
  nextVersion: null,
  notes: [],
  releaseUrl: null,
  checkedAt: null,
  downloadedBytes: 0,
  totalBytes: null,
  error: null,
  ...over,
})

describe('updater helpers', () => {
  it('parses markdown release notes into clean bullets capped at max', () => {
    const body = [
      '## What changed',
      '',
      '- **System tray** menu with `Check for updates`',
      '* Tower Dusk default theme',
      '---',
      '3. Fix long Riot IDs on scoreboard',
      '- Fourth note',
      '- Fifth note ignored',
    ].join('\n')
    expect(parseReleaseNotes(body, 4)).toEqual([
      'System tray menu with Check for updates',
      'Tower Dusk default theme',
      'Fix long Riot IDs on scoreboard',
      'Fourth note',
    ])
    expect(parseReleaseNotes(null)).toEqual([])
  })

  it('computes clamped download percent and megabytes', () => {
    expect(downloadPercent(0, null)).toBeNull()
    expect(downloadPercent(0, 0)).toBeNull()
    expect(downloadPercent(50, 100)).toBe(50)
    expect(downloadPercent(150, 100)).toBe(100)
    expect(formatMb(18.4 * 1024 * 1024)).toBe('18.4')
  })

  it('builds GitHub release tag URLs', () => {
    expect(releaseUrlFor(null)).toBe(RELEASES_URL)
    expect(releaseUrlFor('0.3.1')).toBe(`${RELEASES_URL}/tag/desktop-v0.3.1`)
    expect(releaseUrlFor('v0.3.1')).toBe(`${RELEASES_URL}/tag/desktop-v0.3.1`)
  })

  it('holds available prompts while League is in game', () => {
    const avail = baseState({ status: 'available', nextVersion: '0.3.1' })
    expect(effectiveUpdateStatus(avail, false)).toBe('available')
    expect(effectiveUpdateStatus(avail, true)).toBe('held')
    expect(effectiveUpdateStatus(baseState({ status: 'downloading' }), true)).toBe('downloading')
  })

  it('formats checked time and round-trips storage snapshots', () => {
    expect(formatCheckedTime(null)).toBe('Not checked yet')
    const t = new Date(2026, 11, 13, 9, 5).getTime()
    expect(formatCheckedTime(t)).toBe('Checked 09:05')

    const map = new Map<string, string>()
    const store = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
    }
    writeStoredUpdate(store, {
      status: 'available',
      nextVersion: '0.3.1',
      notes: ['Tray menu'],
      checkedAt: t,
      downloadedBytes: 0,
      totalBytes: null,
      error: null,
    })
    expect(map.has(UPDATER_STORAGE_KEY)).toBe(true)
    expect(readStoredUpdate(store)).toEqual({
      status: 'available',
      nextVersion: '0.3.1',
      notes: ['Tray menu'],
      checkedAt: t,
      downloadedBytes: 0,
      totalBytes: null,
      error: null,
    })
    map.set(UPDATER_STORAGE_KEY, '{"status":"bogus"}')
    expect(readStoredUpdate(store)).toBeNull()
  })

  it('clears stale downloading/checking and already-installed snapshots on launch', () => {
    const t = 1_700_000_000_000
    // Post-update restart: storage still holds 100% downloading for the newly installed version.
    expect(
      sanitizeLaunchUpdate(
        {
          status: 'downloading',
          nextVersion: '0.3.1',
          notes: ['Fix'],
          checkedAt: t,
          downloadedBytes: 100,
          totalBytes: 100,
          error: null,
        },
        '0.3.1',
      ),
    ).toEqual({
      status: 'latest',
      nextVersion: null,
      notes: [],
      checkedAt: t,
      downloadedBytes: 0,
      totalBytes: null,
      error: null,
    })

    // Interrupted download for a different version resets to idle.
    expect(
      sanitizeLaunchUpdate(
        {
          status: 'downloading',
          nextVersion: '0.3.2',
          notes: ['Next'],
          checkedAt: t,
          downloadedBytes: 50,
          totalBytes: 100,
          error: null,
        },
        '0.3.1',
      ),
    ).toEqual({
      status: 'idle',
      nextVersion: null,
      notes: [],
      checkedAt: t,
      downloadedBytes: 0,
      totalBytes: null,
      error: null,
    })

    // Stale checking resets to idle; available matching current version resolves to latest.
    expect(
      sanitizeLaunchUpdate(
        {
          status: 'checking',
          nextVersion: null,
          notes: [],
          checkedAt: t,
          downloadedBytes: 0,
          totalBytes: null,
          error: null,
        },
        '0.3.1',
      )?.status,
    ).toBe('idle')
    expect(
      sanitizeLaunchUpdate(
        {
          status: 'available',
          nextVersion: 'v0.3.1',
          notes: ['Fix'],
          checkedAt: t,
          downloadedBytes: 0,
          totalBytes: null,
          error: null,
        },
        '0.3.1',
      )?.status,
    ).toBe('latest')

    // Available for a newer version and terminal states pass through untouched.
    const avail = {
      status: 'available' as const,
      nextVersion: '0.3.2',
      notes: ['Next'],
      checkedAt: t,
      downloadedBytes: 0,
      totalBytes: null,
      error: null,
    }
    expect(sanitizeLaunchUpdate(avail, '0.3.1')).toBe(avail)
    expect(sanitizeLaunchUpdate(null, '0.3.1')).toBeNull()
  })
})
