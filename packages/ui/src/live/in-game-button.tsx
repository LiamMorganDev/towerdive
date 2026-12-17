import { LIVE_CACHE_MS, LIVE_IDLE_CACHE_MS, type LiveResponse, type Platform, type RiotId } from '@towerdive/shared'
import { useEffect, useState } from 'react'
import { useAccount } from '../account/account-context.tsx'
import { useDesktopNav } from '../client/lcu-status.tsx'
import { isLcuInGame } from '../client/lcu-view.ts'
import { Button } from '../components/button.tsx'
import { liveHref, useMyAccount } from '../lib/my-account.ts'
import { AppLink, type Navigate } from '../tiers/parts.tsx'
import { useGameClock } from './parts.tsx'

export type LoadLiveStatus = (p: { platform: Platform; riotId: RiotId }) => Promise<LiveResponse | null>

const POLL_MS = 2000
const MAX_POLLS = 15
/** In champ select or loading in (the player's desktop says so): ask again this often until the game shows up. */
export const CLIENT_PHASE_POLL_MS = 10_000

type CachedLive = { inGame: boolean; until: number }
const liveCache = new Map<string, CachedLive>()
const liveInFlight = new Map<string, Promise<boolean>>()

const liveKey = (platform: Platform, riotId: RiotId) =>
  `${platform}:${riotId.gameName.toLowerCase()}#${riotId.tagLine.toLowerCase()}`

/** Clears the web navbar's in-memory live-status cache (for tests). */
export function resetLiveStatusCache() {
  liveCache.clear()
  liveInFlight.clear()
}

/**
 * Checks whether a player is in game, caching the result for the server's own TTL (60 s in game, 30 s idle)
 * so navigating across pages doesn't re-hit `/live` on every mount.
 */
export function checkCachedInGame(
  platform: Platform,
  riotId: RiotId,
  load: LoadLiveStatus,
  opts?: { now?: () => number; pollMs?: number },
): Promise<boolean> {
  const now = opts?.now ?? Date.now
  const pollMs = opts?.pollMs ?? POLL_MS
  const key = liveKey(platform, riotId)
  const hit = liveCache.get(key)
  if (hit && now() < hit.until) return Promise.resolve(hit.inGame)
  const pending = liveInFlight.get(key)
  if (pending) return pending
  const run = (async () => {
    try {
      for (let polls = 0; polls <= MAX_POLLS; polls++) {
        const res = await load({ platform, riotId })
        if (!res) return false
        if (res.state === 'queued') {
          if (polls === MAX_POLLS) return false
          await new Promise((r) => setTimeout(r, pollMs))
          continue
        }
        const inGame = res.state === 'ready' && !!res.live?.inGame
        liveCache.set(key, { inGame, until: now() + (inGame ? LIVE_CACHE_MS : LIVE_IDLE_CACHE_MS) })
        return inGame
      }
      return false
    } catch {
      return false
    } finally {
      liveInFlight.delete(key)
    }
  })()
  liveInFlight.set(key, run)
  return run
}

/**
 * True while "me" is in a live game: on desktop from the League client directly (zero API calls);
 * on the web via the cached `/live` status check for the signed-in primary account.
 */
export function useAmIInGame(): boolean {
  const desktop = useDesktopNav()
  const me = useMyAccount()
  const { liveStatus } = useAccount()
  const [webInGame, setWebInGame] = useState(false)
  const platform = me?.platform
  const gameName = me?.riotId.gameName
  const tagLine = me?.riotId.tagLine
  useEffect(() => {
    if (desktop || !platform || !gameName || !tagLine || !liveStatus) {
      setWebInGame(false)
      return
    }
    let stop = false
    void checkCachedInGame(platform, { gameName, tagLine }, liveStatus).then((on) => {
      if (!stop) setWebInGame(on)
    })
    return () => {
      stop = true
    }
  }, [desktop, platform, gameName, tagLine, liveStatus])
  return desktop ? isLcuInGame(desktop.nav.lcu) : webInGame
}

/**
 * Checks once on profile view (the api caches it 60 s); polls while the worker is still checking, and every 10 s while
 * the player is in champ select or loading in, so the button turns to "In game" by itself.
 */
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
        else if (r?.client && !r.live?.inGame) {
          polls = 0
          t = setTimeout(run, CLIENT_PHASE_POLL_MS)
        }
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
  // Not listed by Riot yet, but the player's desktop says champ select / loading in (approved mock 2026-12-17, 1B).
  const phase = !live ? (res?.client ?? null) : null
  const csTime = useGameClock(phase?.state === 'champSelect' ? phase.since : null)
  const inGame = !!live
  useEffect(() => onInGame?.(inGame), [inGame, onInGame])
  const href = liveHref(platform, riotId)
  if (phase) {
    const label = phase.state === 'champSelect' ? `Champ select${csTime ? ` · ${csTime}` : ''}` : 'Game loading'
    return (
      <Button asChild variant="outline" size="sm">
        <AppLink href={href} onNavigate={onNavigate} aria-label={`${label}: open the live game page`}>
          <span
            aria-hidden="true"
            className="size-2 shrink-0 animate-pulse rounded-full bg-live motion-reduce:animate-none"
          />
          {label}
        </AppLink>
      </Button>
    )
  }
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
