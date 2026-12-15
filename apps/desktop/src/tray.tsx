import { getVersion } from '@tauri-apps/api/app'
import { invoke } from '@tauri-apps/api/core'
import { emitTo, listen } from '@tauri-apps/api/event'
import { check, type DownloadEvent, type Update } from '@tauri-apps/plugin-updater'
import type { createClient } from '@towerdive/client'
import {
  downloadPercent,
  meParam,
  parseReleaseNotes,
  profileHref,
  readStoredUpdate,
  type StoredUpdateSnapshot,
  setDdragonVersion,
  type TrayAccount,
  TrayMenu,
  type TrayUpdate,
  UPDATER_STORAGE_KEY,
  useMe,
  writeStoredUpdate,
} from '@towerdive/ui'
import { useEffect, useRef, useState } from 'react'
import { QUIT_EVENT } from './presence.tsx'

/**
 * System tray menu (src-tauri/src/tray.rs). The `tray` window runs no LCU/account providers (they publish games and
 * would double up), so the main window writes the header's account to localStorage and the tray window reads it.
 */
const TRAY_KEY = 'towerdive.tray'
type Stored = { account: TrayAccount; ddVersion?: string | undefined }

/** Main window: keeps the tray's account current and opens what the tray asked for. */
export function useTrayBridge(api: ReturnType<typeof createClient>, ddVersion: string | undefined) {
  const me = useMe()
  useEffect(() => {
    let stale = false
    if (!me) {
      localStorage.removeItem(TRAY_KEY)
      return
    }
    const write = (extra: Pick<TrayAccount, 'profileIconId' | 'rank'>) => {
      if (stale) return
      const account: TrayAccount = { platform: me.platform, gameName: me.gameName, tagLine: me.tagLine, ...extra }
      localStorage.setItem(TRAY_KEY, JSON.stringify({ account, ddVersion } satisfies Stored))
    }
    write({ profileIconId: null, rank: null })
    const slug = meParam(me)?.split('/')[0] ?? ''
    api
      .getMeSuggestion(slug, me.gameName, me.tagLine)
      .then((s) => s && write({ profileIconId: s.profileIconId, rank: s.rank }))
      .catch(() => {})
    return () => {
      stale = true
    }
  }, [me, api, ddVersion])
}

/** Main window: `tray://open` (home | profile) → navigate there. */
export function useTrayOpen(go: (href: string) => void) {
  const me = useMe()
  const latest = useRef({ go, me })
  latest.current = { go, me }
  useEffect(() => {
    const off = listen<string>('tray://open', (e) => {
      const { go, me } = latest.current
      if (e.payload === 'home') go('/')
      else if (e.payload === 'profile' && me) go(profileHref(me.platform, me))
    })
    return () => {
      off.then((f) => f())
    }
  }, [])
}

const readStored = (): Stored | null => {
  try {
    return JSON.parse(localStorage.getItem(TRAY_KEY) ?? 'null') as Stored | null
  } catch {
    return null
  }
}

const toTrayUpdate = (snap: StoredUpdateSnapshot | null): TrayUpdate => {
  if (!snap || snap.status === 'idle') return 'idle'
  if (snap.status === 'checking') return 'checking'
  if (snap.status === 'latest') return 'latest'
  if (snap.status === 'error') return 'error'
  if (snap.status === 'downloading') return { installing: downloadPercent(snap.downloadedBytes, snap.totalBytes) }
  return snap.nextVersion ? { version: snap.nextVersion } : 'idle'
}

/** The `tray` window's whole page: the menu at the bottom-right of a transparent window. */
export function TrayApp() {
  const [stored, setStored] = useState(readStored)
  const [shown, setShown] = useState(0)
  const [version, setVersion] = useState('')
  const [update, setUpdate] = useState<TrayUpdate>(() => toTrayUpdate(readStoredUpdate(localStorage)))
  const found = useRef<Update | null>(null)

  useEffect(() => {
    for (const el of [document.documentElement, document.body]) el.style.background = 'transparent'
    document.documentElement.dataset.booted = ''
    getVersion().then(setVersion, () => {})
    const onStorage = (e: StorageEvent) => {
      if (e.key === TRAY_KEY) setStored(readStored())
      if (e.key === UPDATER_STORAGE_KEY) setUpdate(toTrayUpdate(readStoredUpdate(localStorage)))
    }
    window.addEventListener('storage', onStorage)
    const off = listen('tray://shown', () => {
      setStored(readStored())
      setShown((n) => n + 1)
      // Sync with the main window; a finished "latest"/"error" resets to idle on reopen while available/downloading stay.
      const synced = toTrayUpdate(readStoredUpdate(localStorage))
      setUpdate(synced === 'latest' || synced === 'error' ? 'idle' : synced)
    })
    return () => {
      window.removeEventListener('storage', onStorage)
      off.then((f) => f())
    }
  }, [])
  setDdragonVersion(stored?.ddVersion)

  const act = (action: 'home' | 'profile' | 'quit' | 'close') => invoke('tray_action', { action })
  const onCheck = () => {
    setUpdate('checking')
    writeStoredUpdate(localStorage, {
      status: 'checking',
      nextVersion: null,
      notes: [],
      checkedAt: readStoredUpdate(localStorage)?.checkedAt ?? null,
      downloadedBytes: 0,
      totalBytes: null,
      error: null,
    })
    check().then(
      (u) => {
        found.current = u
        const checkedAt = Date.now()
        if (u) {
          setUpdate({ version: u.version })
          writeStoredUpdate(localStorage, {
            status: 'available',
            nextVersion: u.version,
            notes: parseReleaseNotes(u.body),
            checkedAt,
            downloadedBytes: 0,
            totalBytes: null,
            error: null,
          })
        } else {
          setUpdate('latest')
          writeStoredUpdate(localStorage, {
            status: 'latest',
            nextVersion: null,
            notes: [],
            checkedAt,
            downloadedBytes: 0,
            totalBytes: null,
            error: null,
          })
        }
      },
      (err: unknown) => {
        console.warn('update check failed', err)
        setUpdate('error')
        writeStoredUpdate(localStorage, {
          status: 'error',
          nextVersion: null,
          notes: [],
          checkedAt: Date.now(),
          downloadedBytes: 0,
          totalBytes: null,
          error: err instanceof Error ? err.message : null,
        })
      },
    )
  }
  const onInstall = () => {
    const run = (u: Update) => {
      const notes = parseReleaseNotes(u.body)
      const checkedAt = Date.now()
      let total: number | null = null
      let downloaded = 0
      const publish = () => {
        setUpdate({ installing: downloadPercent(downloaded, total) })
        writeStoredUpdate(localStorage, {
          status: 'downloading',
          nextVersion: u.version,
          notes,
          checkedAt,
          downloadedBytes: downloaded,
          totalBytes: total,
          error: null,
        })
      }
      publish()
      // The passive NSIS installer closes and restarts the app.
      u.downloadAndInstall((event: DownloadEvent) => {
        if (event.event === 'Started') {
          total = event.data.contentLength ?? null
          publish()
        } else if (event.event === 'Progress') {
          downloaded += event.data.chunkLength
          publish()
        } else if (event.event === 'Finished') {
          downloaded = total ?? downloaded
          publish()
        }
      }).catch((err: unknown) => {
        console.warn('update install failed', err)
        setUpdate('error')
        writeStoredUpdate(localStorage, {
          status: 'error',
          nextVersion: u.version,
          notes,
          checkedAt,
          downloadedBytes: 0,
          totalBytes: null,
          error: err instanceof Error ? err.message : null,
        })
      })
    }
    if (found.current) {
      run(found.current)
      return
    }
    setUpdate('checking')
    check().then(
      (u) => {
        found.current = u
        if (u) run(u)
        else setUpdate('latest')
      },
      (err: unknown) => {
        console.warn('update re-check failed', err)
        setUpdate('error')
      },
    )
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: clicking the transparent margin closes, like outside a menu
    // biome-ignore lint/a11y/useKeyWithClickEvents: Esc closes from the menu itself
    <div className="flex h-dvh items-end justify-end p-2" onClick={(e) => e.target === e.currentTarget && act('close')}>
      <TrayMenu
        key={shown}
        account={stored?.account ?? null}
        version={version}
        update={update}
        onHome={() => act('home')}
        onProfile={() => act('profile')}
        onCheck={onCheck}
        onInstall={onInstall}
        onQuit={() => {
          // Let the main window clear presence first (best effort), then exit.
          void act('close')
          void emitTo('main', QUIT_EVENT).catch(() => {})
          setTimeout(() => void act('quit'), 1200)
        }}
        onClose={() => act('close')}
      />
    </div>
  )
}
