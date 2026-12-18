import { invoke, isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import {
  appPage,
  canGoBack,
  canGoForward,
  copyPageLink,
  type DesktopWindow,
  DesktopWindowContext,
  initialHistoryNav,
  LOCAL_KEYS,
  stepHistoryNav,
  WindowFrame,
  webLink,
} from '@towerdive/ui'
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { logIpc } from './instrument.ts'
import { router } from './routes.tsx'

/** The website the address bar links to (repo-root `.env`; release CI bakes in the public site). */
const WEB_URL = import.meta.env.VITE_WEB_URL ?? 'http://localhost:3001'

/** Typing somewhere: page shortcuts (F5, Ctrl+R, Ctrl+Shift+C, Alt+Home) leave the key alone. */
const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || !!t.closest('input, textarea, select'))

/** Preview helpers outside Tauri (`?win=unfocused` / `?win=max`) for screenshots and browser dev. */
function initialWinParam() {
  if (isTauri()) return { maximized: false, focused: true }
  const q = new URLSearchParams(window.location.search).get('win')
  return { maximized: q === 'max', focused: q !== 'unfocused' }
}

/**
 * Wires the frameless Tauri main window (`decorations: false` in tauri.conf.json) and TanStack Router history into
 * `DesktopWindowContext`, and draws the full-perimeter accent hair-ring (`WindowFrame`).
 */
export function DesktopWindowProvider({ children }: { children: ReactNode }) {
  const [winState, setWinState] = useState(initialWinParam)
  const [nav, setNav] = useState(() => initialHistoryNav(router.history.location.state.__TSR_index ?? 0))
  const [loc, setLoc] = useState(() => ({ path: router.history.location.pathname, href: router.history.location.href }))
  const [addressBar, setAddressBarState] = useState(() => localStorage.getItem(LOCAL_KEYS.addressBar) === '1')
  const [copied, setCopied] = useState(false)
  const copiedTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  // Sync window focus + maximised state with Tauri (or browser focus outside Tauri).
  useEffect(() => {
    if (!isTauri()) {
      const q = new URLSearchParams(window.location.search).get('win')
      if (q === 'unfocused' || q === 'max') return
      const onFocus = () => setWinState((s) => ({ ...s, focused: true }))
      const onBlur = () => setWinState((s) => ({ ...s, focused: false }))
      window.addEventListener('focus', onFocus)
      window.addEventListener('blur', onBlur)
      return () => {
        window.removeEventListener('focus', onFocus)
        window.removeEventListener('blur', onBlur)
      }
    }
    const w = getCurrentWindow()
    let live = true
    const syncMax = () => {
      void w
        .isMaximized()
        .then((maximized) => live && setWinState((s) => (s.maximized === maximized ? s : { ...s, maximized })))
        .catch(() => {})
    }
    syncMax()
    void w
      .isFocused()
      .then((focused) => live && setWinState((s) => (s.focused === focused ? s : { ...s, focused })))
      .catch(() => {})
    const offResize = w.onResized(syncMax)
    const offFocus = w.onFocusChanged(({ payload: focused }) => {
      if (live) setWinState((s) => (s.focused === focused ? s : { ...s, focused }))
    })
    return () => {
      live = false
      void offResize.then((f) => f())
      void offFocus.then((f) => f())
    }
  }, [])

  // Subscribe to TanStack Router history to keep ← / → button disabled states exact, and the address bar's link current.
  useEffect(() => {
    const sync = (idx: number, type: 'PUSH' | 'REPLACE' | 'FORWARD' | 'BACK' | 'GO') =>
      setNav((prev) => stepHistoryNav(prev, idx, type))
    const off = router.history.subscribe(({ location, action }) => {
      sync(location.state.__TSR_index ?? 0, action.type)
      setLoc({ path: location.pathname, href: location.href })
    })
    return off
  }, [])

  const link = webLink(WEB_URL, loc.href)

  const setAddressBar = useCallback((on: boolean) => {
    // This device only (LOCAL_KEYS.addressBar is never synced to the account).
    localStorage.setItem(LOCAL_KEYS.addressBar, on ? '1' : '0')
    setAddressBarState(on)
  }, [])

  // Re-runs the route loaders; never reloads the webview (that would drop app state).
  const reload = useCallback(() => void router.invalidate(), [])

  const goHome = useCallback(() => {
    if (router.history.location.pathname !== '/') void router.navigate({ to: '/' })
  }, [])

  const copyLink = useCallback(() => {
    if (!link) return
    void copyPageLink(link).then((ok) => {
      if (!ok) return
      setCopied(true)
      clearTimeout(copiedTimer.current)
      copiedTimer.current = setTimeout(() => setCopied(false), 1500)
    })
  }, [link])

  const openInBrowser = useCallback(() => {
    if (!link) return
    if (isTauri()) void invoke('auth_open_browser', { url: link }).catch(logIpc('auth_open_browser'))
    else window.open(link, '_blank', 'noopener')
  }, [link])

  const goBack = useCallback(() => {
    if (canGoBack(nav)) router.history.back()
  }, [nav])

  const goForward = useCallback(() => {
    if (canGoForward(nav)) router.history.forward()
  }, [nav])

  // Keyboard shortcuts: Back / Forward (Alt+← / Alt+→); with the address bar on, also Reload (F5, Ctrl+R),
  // Copy link (Ctrl+Shift+C) and Home (Alt+Home). preventDefault stops the webview's hard reload and devtools inspect.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const alt = e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey
      if (alt && e.key === 'ArrowLeft') {
        e.preventDefault()
        goBack()
        return
      }
      if (alt && e.key === 'ArrowRight') {
        e.preventDefault()
        goForward()
        return
      }
      if (!addressBar || isTyping(e.target) || e.metaKey) return
      const plain = !e.altKey && !e.ctrlKey && !e.shiftKey
      const ctrl = e.ctrlKey && !e.altKey
      if ((plain && e.key === 'F5') || (ctrl && !e.shiftKey && e.code === 'KeyR')) {
        e.preventDefault()
        reload()
      } else if (ctrl && e.shiftKey && e.code === 'KeyC') {
        e.preventDefault()
        copyLink()
      } else if (alt && e.key === 'Home') {
        e.preventDefault()
        goHome()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [goBack, goForward, addressBar, reload, copyLink, goHome])

  const minimize = useCallback(() => {
    if (isTauri()) void getCurrentWindow().minimize().catch(logIpc('window_minimize'))
  }, [])

  const toggleMaximize = useCallback(() => {
    if (isTauri()) {
      const w = getCurrentWindow()
      void w
        .toggleMaximize()
        .then(() => w.isMaximized())
        .then((maximized) => setWinState((s) => ({ ...s, maximized })))
        .catch(logIpc('window_maximize'))
    } else {
      setWinState((s) => ({ ...s, maximized: !s.maximized }))
    }
  }, [])

  const close = useCallback(() => {
    // Triggers CloseRequested, which src-tauri/src/tray.rs intercepts to hide to the system tray.
    if (isTauri()) void getCurrentWindow().close().catch(logIpc('window_close'))
  }, [])

  const value = useMemo<DesktopWindow>(
    () => ({
      maximized: winState.maximized,
      focused: winState.focused,
      canGoBack: canGoBack(nav),
      canGoForward: canGoForward(nav),
      goBack,
      goForward,
      minimize,
      toggleMaximize,
      close,
      path: loc.path,
      link,
      appPage: appPage(loc.href),
      addressBar,
      setAddressBar,
      copied,
      reload,
      goHome,
      copyLink,
      openInBrowser,
    }),
    [
      winState.maximized,
      winState.focused,
      nav,
      goBack,
      goForward,
      minimize,
      toggleMaximize,
      close,
      loc,
      link,
      addressBar,
      setAddressBar,
      copied,
      reload,
      goHome,
      copyLink,
      openInBrowser,
    ],
  )

  return (
    <DesktopWindowContext value={value}>
      <WindowFrame />
      {children}
    </DesktopWindowContext>
  )
}
