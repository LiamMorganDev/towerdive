/** Pure types, formatting and state derivations for the desktop in-app updater (SPEC §3.2 Auto-update). */

export type UpdateStatus = 'idle' | 'checking' | 'latest' | 'available' | 'downloading' | 'error'
export type EffectiveUpdateStatus = UpdateStatus | 'held'

export type AppUpdateState = {
  currentVersion: string
  status: UpdateStatus
  nextVersion: string | null
  notes: string[]
  releaseUrl: string | null
  checkedAt: number | null
  downloadedBytes: number
  totalBytes: number | null
  error: string | null
}

/** Updater controls exposed by the desktop shell through `DesktopNav.updater` (absent on web). */
export type DesktopUpdater = {
  state: AppUpdateState
  /** True while League is in game (`InProgress`): available updates hold their prompt until post-game. */
  inGame: boolean
  /** Device-only setting: periodic background checks every 4 h (on by default). */
  autoCheck: boolean
  setAutoCheck: (on: boolean) => void
  check: () => void
  install: () => void
}

/** Snapshot persisted to `localStorage` so main window and tray menu stay in sync. */
export type StoredUpdateSnapshot = {
  status: UpdateStatus
  nextVersion: string | null
  notes: string[]
  checkedAt: number | null
  downloadedBytes: number
  totalBytes: number | null
  error: string | null
}

export const RELEASES_URL = 'https://github.com/LiamMorganDev/towerdive/releases'
export const UPDATE_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000
export const UPDATER_STORAGE_KEY = 'towerdive.updater'

export const releaseUrlFor = (version: string | null): string =>
  version ? `${RELEASES_URL}/tag/desktop-v${version.replace(/^v/i, '')}` : RELEASES_URL

/** Extracts up to `max` short bullet lines from a GitHub Release body (plain text, markdown stripped). */
export function parseReleaseNotes(body: string | null | undefined, max = 4): string[] {
  if (!body) return []
  const out: string[] = []
  for (const raw of body.split(/\r?\n/)) {
    const trimmed = raw.trim()
    if (!trimmed) continue
    if (/^#{1,6}\s/.test(trimmed) || /^[-*_]{3,}$/.test(trimmed)) continue
    const clean = trimmed
      .replace(/^[-*•]\s+/, '')
      .replace(/^\d+[.)]\s+/, '')
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .trim()
    if (clean) out.push(clean)
    if (out.length >= max) break
  }
  return out
}

export function formatMb(bytes: number): string {
  return (Math.max(0, bytes) / (1024 * 1024)).toFixed(1)
}

export function downloadPercent(downloadedBytes: number, totalBytes: number | null): number | null {
  if (!totalBytes || totalBytes <= 0) return null
  return Math.min(100, Math.max(0, Math.round((downloadedBytes / totalBytes) * 100)))
}

export function formatCheckedTime(checkedAt: number | null): string {
  if (checkedAt == null) return 'Not checked yet'
  const d = new Date(checkedAt)
  if (Number.isNaN(d.getTime())) return 'Not checked yet'
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `Checked ${hh}:${mm}`
}

/** An available update holds its prompt while a League match is running (`InProgress`). */
export function effectiveUpdateStatus(state: AppUpdateState, inGame: boolean): EffectiveUpdateStatus {
  return state.status === 'available' && inGame ? 'held' : state.status
}

/** The trigger's version chip: `v0.7.0` (available), `64%` (downloading), `Held`; null when nothing needs you. */
export function updateChip(
  state: AppUpdateState,
  inGame: boolean,
): { kind: 'available' | 'downloading' | 'held'; text: string } | null {
  const kind = effectiveUpdateStatus(state, inGame)
  if (kind === 'available') return { kind, text: state.nextVersion ? `v${state.nextVersion}` : 'Update' }
  if (kind === 'held') return { kind, text: 'Held' }
  if (kind === 'downloading') {
    const pct = downloadPercent(state.downloadedBytes, state.totalBytes)
    return { kind, text: pct !== null ? `${pct}%` : `${formatMb(state.downloadedBytes)} MB` }
  }
  return null
}

/** The update state read out on the trigger (screen readers and the tooltip). */
export function updateLabel(state: AppUpdateState, inGame: boolean): string {
  const kind = effectiveUpdateStatus(state, inGame)
  const ver = `v${state.currentVersion}`
  const next = state.nextVersion ? `v${state.nextVersion}` : 'new version'
  const pct = downloadPercent(state.downloadedBytes, state.totalBytes)
  switch (kind) {
    case 'available':
      return `Update available: ${next}`
    case 'downloading':
      return pct !== null ? `Downloading update: ${pct}%` : 'Downloading update'
    case 'held':
      return `Update ${next} held while in game`
    case 'checking':
      return 'Checking for updates'
    case 'error':
      return `Version ${ver}, update check failed`
    default:
      return `towerdive ${ver}`
  }
}

export function readStoredUpdate(storage: Pick<Storage, 'getItem'> | null): StoredUpdateSnapshot | null {
  if (!storage) return null
  try {
    const raw = storage.getItem(UPDATER_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredUpdateSnapshot> | null
    if (!parsed || typeof parsed !== 'object' || typeof parsed.status !== 'string') return null
    const valid: UpdateStatus[] = ['idle', 'checking', 'latest', 'available', 'downloading', 'error']
    if (!valid.includes(parsed.status as UpdateStatus)) return null
    return {
      status: parsed.status as UpdateStatus,
      nextVersion: typeof parsed.nextVersion === 'string' ? parsed.nextVersion : null,
      notes: Array.isArray(parsed.notes) ? parsed.notes.filter((x): x is string => typeof x === 'string') : [],
      checkedAt: typeof parsed.checkedAt === 'number' ? parsed.checkedAt : null,
      downloadedBytes: typeof parsed.downloadedBytes === 'number' ? parsed.downloadedBytes : 0,
      totalBytes: typeof parsed.totalBytes === 'number' ? parsed.totalBytes : null,
      error: typeof parsed.error === 'string' ? parsed.error : null,
    }
  } catch {
    return null
  }
}

export function writeStoredUpdate(storage: Pick<Storage, 'setItem'> | null, snap: StoredUpdateSnapshot) {
  if (!storage) return
  try {
    storage.setItem(UPDATER_STORAGE_KEY, JSON.stringify(snap))
  } catch {}
}

export function toUpdateSnapshot(state: AppUpdateState): StoredUpdateSnapshot {
  return {
    status: state.status,
    nextVersion: state.nextVersion,
    notes: state.notes,
    checkedAt: state.checkedAt,
    downloadedBytes: state.downloadedBytes,
    totalBytes: state.totalBytes,
    error: state.error,
  }
}

const normVersion = (v: string | null): string | null => (v ? v.trim().replace(/^v/i, '') : null)

/**
 * Cleans stale persisted updater state on a fresh app launch:
 * in-flight `downloading`/`checking` states cannot survive a process restart, and any snapshot
 * targeting the already-running version resolves to `latest` instead of sticking at 100%.
 */
export function sanitizeLaunchUpdate(
  snap: StoredUpdateSnapshot | null,
  currentVersion: string,
): StoredUpdateSnapshot | null {
  if (!snap) return null
  const cur = normVersion(currentVersion)
  const target = normVersion(snap.nextVersion)
  const alreadyInstalled = cur !== null && target !== null && target === cur
  if (
    snap.status === 'downloading' ||
    snap.status === 'checking' ||
    (snap.status === 'available' && alreadyInstalled)
  ) {
    return {
      status: alreadyInstalled ? 'latest' : 'idle',
      nextVersion: null,
      notes: [],
      checkedAt: snap.checkedAt,
      downloadedBytes: 0,
      totalBytes: null,
      error: null,
    }
  }
  return snap
}
