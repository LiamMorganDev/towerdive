import { getVersion } from '@tauri-apps/api/app'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { check, type Update } from '@tauri-apps/plugin-updater'
import type { createClient } from '@towerdive/client'
import {
  meParam,
  profileHref,
  setDdragonVersion,
  type TrayAccount,
  TrayMenu,
  type TrayUpdate,
  useMe,
} from '@towerdive/ui'
import { useEffect, useRef, useState } from 'react'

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

/** The `tray` window's whole page: the menu at the bottom-right of a transparent window. */
export function TrayApp() {
  const [stored, setStored] = useState(readStored)
  const [shown, setShown] = useState(0)
  const [version, setVersion] = useState('')
  const [update, setUpdate] = useState<TrayUpdate>('idle')
  const found = useRef<Update | null>(null)

  useEffect(() => {
    for (const el of [document.documentElement, document.body]) el.style.background = 'transparent'
    getVersion().then(setVersion, () => {})
    const onStorage = (e: StorageEvent) => e.key === TRAY_KEY && setStored(readStored())
    window.addEventListener('storage', onStorage)
    const off = listen('tray://shown', () => {
      setStored(readStored())
      setShown((n) => n + 1)
      // A finished check's result goes on reopen; a found update stays offered.
      setUpdate((u) => (u === 'latest' || u === 'error' ? 'idle' : u))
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
    check().then(
      (u) => {
        found.current = u
        setUpdate(u ? { version: u.version } : 'latest')
      },
      (err: unknown) => {
        console.warn('update check failed', err)
        setUpdate('error')
      },
    )
  }
  const onInstall = () => {
    const u = found.current
    if (!u) return
    setUpdate('installing')
    // The passive NSIS installer closes and restarts the app.
    u.downloadAndInstall().catch((err: unknown) => {
      console.warn('update install failed', err)
      setUpdate('error')
    })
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
        onQuit={() => act('quit')}
        onClose={() => act('close')}
      />
    </div>
  )
}
