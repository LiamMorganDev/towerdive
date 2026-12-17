import { isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import {
  type ChampSelectInput,
  type PresenceInput,
  type PresenceState,
  presenceOfPhase,
  presencePuuid,
} from '@towerdive/shared'
import { DesktopNavContext, useAccount, useChampSelectSince } from '@towerdive/ui'
import { use, useEffect, useRef } from 'react'

/** Heartbeat cadence; the api keeps presence 90 s (SPEC §3.1). */
export const PRESENCE_BEAT_MS = 30_000
/** The tray's Quit tells the main window first (tray.tsx), so it can clear presence before the app exits. */
export const QUIT_EVENT = 'tray://quit'

/**
 * Desktop presence (SPEC §3.1): signed in, sends `PUT /me/presence` on every state change and every 30 s (also in the
 * tray); `DELETE` on the tray's Quit (sign-out DELETEs in auth.tsx, before the session goes). Mounted inside the account provider.
 */
export function PresenceBeat({
  put,
  remove,
}: {
  put: (p: PresenceInput) => Promise<unknown>
  remove: () => Promise<unknown>
}) {
  const nav = use(DesktopNavContext)
  const { account } = useAccount()
  const open = nav?.lcu.state === 'connected'
  const state: PresenceState = presenceOfPhase(open ? nav?.lcu.phase : null, open)
  const puuid = account
    ? presencePuuid(open ? (nav?.lcu.account?.puuid ?? null) : null, nav?.lastAccount?.puuid ?? null, account.linked)
    : null
  // `since` = when the mapped state last changed (a fast queue → ready check → queue flip keeps "queue").
  const since = useRef({ state, at: new Date().toISOString() })
  if (since.current.state !== state) since.current = { state, at: new Date().toISOString() }
  const api = useRef({ put, remove })
  api.current = { put, remove }

  useEffect(() => {
    if (!puuid) return
    const beat = () => void api.current.put({ puuid, state, since: since.current.at }).catch(() => {})
    beat()
    const t = setInterval(beat, PRESENCE_BEAT_MS)
    return () => clearInterval(t)
  }, [puuid, state])

  const sent = useRef(false)
  if (puuid) sent.current = true

  // Tray → Quit: clear before the app exits.
  useEffect(() => {
    if (!isTauri()) return
    const off = listen(QUIT_EVENT, () => {
      if (sent.current) void api.current.remove().catch(() => {})
    })
    return () => {
      void off.then((f) => f())
    }
  }, [])
  return null
}

/** Champ select sync: at most one PUT per this long while picks change (plus the presence cadence as a keep-alive). */
export const CHAMP_SELECT_SYNC_MS = 1000

/**
 * Owner-only champ select sync (SPEC §3.1): signed in and in champ select on a linked account, sends
 * `PUT /me/champ-select` on every change (throttled to 1 s) and every 30 s; `detail: null` when it ends, so your web
 * view of it moves on. Linked is enough: this never reaches anyone else, so Status doesn't gate it.
 */
export function ChampSelectSync({ put }: { put: (cs: ChampSelectInput) => Promise<unknown> }) {
  const nav = use(DesktopNavContext)
  const { account } = useAccount()
  const lcu = nav?.lcu
  const inCs = lcu?.state === 'connected' && lcu.phase === 'ChampSelect'
  const since = useChampSelectSince(inCs)
  const clientPuuid = lcu?.state === 'connected' ? (lcu.account?.puuid ?? null) : null
  const puuid = account?.linked.some((l) => l.puuid === clientPuuid) ? clientPuuid : null
  const detail = inCs ? (nav?.champSelect?.detail ?? null) : null
  const api = useRef(put)
  api.current = put
  const last = useRef<{ puuid: string; since: string } | null>(null)
  const sentAt = useRef(0)

  useEffect(() => {
    if (!puuid || !since || !detail) {
      // Ended (or the account changed): clear what we sent so the web view moves on at once.
      const was = last.current
      last.current = null
      if (was) void api.current({ ...was, detail: null }).catch(() => {})
      return
    }
    last.current = { puuid, since }
    const send = () => {
      sentAt.current = Date.now()
      void api.current({ puuid, since, detail }).catch(() => {})
    }
    const wait = Math.max(0, sentAt.current + CHAMP_SELECT_SYNC_MS - Date.now())
    const first = setTimeout(send, wait)
    const keep = setInterval(send, PRESENCE_BEAT_MS)
    return () => {
      clearTimeout(first)
      clearInterval(keep)
    }
  }, [puuid, since, detail])
  return null
}
