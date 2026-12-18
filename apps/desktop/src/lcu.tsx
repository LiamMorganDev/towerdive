import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { ddStatic } from '@towerdive/client'
import { type FlashKey, type LcuAccount, type LcuStatus, lcuEndOfGameSchema, lcuStatusSchema } from '@towerdive/shared'
import {
  type DesktopNav,
  DesktopNavContext,
  EOG_FIXTURES,
  type EogFixture,
  type HoverChampion,
  type HoverLists,
  LOCAL_KEYS,
  nextAutoTheme,
  parseHoverLists,
  pushSetting,
  SETTINGS_EVENT,
  showToast,
  useTheme,
} from '@towerdive/ui'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { fetchOwned, isFakeCompanion, isFakeHover, useAutomations, useChampSelect } from './automate.tsx'
import { lastGameLabel, publishGame, useGameSummary } from './game-summary.ts'
import { logIpc } from './instrument.ts'
import { router } from './routes.tsx'
import { useDesktopUpdater } from './updater.ts'

const AUTO_IMPORT_KEY = LOCAL_KEYS.autoImport
/** On by default: only an explicit '0' turns it off. Also shown in Settings → Automations. */
const AUTO_OPEN_LIVE_KEY = LOCAL_KEYS.autoOpenLiveGame
/** On by default, like auto-open live game. */
const AUTO_OPEN_SUMMARY_KEY = LOCAL_KEYS.autoOpenGameSummary
/** On by default, like auto-open live game. */
const AUTO_OPEN_CS_KEY = LOCAL_KEYS.autoOpenChampSelect
/** Off by default: only an explicit '1' turns it on. */
const AUTO_THEME_KEY = LOCAL_KEYS.autoMatchTheme

const readFlashKey = (): FlashKey => {
  const v = localStorage.getItem(LOCAL_KEYS.flashKey)
  return v === 'D' || v === 'F' ? v : 'current'
}

/** Off-by-default local settings (never synced). Quiet in game is on unless an explicit '0'. */
const flag = (k: string) => localStorage.getItem(k) === '1'

/**
 * Outside Tauri (plain `vite` in a browser) `?lcu=` fakes the client: off, connecting, connected, champ, ingame, offline, error.
 * Automations (turn each on in the League menu first): `ready` (ready check), `requeue` (a ranked win ended, you lead
 * the lobby), `hover-pick` / `hover-banned` (Mid pick in planning, first pick free / banned), `hover-ban` (Mid ban turn,
 * an ally hovers your first ban), `quiet` (in game with two toasts held, the game ends after 6 s).
 * Champ select companion (`/champ-select`): `cs-plan` `cs-ban` `cs-pick` `cs-locked` `cs-final` `cs-aram`, with
 * `&data=loading|nobuild|down|none` (your games still loading, no towerdive build, stats api down, no stored games).
 * In `champ`: `?pick=<champion key>` (default 103 Ahri), `&hover=1` (not locked), `&pos=middle|…` (none = unassigned).
 * `eog-win`, `eog-loss`, `eog-arena`, `eog-remake`, `eog-promo`, `eog-demo`: a game just ended (Mayzr#EUW, real games; see EOG_FIXTURES);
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
  if (k === 'ingame' || k === 'quiet')
    return { lcu: { state: 'connected', account: fakeAccount, phase: 'InProgress' }, last: null }
  if (k === 'ready') return { lcu: { state: 'connected', account: fakeAccount, phase: 'ReadyCheck' }, last: null }
  if (isFakeHover(k) || isFakeCompanion(k)) {
    const champSelect = {
      championId: 0,
      assignedPosition: 'middle',
      locked: false,
      spell1Id: 14,
      spell2Id: 4,
      selectedSkinId: 0,
    }
    return { lcu: { state: 'connected', account: fakeAccount, phase: 'ChampSelect', champSelect }, last: null }
  }
  const eogKey = k === 'requeue' ? 'eog-win' : k
  if (eogKey && eogKey in EOG_FIXTURES) {
    const f = EOG_FIXTURES[eogKey as EogFixture]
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
  const [flashKey, setFlashKeyState] = useState(readFlashKey)
  const [autoOpenLive, setAutoOpen] = useState(() => localStorage.getItem(AUTO_OPEN_LIVE_KEY) !== '0')
  const [autoOpenSummary, setAutoSummary] = useState(() => localStorage.getItem(AUTO_OPEN_SUMMARY_KEY) !== '0')
  const [autoOpenChampSelect, setAutoCs] = useState(() => localStorage.getItem(AUTO_OPEN_CS_KEY) !== '0')
  const game = useGameSummary()
  const [autoTheme, setAutoThemeState] = useState(() => localStorage.getItem(AUTO_THEME_KEY) === '1')
  const [menuOpen, setMenuOpen] = useState(false)
  const [autoAccept, setAutoAcceptState] = useState(() => flag(LOCAL_KEYS.autoAccept))
  const [autoRequeue, setAutoRequeueState] = useState(() => flag(LOCAL_KEYS.autoRequeue))
  const [autoHover, setAutoHoverState] = useState(() => flag(LOCAL_KEYS.autoHover))
  const [quiet, setQuietState] = useState(() => localStorage.getItem(LOCAL_KEYS.quietInGame) !== '0')
  const [skillOverlay, setSkillOverlayState] = useState(() => flag(LOCAL_KEYS.skillOverlay))
  const [hoverLists, setHoverListsState] = useState(() => parseHoverLists(localStorage.getItem(LOCAL_KEYS.hoverLists)))
  const updater = useDesktopUpdater(lcu.state === 'connected' && lcu.phase === 'InProgress')
  const [champions, setChampions] = useState<HoverChampion[] | null>(null)
  useEffect(() => {
    ddStatic()
      .then((dd) =>
        setChampions(
          dd.champions
            .map((c) => ({ key: Number(c.key), id: c.id, name: c.name }))
            .sort((a, b) => a.name.localeCompare(b.name)),
        ),
      )
      .catch(console.error)
  }, [])
  // Owned champions, per signed-in client account (again on each champ select: a new buy shows). Unknown → null.
  const [owned, setOwned] = useState<Set<number> | null>(null)
  const ownedFor =
    lcu.state === 'connected' && lcu.account ? `${lcu.account.puuid}:${lcu.phase === 'ChampSelect'}` : null
  const haveChamps = !!champions
  // biome-ignore lint/correctness/useExhaustiveDependencies: refetch per account / champ select; fakes need the list
  useEffect(() => {
    if (!ownedFor) return setOwned(null)
    if (!isTauri() && !haveChamps) return
    let live = true
    fetchOwned(champions?.map((c) => c.key) ?? []).then((o) => live && setOwned(o))
    return () => {
      live = false
    }
  }, [ownedFor, haveChamps])
  const local = (k: string, set: (on: boolean) => void) => (on: boolean) => {
    localStorage.setItem(k, on ? '1' : '0')
    set(on)
  }
  // Signed in, the account's value lands in local storage (settings sync): re-read it.
  useEffect(() => {
    const on = () => {
      setAuto(localStorage.getItem(AUTO_IMPORT_KEY) === '1')
      setFlashKeyState(readFlashKey())
      setAutoOpen(localStorage.getItem(AUTO_OPEN_LIVE_KEY) !== '0')
      setAutoSummary(localStorage.getItem(AUTO_OPEN_SUMMARY_KEY) !== '0')
      setAutoCs(localStorage.getItem(AUTO_OPEN_CS_KEY) !== '0')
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
    const q = new URLSearchParams(window.location.search).get('lcu')
    if (q === 'quiet') {
      // Two toasts arrive mid-game (held), then the game ends and they show.
      const a = setTimeout(() => {
        showToast({
          id: 'fake-held-1',
          title: 'Linked Velvetfang#EUW to your account',
          meta: 'It shows as you on towerdive',
          actions: [{ label: 'Undo', onClick: () => {} }],
        })
        showToast({
          id: 'fake-held-2',
          title: 'Update ready · towerdive 0.1.2',
          meta: 'Installs next time you open towerdive',
        })
      }, 500)
      const b = setTimeout(() => setState((p) => ({ ...p, lcu: { ...p.lcu, phase: 'EndOfGame' } })), 6000)
      return () => {
        clearTimeout(a)
        clearTimeout(b)
      }
    }
    const k = q === 'requeue' ? 'eog-win' : q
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
    invoke('lcu_status').then((s) => evented || apply(parse(s)), logIpc('lcu_status'))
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
    flashKey,
    setFlashKey: (k) => {
      localStorage.setItem(LOCAL_KEYS.flashKey, k)
      setFlashKeyState(k)
      pushSetting({ flashKey: k })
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
    autoOpenChampSelect,
    setAutoOpenChampSelect: (on) => {
      localStorage.setItem(AUTO_OPEN_CS_KEY, on ? '1' : '0')
      setAutoCs(on)
      pushSetting({ autoOpenChampSelect: on })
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
    autoAccept,
    setAutoAccept: local(LOCAL_KEYS.autoAccept, setAutoAcceptState),
    autoRequeue,
    setAutoRequeue: local(LOCAL_KEYS.autoRequeue, setAutoRequeueState),
    autoHover,
    setAutoHover: local(LOCAL_KEYS.autoHover, setAutoHoverState),
    quiet,
    setQuiet: local(LOCAL_KEYS.quietInGame, setQuietState),
    skillOverlay,
    setSkillOverlay: local(LOCAL_KEYS.skillOverlay, setSkillOverlayState),
    hoverLists,
    setHoverLists: (l: HoverLists) => {
      localStorage.setItem(LOCAL_KEYS.hoverLists, JSON.stringify(l))
      setHoverListsState(l)
    },
    champions,
    owned,
    menuOpen,
    setMenuOpen,
    updater,
    reconnect: () => {
      if (isTauri()) invoke('lcu_reconnect').catch(logIpc('lcu_reconnect'))
    },
  }
}

/** Feeds the client status to the navbar (TopNav reads it from context; the web has no provider). */
export function LcuProvider({ children }: { children: ReactNode }) {
  const nav = useLcu()
  useAutoTheme(nav)
  const champSelect = useChampSelect(nav)
  useAutomations(nav, champSelect)
  return <DesktopNavContext value={{ ...nav, champSelect }}>{children}</DesktopNavContext>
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
