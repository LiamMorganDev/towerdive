import { isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { type PresenceInput, type PresenceState, presenceOfPhase, presencePuuid } from '@towerdive/shared'
import { DesktopNavContext, useAccount } from '@towerdive/ui'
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
