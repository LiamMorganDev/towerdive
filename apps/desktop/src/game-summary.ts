import type { Client } from '@towerdive/client'
import { type Platform, platformBySlug } from '@towerdive/shared'
import {
  type CardArt,
  type DebriefState,
  type GameSummaryRecord,
  LAST_GAME_KEY,
  lpReportOf,
  matchIdOf,
  queueName,
  summaryKind,
} from '@towerdive/ui'
import { useEffect, useSyncExternalStore } from 'react'

/**
 * The last game's summary (SPEC §3.2): the LCU record (kept in `towerdive:lastGameSummary`), its card art, and the
 * debrief's server data. One module store, so the route, the auto-open hook and the League popover share it.
 */
type State = {
  record: GameSummaryRecord | null
  art: CardArt | null
  debrief: DebriefState
  /** Bumps on each new game (not on reloads or the LP re-send): the auto-open / toast signal. */
  ended: number
}

const load = (): GameSummaryRecord | null => {
  try {
    const r = JSON.parse(localStorage.getItem(LAST_GAME_KEY) ?? 'null') as GameSummaryRecord | null
    return r?.eog && r.account ? r : null
  } catch {
    return null
  }
}

let state: State = { record: load(), art: null, debrief: { status: 'pending' }, ended: 0 }
const listeners = new Set<() => void>()
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch }
  for (const l of listeners) l()
}

export function useGameSummary(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}

/**
 * A game ended (LCU `lcu://end-of-game` or a `?lcu=eog-*` fixture). Remakes and custom games are dropped. The same game
 * sent again (with the LP change) only updates the record.
 */
export function publishGame(record: GameSummaryRecord) {
  if (summaryKind(record.eog) === 'skip') return
  const same = state.record?.eog.gameId === record.eog.gameId
  try {
    localStorage.setItem(LAST_GAME_KEY, JSON.stringify(record))
  } catch {}
  set(same ? { record } : { record, art: null, debrief: { status: 'pending' }, ended: state.ended + 1 })
}

/** "Win · Sion · 2h ago"-style popover line. */
export const lastGameLabel = (r: GameSummaryRecord, champion: string | null) =>
  `${r.eog.win ? 'Win' : 'Loss'}${champion ? ` · ${champion}` : ''} · ${queueName(r.eog)}`

const slugOf = (p: Platform) =>
  (Object.entries(platformBySlug) as [string, Platform][]).find(([, x]) => x === p)?.[0] ?? null

/** Riot's API posts a match a minute or few after the game; back off between looks, give up after ~5 min. */
const POLL_S = [0, 15, 30, 60, 60, 60, 60]
const REFRESH_COOLDOWN_MS = 2 * 60_000
let lastRefresh = 0
let run = 0

/** Dev: `?debrief=pending|failed` holds the debrief in that state (screens of the mock's states). */
const held = new URLSearchParams(window.location.search).get('debrief')

async function fetchDebrief(api: Client, record: GameSummaryRecord) {
  const id = ++run
  const live = () => id === run && state.record?.eog.gameId === record.eog.gameId
  const retry = () => void fetchDebrief(api, record)
  // Every game refreshes the profile until it lands in its history; only Summoner's Rift games also get a debrief.
  // shortcut: modes excluded at ingest (Arena, Co-op vs AI) never land, so they poll the full ~5 min; skip them if it matters.
  const rift = summaryKind(record.eog) === 'rift'
  set({ debrief: rift ? { status: 'pending' } : { status: 'none', mode: queueName(record.eog) } })
  if (rift && held === 'pending') return
  const matchId = matchIdOf(record)
  const slug = record.account.platform && slugOf(record.account.platform)
  if (!matchId || !slug || (rift && held === 'failed')) {
    if (rift) set({ debrief: { status: 'failed', retry } })
    return
  }
  const player = { platform: slug, riotId: `${record.account.gameName}-${record.account.tagLine}` }
  for (const wait of POLL_S) {
    await new Promise((r) => setTimeout(r, wait * 1000))
    if (!live()) return
    // The refresh pulls Riot's new matches; the match may land after the first one, so ask again past the cooldown.
    if (Date.now() - lastRefresh > REFRESH_COOLDOWN_MS) {
      lastRefresh = Date.now()
      await api.refreshProfile(player).catch(() => false)
    }
    try {
      if (!rift) {
        if ((await api.getProfile(player)).profile?.matches.some((m) => m.id === matchId)) return
        continue
      }
      const [detail, res] = await Promise.all([api.getMatchDetail({ ...player, matchId }), api.getProfile(player)])
      const profile = res.profile
      if (profile?.matches.some((m) => m.id === matchId)) {
        if (live()) set({ debrief: { status: 'ready', profile, detail } })
        return
      }
    } catch {
      // Not stored yet (404) or the api is down: look again after the next wait.
    }
  }
  if (rift && live()) set({ debrief: { status: 'failed', retry } })
}

/** Games whose LP was already reported this run (the LCU re-sends the game once its LP lands). */
const reported = new Set<number>()

/** Mounted once (desktop Root): loads the card art and the debrief for the current record. */
export function useGameSummaryData(api: Client) {
  const { record } = useGameSummary()
  const gameId = record?.eog.gameId
  // Ranked Solo/Flex: report the game's exact LP once it is known (fire-and-forget; the server verifies it).
  const lp = record ? lpReportOf(record) : null
  useEffect(() => {
    if (!lp || reported.has(lp.gameId)) return
    reported.add(lp.gameId)
    void api.reportLp(lp)
  }, [lp, api])
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per game; the LP re-send keeps the same game
  useEffect(() => {
    if (!record) return
    api.getChampionArt(record.eog.championId, record.eog.skinNum).then(
      (art) => state.record?.eog.gameId === gameId && set({ art }),
      () => {},
    )
    void fetchDebrief(api, record)
  }, [gameId, api])
}
