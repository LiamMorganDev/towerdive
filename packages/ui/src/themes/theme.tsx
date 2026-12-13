import { createContext, type ReactNode, use, useCallback, useMemo, useRef, useState } from 'react'
import { pushSetting } from '../settings/sync.ts'
import { DEFAULT_THEME, parseThemeId, type ThemeId } from './registry.ts'

/**
 * Where the chosen theme is kept. Signed out: a cookie on the web (the server reads it, so the first paint is
 * already themed) and localStorage in the desktop app. Signed in, a save is also pushed to the account
 * (settings/sync.ts) and the account's theme is applied on load; nothing else reads or writes the theme.
 */
export type ThemeBackend = { load: () => ThemeId | null; save: (id: ThemeId) => void }

export const THEME_KEY = 'towerdive.theme'
const YEAR = 60 * 60 * 24 * 365

export const cookieThemeBackend: ThemeBackend = {
  load: () => {
    const m = document.cookie.match(new RegExp(`(?:^|; )${THEME_KEY.replace('.', '\\.')}=([^;]*)`))
    return m ? parseThemeId(decodeURIComponent(m[1] ?? '')) : null
  },
  save: (id) => {
    document.cookie = `${THEME_KEY}=${id}; path=/; max-age=${YEAR}; samesite=lax`
  },
}

export const localThemeBackend: ThemeBackend = {
  load: () => {
    try {
      const v = localStorage.getItem(THEME_KEY)
      return v === null ? null : parseThemeId(v)
    } catch {
      return null
    }
  },
  save: (id) => {
    try {
      localStorage.setItem(THEME_KEY, id)
    } catch {
      // Storage blocked: the theme still applies for this session.
    }
  },
}

const FADE_MS = 220

/** Paints `id` on <html>; colours crossfade for 200ms (instant under reduced motion, see styles.css). */
function paint(id: ThemeId) {
  const html = document.documentElement
  if (html.dataset.theme === id) return
  html.dataset.themeFading = ''
  html.dataset.theme = id
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', getComputedStyle(html).getPropertyValue('--fc-ground').trim())
  clearTimeout(fadeTimer)
  fadeTimer = setTimeout(() => delete html.dataset.themeFading, FADE_MS)
}
let fadeTimer: ReturnType<typeof setTimeout> | undefined

/**
 * The theme layers, top wins: `visit` (a profile's theme while it's open) > `auto` (desktop champion match) > the saved
 * theme. Clearing a layer shows the one below again.
 */
export function themeLayers(initial: ThemeId) {
  const l: { saved: ThemeId; auto: ThemeId | null; visit: ThemeId | null } = { saved: initial, auto: null, visit: null }
  return {
    l,
    shown: (): ThemeId => l.visit ?? l.auto ?? l.saved,
  }
}

type ThemeCtx = {
  /** The saved theme. */
  theme: ThemeId
  /** Save and apply a theme. */
  setTheme: (id: ThemeId) => void
  /** Show a theme without saving it (picker hover/focus); `null` goes back to the shown one. */
  preview: (id: ThemeId | null) => void
  /** Desktop champion auto-match: painted over the saved theme while set, never saved. */
  auto: ThemeId | null
  setAuto: (id: ThemeId | null) => void
  /** A visited profile's theme: painted over everything while set (the profile page clears it on leave), never saved. */
  setVisit: (id: ThemeId | null) => void
}

const ThemeContext = createContext<ThemeCtx | null>(null)

/** Holds the theme for the app. `initial` is what the server/shell already painted on <html>. */
export function ThemeProvider({
  initial,
  backend,
  children,
}: {
  initial: ThemeId
  backend: ThemeBackend
  children: ReactNode
}) {
  const [theme, setState] = useState(initial)
  // The callbacks stay one function each for the app's life, so effects can depend on them; they read the layers here.
  const layers = useRef(themeLayers(initial)).current
  const [auto, setAutoState] = useState<ThemeId | null>(null)
  const setTheme = useCallback(
    (id: ThemeId) => {
      layers.l.saved = id
      setState(id)
      backend.save(id)
      pushSetting({ theme: id })
      // A pick shows at once (even over auto-match, as before); only a visited profile's theme stays on top.
      paint(layers.l.visit ?? id)
    },
    [backend, layers],
  )
  const preview = useCallback((id: ThemeId | null) => paint(id ?? layers.shown()), [layers])
  const setAuto = useCallback(
    (id: ThemeId | null) => {
      layers.l.auto = id
      setAutoState(id)
      paint(layers.shown())
    },
    [layers],
  )
  const setVisit = useCallback(
    (id: ThemeId | null) => {
      layers.l.visit = id
      paint(layers.shown())
    },
    [layers],
  )
  const value = useMemo(
    () => ({ theme, setTheme, preview, auto, setAuto, setVisit }),
    [theme, setTheme, preview, auto, setAuto, setVisit],
  )
  return <ThemeContext value={value}>{children}</ThemeContext>
}

/** The theme API; outside a provider it reads as the default and changes nothing. */
export function useTheme(): ThemeCtx {
  return (
    use(ThemeContext) ?? {
      theme: DEFAULT_THEME,
      setTheme: () => {},
      preview: () => {},
      auto: null,
      setAuto: () => {},
      setVisit: () => {},
    }
  )
}
