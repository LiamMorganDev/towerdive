import { getVersion } from '@tauri-apps/api/app'
import { isTauri } from '@tauri-apps/api/core'
import { check, type DownloadEvent, type Update } from '@tauri-apps/plugin-updater'
import {
  type AppUpdateState,
  type DesktopUpdater,
  LOCAL_KEYS,
  parseReleaseNotes,
  readStoredUpdate,
  releaseUrlFor,
  type StoredUpdateSnapshot,
  sanitizeLaunchUpdate,
  toUpdateSnapshot,
  UPDATE_CHECK_INTERVAL_MS,
  UPDATER_STORAGE_KEY,
  writeStoredUpdate,
} from '@towerdive/ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import pkg from '../package.json' with { type: 'json' }

const DEMO_NOTES = [
  'Close to system tray with custom right-click menu',
  'Tower Dusk default theme + cleaner Riot disclaimer',
  'Scoreboard stacks cleanly so long Riot IDs never clip',
]
const DEMO_TOTAL_BYTES = Math.round(28.6 * 1024 * 1024)

function nextPatchVersion(current: string): string {
  const parts = current.split('.').map((n) => Number.parseInt(n, 10))
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return `${parts[0]}.${parts[1]}.${(parts[2] ?? 0) + 1}`
  }
  return '0.3.1'
}

function initialDevState(): { state: AppUpdateState; forceHeld: boolean } {
  const q = new URLSearchParams(window.location.search).get('upd')
  const currentVersion = pkg.version
  const nextVersion = nextPatchVersion(currentVersion)
  const now = Date.now()
  const base: AppUpdateState = {
    currentVersion,
    status: 'idle',
    nextVersion: null,
    notes: [],
    releaseUrl: null,
    checkedAt: null,
    downloadedBytes: 0,
    totalBytes: null,
    error: null,
  }
  if (q === 'checking') return { state: { ...base, status: 'checking', checkedAt: now }, forceHeld: false }
  if (q === 'latest') return { state: { ...base, status: 'latest', checkedAt: now }, forceHeld: false }
  if (q === 'available') {
    return {
      state: {
        ...base,
        status: 'available',
        nextVersion,
        notes: DEMO_NOTES,
        releaseUrl: releaseUrlFor(nextVersion),
        checkedAt: now,
      },
      forceHeld: false,
    }
  }
  if (q === 'held') {
    return {
      state: {
        ...base,
        status: 'available',
        nextVersion,
        notes: DEMO_NOTES,
        releaseUrl: releaseUrlFor(nextVersion),
        checkedAt: now,
      },
      forceHeld: true,
    }
  }
  if (q === 'downloading') {
    return {
      state: {
        ...base,
        status: 'downloading',
        nextVersion,
        notes: DEMO_NOTES,
        releaseUrl: releaseUrlFor(nextVersion),
        checkedAt: now,
        downloadedBytes: Math.round(DEMO_TOTAL_BYTES * 0.64),
        totalBytes: DEMO_TOTAL_BYTES,
      },
      forceHeld: false,
    }
  }
  if (q === 'error') {
    return {
      state: {
        ...base,
        status: 'error',
        checkedAt: now,
        error: `Could not reach GitHub Releases. Installed v${currentVersion} still works.`,
      },
      forceHeld: false,
    }
  }
  return { state: base, forceHeld: false }
}

function fromSnapshot(currentVersion: string, snap: StoredUpdateSnapshot | null): AppUpdateState {
  if (!snap) {
    return {
      currentVersion,
      status: 'idle',
      nextVersion: null,
      notes: [],
      releaseUrl: null,
      checkedAt: null,
      downloadedBytes: 0,
      totalBytes: null,
      error: null,
    }
  }
  return {
    currentVersion,
    status: snap.status,
    nextVersion: snap.nextVersion,
    notes: snap.notes,
    releaseUrl: releaseUrlFor(snap.nextVersion),
    checkedAt: snap.checkedAt,
    downloadedBytes: snap.downloadedBytes,
    totalBytes: snap.totalBytes,
    error: snap.error,
  }
}

const UPDATER_SYNC_EVENT = 'towerdive:updater-sync'

function publishStoredUpdate(snap: StoredUpdateSnapshot) {
  writeStoredUpdate(localStorage, snap)
  // `storage` events only fire in other windows; notify same-window subscribers (e.g. `useDesktopUpdater`).
  window.dispatchEvent(new Event(UPDATER_SYNC_EVENT))
}

/** Clears stale in-flight or already-installed snapshots persisted before an app restart. */
export function clearStaleLaunchUpdate() {
  const prev = readStoredUpdate(localStorage)
  const cleaned = sanitizeLaunchUpdate(prev, pkg.version)
  if (cleaned && cleaned !== prev) {
    publishStoredUpdate(cleaned)
  }
}

/**
 * Fresh launch silent updater (SPEC §3.2 Auto-update; approved 6A): applies silently on launch if an update exists,
 * and records the check result to shared storage so the in-app pill reflects the launch check.
 */
export function runLaunchUpdateCheck() {
  let startedDownload = false
  check()
    .then(async (update) => {
      const checkedAt = Date.now()
      if (!update) {
        publishStoredUpdate({
          status: 'latest',
          nextVersion: null,
          notes: [],
          checkedAt,
          downloadedBytes: 0,
          totalBytes: null,
          error: null,
        })
        return
      }
      const notes = parseReleaseNotes(update.body)
      let totalBytes: number | null = null
      let downloadedBytes = 0
      const publish = () =>
        publishStoredUpdate({
          status: 'downloading',
          nextVersion: update.version,
          notes,
          checkedAt,
          downloadedBytes,
          totalBytes,
          error: null,
        })
      startedDownload = true
      publish()
      await update.downloadAndInstall((event: DownloadEvent) => {
        if (event.event === 'Started') {
          totalBytes = event.data.contentLength ?? null
          publish()
        } else if (event.event === 'Progress') {
          downloadedBytes += event.data.chunkLength
          publish()
        } else if (event.event === 'Finished') {
          downloadedBytes = totalBytes ?? downloadedBytes
          publish()
        }
      })
    })
    .catch((err: unknown) => {
      console.warn('launch update check failed', err)
      if (startedDownload) {
        publishStoredUpdate({
          status: 'error',
          nextVersion: null,
          notes: [],
          checkedAt: Date.now(),
          downloadedBytes: 0,
          totalBytes: null,
          error: err instanceof Error ? err.message : 'Could not install the update. Try again in a moment.',
        })
      }
    })
}

/**
 * Desktop in-app updater controller: Tauri signed updater, real chunk progress, 4 h periodic background checks,
 * in-game hold (`inGame`), shared main ↔ tray `localStorage` sync, and `?upd=` browser fakes outside Tauri.
 */
export function useDesktopUpdater(inGame: boolean): DesktopUpdater {
  const devInit = useRef(isTauri() ? null : initialDevState())
  const [state, setState] = useState<AppUpdateState>(() =>
    isTauri()
      ? fromSnapshot(pkg.version, readStoredUpdate(localStorage))
      : (devInit.current?.state ?? fromSnapshot(pkg.version, null)),
  )
  const [autoCheck, setAutoCheckState] = useState(() => localStorage.getItem(LOCAL_KEYS.autoCheckUpdates) !== '0')
  const foundRef = useRef<Update | null>(null)
  const simTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const stateRef = useRef(state)
  stateRef.current = state

  const commit = useCallback((updater: (prev: AppUpdateState) => AppUpdateState) => {
    setState((prev) => {
      const next = updater(prev)
      if (isTauri()) writeStoredUpdate(localStorage, toUpdateSnapshot(next))
      return next
    })
  }, [])

  // Read exact bundled Tauri version and sync with updates from the launch check or tray window.
  useEffect(() => {
    if (!isTauri()) return
    getVersion().then(
      (v) => setState((prev) => (prev.currentVersion === v ? prev : { ...prev, currentVersion: v })),
      () => {},
    )
    const syncFromStorage = () => {
      const snap = readStoredUpdate(localStorage)
      if (!snap) return
      setState((prev) => fromSnapshot(prev.currentVersion, snap))
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key !== UPDATER_STORAGE_KEY) return
      syncFromStorage()
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener(UPDATER_SYNC_EVENT, syncFromStorage)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener(UPDATER_SYNC_EVENT, syncFromStorage)
    }
  }, [])

  useEffect(
    () => () => {
      if (simTimerRef.current) clearInterval(simTimerRef.current)
    },
    [],
  )

  const setAutoCheck = useCallback((on: boolean) => {
    localStorage.setItem(LOCAL_KEYS.autoCheckUpdates, on ? '1' : '0')
    setAutoCheckState(on)
  }, [])

  const runCheck = useCallback(
    (background = false) => {
      const cur = stateRef.current.status
      if (cur === 'checking' || cur === 'downloading') return
      if (background && cur === 'available') return

      if (!isTauri()) {
        if (simTimerRef.current) clearInterval(simTimerRef.current)
        commit((p) => ({ ...p, status: 'checking', error: null }))
        setTimeout(() => {
          const next = nextPatchVersion(stateRef.current.currentVersion)
          commit((p) => ({
            ...p,
            status: 'available',
            nextVersion: next,
            notes: DEMO_NOTES,
            releaseUrl: releaseUrlFor(next),
            checkedAt: Date.now(),
            error: null,
          }))
        }, 800)
        return
      }

      if (!background) commit((p) => ({ ...p, status: 'checking', error: null }))
      check().then(
        (update) => {
          foundRef.current = update
          const checkedAt = Date.now()
          if (!update) {
            commit((p) => ({
              ...p,
              status: 'latest',
              nextVersion: null,
              notes: [],
              releaseUrl: null,
              checkedAt,
              downloadedBytes: 0,
              totalBytes: null,
              error: null,
            }))
            return
          }
          commit((p) => ({
            ...p,
            status: 'available',
            nextVersion: update.version,
            notes: parseReleaseNotes(update.body),
            releaseUrl: releaseUrlFor(update.version),
            checkedAt,
            downloadedBytes: 0,
            totalBytes: null,
            error: null,
          }))
        },
        (err: unknown) => {
          console.warn('update check failed', err)
          if (background) return
          const msg = err instanceof Error ? err.message : ''
          commit((p) => ({
            ...p,
            status: 'error',
            checkedAt: Date.now(),
            error: msg || `Could not reach GitHub Releases. Installed v${p.currentVersion} still works.`,
          }))
        },
      )
    },
    [commit],
  )

  const runInstall = useCallback(() => {
    if (stateRef.current.status === 'downloading') return

    if (!isTauri()) {
      if (simTimerRef.current) clearInterval(simTimerRef.current)
      let downloaded = Math.round(DEMO_TOTAL_BYTES * 0.1)
      commit((p) => ({
        ...p,
        status: 'downloading',
        downloadedBytes: downloaded,
        totalBytes: DEMO_TOTAL_BYTES,
        error: null,
      }))
      simTimerRef.current = setInterval(() => {
        downloaded = Math.min(DEMO_TOTAL_BYTES, downloaded + Math.round(DEMO_TOTAL_BYTES * 0.18))
        if (downloaded >= DEMO_TOTAL_BYTES) {
          if (simTimerRef.current) clearInterval(simTimerRef.current)
          simTimerRef.current = null
          commit((p) => ({
            ...p,
            status: 'latest',
            currentVersion: p.nextVersion ?? p.currentVersion,
            nextVersion: null,
            notes: [],
            releaseUrl: null,
            downloadedBytes: 0,
            totalBytes: null,
            checkedAt: Date.now(),
          }))
          return
        }
        commit((p) => ({ ...p, status: 'downloading', downloadedBytes: downloaded, totalBytes: DEMO_TOTAL_BYTES }))
      }, 260)
      return
    }

    const apply = (update: Update) => {
      let total: number | null = null
      let downloaded = 0
      commit((p) => ({ ...p, status: 'downloading', downloadedBytes: 0, totalBytes: null, error: null }))
      // The passive NSIS installer closes and restarts the app once finished.
      update
        .downloadAndInstall((event: DownloadEvent) => {
          if (event.event === 'Started') {
            total = event.data.contentLength ?? null
            commit((p) => ({ ...p, status: 'downloading', downloadedBytes: downloaded, totalBytes: total }))
          } else if (event.event === 'Progress') {
            downloaded += event.data.chunkLength
            commit((p) => ({ ...p, status: 'downloading', downloadedBytes: downloaded, totalBytes: total }))
          } else if (event.event === 'Finished') {
            downloaded = total ?? downloaded
            commit((p) => ({ ...p, status: 'downloading', downloadedBytes: downloaded, totalBytes: total }))
          }
        })
        .catch((err: unknown) => {
          console.warn('update install failed', err)
          commit((p) => ({
            ...p,
            status: 'error',
            error: err instanceof Error ? err.message : 'Could not install the update. Try again in a moment.',
          }))
        })
    }

    if (foundRef.current) {
      apply(foundRef.current)
      return
    }
    // Update was discovered by the tray window: re-fetch the handle before downloading.
    commit((p) => ({ ...p, status: 'checking', error: null }))
    check().then(
      (update) => {
        foundRef.current = update
        if (update) apply(update)
        else commit((p) => ({ ...p, status: 'latest', nextVersion: null, notes: [], checkedAt: Date.now() }))
      },
      (err: unknown) => {
        console.warn('update re-check failed', err)
        commit((p) => ({
          ...p,
          status: 'error',
          error: err instanceof Error ? err.message : 'Could not reach GitHub Releases.',
        }))
      },
    )
  }, [commit])

  // Periodic 4h background checks while open (SPEC §3.2 Auto-update; approved 6A).
  useEffect(() => {
    if (!isTauri() || !autoCheck) return
    const timer = setInterval(() => runCheck(true), UPDATE_CHECK_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [autoCheck, runCheck])

  return {
    state,
    inGame: inGame || (devInit.current?.forceHeld ?? false),
    autoCheck,
    setAutoCheck,
    check: () => runCheck(false),
    install: runInstall,
  }
}
