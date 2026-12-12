import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { type LcuAccount, type LcuStatus, lcuEndOfGameSchema, lcuStatusSchema } from '@towerdive/shared'
import {
  type DesktopNav,
  DesktopNavContext,
  EOG_FIXTURES,
  type EogFixture,
  LOCAL_KEYS,
  nextAutoTheme,
  pushSetting,
  SETTINGS_EVENT,
  useTheme,
} from '@towerdive/ui'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { lastGameLabel, publishGame, useGameSummary } from './game-summary.ts'
import { router } from './routes.tsx'

const AUTO_IMPORT_KEY = LOCAL_KEYS.autoImport
/** On by default: only an explicit '0' turns it off. Also shown in Settings → Desktop. */
const AUTO_OPEN_LIVE_KEY = LOCAL_KEYS.autoOpenLiveGame
/** On by default, like auto-open live game. */
const AUTO_OPEN_SUMMARY_KEY = LOCAL_KEYS.autoOpenGameSummary
/** Off by default: only an explicit '1' turns it on. */
const AUTO_THEME_KEY = LOCAL_KEYS.autoMatchTheme

/**
 * Outside Tauri (plain `vite` in a browser) `?lcu=` fakes the client: off, connecting, connected, champ, ingame, offline, error.
 * In `champ`: `?pick=<champion key>` (default 103 Ahri), `&hover=1` (not locked), `&pos=middle|…` (none = unassigned).
 * `eog-win`, `eog-loss`, `eog-arena`, `eog-remake`: a game just ended (Mayzr#EUW, real games; see EOG_FIXTURES);
 * add `&debrief=pending|failed` to hold the debrief in that state.
 */
const fakeAccount: LcuAccount = {
  gameName: 'Velvetfang',
  tagLine: 'EUW',
  puuid: 'fake',
  platform: 'EUW1',
  summonerId: 1,
  summonerLevel: 312,
  profileIconId: 588,
}
function fakeStatus(): { lcu: LcuStatus; last: LcuAccount | null } {
  const k = new URLSearchParams(window.location.search).get('lcu')
  if (k === 'connecting' || k === 'error') return { lcu: { state: k }, last: null }
  if (k === 'connected') return { lcu: { state: 'connected', account: fakeAccount, phase: 'Lobby' }, last: null }
  if (k === 'ingame') return { lcu: { state: 'connected', account: fakeAccount, phase: 'InProgress' }, last: null }
  if (k && k in EOG_FIXTURES) {
    const f = EOG_FIXTURES[k as EogFixture]
    const account = { ...fakeAccount, ...f.account, puuid: 'fake-mayzr', summonerLevel: 593 }
    return { lcu: { state: 'connected', account, phase: 'EndOfGame' }, last: null }
  }
  if (k === 'champ') {
    const q = new URLSearchParams(window.location.search)
    const champSelect = {
      championId: Number(q.get('pick') ?? 103),
      assignedPosition: q.get('pos'),
      locked: !q.get('hover'),
      spell1Id: 14,
      spell2Id: 4,
      selectedSkinId: 0,
    }
    return { lcu: { state: 'connected', account: fakeAccount, phase: 'ChampSelect', champSelect }, last: null }
  }
  return { lcu: { state: 'notRunning' }, last: k === 'offline' ? fakeAccount : null }
}

const parse = (raw: unknown): LcuStatus | null => {
  const r = lcuStatusSchema.safeParse(raw)
  if (!r.success) console.warn('lcu: unexpected status payload', r.error)
  return r.success ? r.data : null
}

/** League client status from the Tauri LCU link (`lcu_status` + `lcu://status`), plus the local auto-import / auto-open settings. */
export function useLcu(): DesktopNav {
  const [{ lcu, last }, setState] = useState(() =>
    isTauri() ? { lcu: { state: 'notRunning' } as LcuStatus, last: null as LcuAccount | null } : fakeStatus(),
  )
  const [autoImport, setAuto] = useState(() => localStorage.getItem(AUTO_IMPORT_KEY) === '1')
  const [autoOpenLive, setAutoOpen] = useState(() => localStorage.getItem(AUTO_OPEN_LIVE_KEY) !== '0')
  const [autoOpenSummary, setAutoSummary] = useState(() => localStorage.getItem(AUTO_OPEN_SUMMARY_KEY) !== '0')
  const game = useGameSummary()
  const [autoTheme, setAutoThemeState] = useState(() => localStorage.getItem(AUTO_THEME_KEY) === '1')
  const [menuOpen, setMenuOpen] = useState(false)
  // Signed in, the account's value lands in local storage (settings sync): re-read it.
  useEffect(() => {
    const on = () => {
      setAuto(localStorage.getItem(AUTO_IMPORT_KEY) === '1')
      setAutoOpen(localStorage.getItem(AUTO_OPEN_LIVE_KEY) !== '0')
      setAutoSummary(localStorage.getItem(AUTO_OPEN_SUMMARY_KEY) !== '0')
      setAutoThemeState(localStorage.getItem(AUTO_THEME_KEY) === '1')
    }
    window.addEventListener(SETTINGS_EVENT, on)
    return () => window.removeEventListener(SETTINGS_EVENT, on)
  }, [])

  // The end-of-game event carries only the game; the Riot ID comes from the client's account at that moment.
  const account = useRef<LcuAccount | null>(null)
  account.current = lcu.account ?? last
  useEffect(() => {
    if (isTauri()) {
      const off = listen('lcu://end-of-game', (e) => {
        const r = lcuEndOfGameSchema.safeParse(e.payload)
        const a = account.current
        if (!r.success) return console.warn('lcu: unexpected end-of-game payload', r.error)
        if (a)
          publishGame({
            eog: r.data,
            account: { gameName: a.gameName, tagLine: a.tagLine, platform: a.platform, profileIconId: a.profileIconId },
          })
      })
      return () => {
        off.then((f) => f())
      }
    }
    const k = new URLSearchParams(window.location.search).get('lcu')
    if (!k || !(k in EOG_FIXTURES)) return
    // A beat after mount, like a real game ending while the app is open (so the toast / auto-open fires).
    const t = setTimeout(() => publishGame(EOG_FIXTURES[k as EogFixture]), 800)
    return () => clearTimeout(t)
  }, [])

  useEffect(() => {
    if (!isTauri()) return
    // shortcut: the last account lives for this app session only; slice 4 (D10 "me") persists it.
    const apply = (s: LcuStatus | null) => s && setState((p) => ({ lcu: s, last: s.account ?? p.last }))
    let evented = false // an event that lands before the initial fetch resolves is newer: keep it
    const unlisten = listen('lcu://status', (e) => {
      evented = true
      apply(parse(e.payload))
    })
    invoke('lcu_status').then((s) => evented || apply(parse(s)), console.error)
    return () => {
      unlisten.then((f) => f())
    }
  }, [])

  return {
    lcu,
    lastAccount: last,
    autoImport,
    setAutoImport: (on) => {
      localStorage.setItem(AUTO_IMPORT_KEY, on ? '1' : '0')
      setAuto(on)
      pushSetting({ autoImport: on })
    },
    autoOpenLive,
    setAutoOpenLive: (on) => {
      localStorage.setItem(AUTO_OPEN_LIVE_KEY, on ? '1' : '0')
      setAutoOpen(on)
      pushSetting({ autoOpenLiveGame: on })
    },
    autoOpenSummary,
    setAutoOpenSummary: (on) => {
      localStorage.setItem(AUTO_OPEN_SUMMARY_KEY, on ? '1' : '0')
      setAutoSummary(on)
      pushSetting({ autoOpenGameSummary: on })
    },
    lastGame: game.record && {
      label: lastGameLabel(game.record, game.art?.name ?? null),
      open: () => void router.navigate({ to: '/game/summary' }),
    },
    autoTheme,
    setAutoTheme: (on) => {
      localStorage.setItem(AUTO_THEME_KEY, on ? '1' : '0')
      setAutoThemeState(on)
      pushSetting({ autoMatchTheme: on })
    },
    menuOpen,
    setMenuOpen,
    reconnect: () => {
      if (isTauri()) invoke('lcu_reconnect').catch(console.error)
    },
  }
}

/** Feeds the client status to the navbar (TopNav reads it from context; the web has no provider). */
export function LcuProvider({ children }: { children: ReactNode }) {
  const nav = useLcu()
  useAutoTheme(nav)
  return <DesktopNavContext value={nav}>{children}</DesktopNavContext>
}

/** Champion auto-match (setting off by default): champ select pick → its region theme, held until the game ends. */
function useAutoTheme({ lcu, autoTheme }: DesktopNav) {
  const { auto, setAuto } = useTheme()
  const next =
    autoTheme && lcu.state === 'connected' ? nextAutoTheme(auto, lcu.phase, lcu.champSelect?.championId) : null
  useEffect(() => {
    if (next !== auto) setAuto(next)
  }, [next, auto, setAuto])
}
