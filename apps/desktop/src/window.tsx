import { isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import {
  canGoBack,
  canGoForward,
  type DesktopWindow,
  DesktopWindowContext,
  initialHistoryNav,
  stepHistoryNav,
  WindowFrame,
} from '@towerdive/ui'
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react'
import { router } from './routes.tsx'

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

  // Subscribe to TanStack Router history to keep ← / → button disabled states exact.
  useEffect(() => {
    const sync = (idx: number, type: 'PUSH' | 'REPLACE' | 'FORWARD' | 'BACK' | 'GO') =>
      setNav((prev) => stepHistoryNav(prev, idx, type))
    const off = router.history.subscribe(({ location, action }) => {
      sync(location.state.__TSR_index ?? 0, action.type)
    })
    return off
  }, [])

  const goBack = useCallback(() => {
    if (canGoBack(nav)) router.history.back()
  }, [nav])

  const goForward = useCallback(() => {
    if (canGoForward(nav)) router.history.forward()
  }, [nav])

  // Keyboard shortcuts for Back / Forward (Alt+← / Alt+→).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        goBack()
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        goForward()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [goBack, goForward])

  const minimize = useCallback(() => {
    if (isTauri()) void getCurrentWindow().minimize().catch(console.error)
  }, [])

  const toggleMaximize = useCallback(() => {
    if (isTauri()) {
      const w = getCurrentWindow()
      void w
        .toggleMaximize()
        .then(() => w.isMaximized())
        .then((maximized) => setWinState((s) => ({ ...s, maximized })))
        .catch(console.error)
    } else {
      setWinState((s) => ({ ...s, maximized: !s.maximized }))
    }
  }, [])

  const close = useCallback(() => {
    // Triggers CloseRequested, which src-tauri/src/tray.rs intercepts to hide to the system tray.
    if (isTauri()) void getCurrentWindow().close().catch(console.error)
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
    }),
    [winState.maximized, winState.focused, nav, goBack, goForward, minimize, toggleMaximize, close],
  )

  return (
    <DesktopWindowContext value={value}>
      <WindowFrame />
      {children}
    </DesktopWindowContext>
  )
}
