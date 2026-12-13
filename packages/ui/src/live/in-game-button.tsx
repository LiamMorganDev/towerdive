import type { LiveResponse, Platform, RiotId } from '@towerdive/shared'
import { useEffect, useState } from 'react'
import { Button } from '../components/button.tsx'
import { liveHref } from '../lib/my-account.ts'
import { AppLink, type Navigate } from '../tiers/parts.tsx'
import { useGameClock } from './parts.tsx'

export type LoadLiveStatus = (p: { platform: Platform; riotId: RiotId }) => Promise<LiveResponse | null>

const POLL_MS = 2000
const MAX_POLLS = 15

/** Checks once on profile view (the api caches it 60 s); polls only while the worker is still checking. */
export function useLiveStatus(platform: Platform, riotId: RiotId, load: LoadLiveStatus | undefined) {
  const [res, setRes] = useState<LiveResponse | null>(null)
  const { gameName, tagLine } = riotId
  useEffect(() => {
    if (!load) return
    let stop = false
    let polls = 0
    let t: ReturnType<typeof setTimeout> | undefined
    const run = () =>
      load({ platform, riotId: { gameName, tagLine } }).then((r) => {
        if (stop) return
        setRes(r)
        if (r?.state === 'queued' && ++polls < MAX_POLLS) t = setTimeout(run, POLL_MS)
      })
    run()
    return () => {
      stop = true
      clearTimeout(t)
    }
  }, [platform, gameName, tagLine, load])
  return res
}

/**
 * Profile header: "In game · Ahri · 14:32" (primary) while the player is in a game, else a plain "Live game" link
 * whose page checks again. Both open the live game page.
 */
export function InGameButton({
  platform,
  riotId,
  load,
  onNavigate,
  onInGame,
}: {
  platform: Platform
  riotId: RiotId
  load?: LoadLiveStatus | undefined
  onNavigate?: Navigate | undefined
  /** Tells the header to step its Refresh button down to outline. */
  onInGame?: ((on: boolean) => void) | undefined
}) {
  const res = useLiveStatus(platform, riotId, load)
  const live = res?.state === 'ready' && res.live?.inGame ? res.live : null
  const time = useGameClock(live?.startedAt)
  const inGame = !!live
  useEffect(() => onInGame?.(inGame), [inGame, onInGame])
  const href = liveHref(platform, riotId)
  if (!live)
    return (
      <Button asChild variant="outline" size="sm">
        <AppLink href={href} onNavigate={onNavigate}>
          Live game
        </AppLink>
      </Button>
    )
  return (
    <Button asChild size="sm">
      <AppLink href={href} onNavigate={onNavigate} aria-label={`In game as ${live.championName}: open the live game`}>
        In game · {live.championName}
        {time && ` · ${time}`}
      </AppLink>
    </Button>
  )
}
