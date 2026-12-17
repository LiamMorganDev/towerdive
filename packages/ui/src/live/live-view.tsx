import { type LiveResponse, platformSlugSchema, type RiotId } from '@towerdive/shared'
import { useCallback, useEffect, useState } from 'react'
import type { Navigate } from '../tiers/parts.tsx'
import { demoLiveGame, type LiveDemoState } from './demo.ts'
import { RECHECK_MS as IDLE_RECHECK_MS, LivePage, type LiveState } from './live-page.tsx'
import type { LiveStatic } from './parts.tsx'

/** "Name-TAG" in the URL; the tag is everything after the last dash. */
function parseSlug(slug: string): RiotId | undefined {
  const i = slug.lastIndexOf('-')
  return i > 0 ? { gameName: slug.slice(0, i), tagLine: slug.slice(i + 1) } : undefined
}
const POLL_MS = 2000
/** Champ select / loading in: ask again this often so the game appears soon after Riot lists it. */
export const PHASE_POLL_MS = 5000
/** A found game queues a refresh of every player's profile (worker): re-check once after they've had time to land. */
export const RECHECK_MS = 2 * 60_000

export type LiveViewProps = {
  /** URL params: region slug ("euw") and "Name-TAG". */
  platform: string
  slug: string
  /** `?state=` preview; the demo player (Nightlane#EUW) is always in a game. */
  demo?: LiveDemoState | undefined
  loadGame: (p: { platform: string; riotId: string }) => Promise<{ res: LiveResponse; art: LiveStatic }>
  loadArt: () => Promise<LiveStatic>
  onNavigate?: Navigate | undefined
}

/** The live game route (web + desktop): asks the api after mount, polls while the worker checks, previews by `demo`. */
export function LiveView({ platform, slug, demo: preview, loadGame, loadArt, onNavigate }: LiveViewProps) {
  const id = parseSlug(slug)
  const valid = !!id && platformSlugSchema.safeParse(platform).success
  const demo = preview ?? (platform === 'euw' && slug.toLowerCase() === 'nightlane-euw' ? 'game' : undefined)
  const [art, setArt] = useState<LiveStatic | null>(null)
  const [live, setLive] = useState<LiveState>({ status: 'loading' })
  const [tick, setTick] = useState(0)
  const check = useCallback(() => setTick((t) => t + 1), [])
  const [demoSince] = useState(() => new Date(Date.now() - 42_000).toISOString())

  // biome-ignore lint/correctness/useExhaustiveDependencies: `tick` re-runs the check (Refresh, Check again, re-check)
  useEffect(() => {
    if (!valid) return
    let stop = false
    let t: ReturnType<typeof setTimeout> | undefined
    if (demo) {
      loadArt().then(
        (a) => stop || setArt(a),
        () => undefined,
      )
    } else {
      let rechecked = false
      // Came through champ select / loading in: the game fades in over that view.
      let waited = false
      const run = () =>
        loadGame({ platform, riotId: slug }).then(
          ({ res, art }) => {
            if (stop) return
            setArt(art)
            if (res.state === 'queued') t = setTimeout(run, POLL_MS)
            else if (res.state === 'not_found') setLive({ status: 'not_found' })
            else if (res.state === 'failed' || !res.live) setLive({ status: 'error' })
            else if (!res.live.inGame && res.client) {
              waited = true
              setLive({ status: 'clientPhase', phase: res.client })
              t = setTimeout(run, PHASE_POLL_MS)
            } else if (!res.live.inGame) {
              // Timed from arrival, not `checkedAt`: the job finishes after it stamps checkedAt, so the api would still serve this cached answer.
              setLive({ status: 'none', checkedAt: res.live.checkedAt, recheckAt: Date.now() + IDLE_RECHECK_MS })
              t = setTimeout(run, IDLE_RECHECK_MS)
            } else if (!res.live.game) setLive({ status: 'error' })
            else {
              setLive({ status: 'game', game: res.live.game, fadeIn: waited })
              if (!rechecked) {
                rechecked = true
                t = setTimeout(run, RECHECK_MS)
              }
            }
          },
          () => stop || setLive({ status: 'error' }),
        )
      run()
    }
    return () => {
      stop = true
      clearTimeout(t)
    }
  }, [platform, slug, valid, demo, tick])

  const shown: LiveState = !valid
    ? { status: 'not_found' }
    : demo === 'game'
      ? { status: 'game', game: demoLiveGame() }
      : demo === 'none'
        ? { status: 'none', checkedAt: new Date(Date.now() - 6000).toISOString(), recheckAt: Date.now() + 24_000 }
        : demo === 'champSelect' || demo === 'gameLoading'
          ? {
              status: 'clientPhase',
              phase: { state: demo === 'champSelect' ? 'champSelect' : 'inGame', since: demoSince },
            }
          : demo
            ? { status: demo }
            : live

  return (
    <LivePage
      riotId={id ?? { gameName: slug, tagLine: '' }}
      state={shown}
      art={art}
      onCheck={check}
      profileHref={(r) => `/profile/${platform}/${encodeURIComponent(`${r.gameName}-${r.tagLine}`)}`}
      onNavigate={onNavigate}
    />
  )
}
