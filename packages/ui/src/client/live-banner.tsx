import type { LcuChampSelectDetail, MyChampSelect } from '@towerdive/shared'
import { ArrowRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useAccount } from '../account/account-context.tsx'
import { Button } from '../components/button.tsx'
import { liveHref } from '../lib/my-account.ts'
import { useGameClock } from '../live/parts.tsx'
import type { Section } from '../profile/nav.tsx'
import { AppLink, type Navigate } from '../tiers/parts.tsx'
import { useDesktopNav } from './lcu-status.tsx'

/** Where "Back to champ select" goes: the desktop companion, or the web's read-only copy. Same path on both. */
export const CHAMP_SELECT_HREF = '/champ-select'

/** When this champ select started (one value for every reader in the app); null outside champ select. */
let csStart: string | null = null
export function useChampSelectSince(on: boolean): string | null {
  if (!on) csStart = null
  else csStart ??= new Date().toISOString()
  return csStart
}

/** Web: re-reads your synced champ select this often (faster while you're in one). */
const WEB_IDLE_MS = 15_000
/**
 * Web only: your champ select as your desktop app syncs it (`GET /me/champ-select`), polled every `pollMs` while
 * you're in one, else every 15 s; null on desktop, signed out or outside champ select; undefined until the first answer.
 */
export function useWebChampSelect(pollMs = 5000): MyChampSelect | null | undefined {
  const desktop = useDesktopNav()
  const { account, myChampSelect } = useAccount()
  const signedIn = !!account
  const [cs, setCs] = useState<MyChampSelect | null | undefined>(undefined)
  useEffect(() => {
    if (desktop || !signedIn || !myChampSelect) {
      setCs(null)
      return
    }
    let stop = false
    let t: ReturnType<typeof setTimeout> | undefined
    const run = () =>
      myChampSelect().then(
        (v) => {
          if (stop) return
          setCs(v)
          t = setTimeout(run, v ? pollMs : WEB_IDLE_MS)
        },
        () => {
          if (stop) return
          setCs((v) => v ?? null)
          t = setTimeout(run, WEB_IDLE_MS)
        },
      )
    run()
    return () => {
      stop = true
      clearTimeout(t)
    }
  }, [desktop, signedIn, myChampSelect, pollMs])
  return cs
}

/** The champion you're showing: locked, hovered on your turn, or your pick intent. */
export const myChampionKey = (d: LcuChampSelectDetail) =>
  d.championId || d.pickAction?.championId || d.pickIntentChampionId || null

/** Web: champion names for the banner, loaded once when first needed. */
let webNames: Promise<Map<number, string>> | null = null
function useChampionName(key: number | null): string | null {
  const desktop = useDesktopNav()
  const { csChampions } = useAccount()
  const [names, setNames] = useState<Map<number, string> | null>(null)
  useEffect(() => {
    if (desktop || !key || !csChampions) return
    webNames ??= csChampions()
      .then((cs) => new Map(cs.map((c) => [c.key, c.name])))
      .catch((e) => {
        webNames = null
        throw e
      })
    webNames.then(setNames, () => undefined)
  }, [desktop, key, csChampions])
  if (!key) return null
  if (desktop) return desktop.nav.champions?.find((c) => c.key === key)?.name ?? null
  return names?.get(key) ?? null
}

/**
 * "● Champ select · 0:42 · hovering Ahri  [Back to champ select →]" under the navbar while you're in champ select
 * (approved mock 2026-12-17, 4B), on every page but the champ select page. Desktop reads the client; the web reads
 * what your desktop app syncs. The lock-in build banner (ChampSelectBanner) still shows below it after lock-in.
 */
export function ChampSelectStatusBanner({
  hidden,
  onNavigate,
}: {
  hidden?: boolean | undefined
  onNavigate?: Navigate | undefined
}) {
  const desktop = useDesktopNav()
  const lcu = desktop?.nav.lcu
  const inCs = lcu?.state === 'connected' && lcu.phase === 'ChampSelect'
  const since = useChampSelectSince(!!desktop && inCs)
  const web = useWebChampSelect(10_000)
  const detail = desktop ? (inCs ? (desktop.nav.champSelect?.detail ?? null) : null) : (web?.detail ?? null)
  const start = desktop ? (inCs ? since : null) : (web?.since ?? null)
  const time = useGameClock(start)
  const key = detail && !detail.locked ? myChampionKey(detail) : null
  const name = useChampionName(key)
  if (hidden || !start) return null
  return (
    <div className="flex items-center gap-3 bg-[color-mix(in_oklab,var(--color-accent)_12%,var(--color-raised))] px-4 py-2 text-13 seam-t animate-[fc-drop-in_200ms_ease-out] md:px-10">
      <span
        aria-hidden="true"
        className="size-2 shrink-0 animate-pulse rounded-full bg-live motion-reduce:animate-none"
      />
      <span className="min-w-0 truncate">
        <b className="font-semibold">Champ select{time && ` · ${time}`}</b>
        {name && <span className="hidden text-fg-sub sm:inline"> · hovering {name}</span>}
      </span>
      <Button asChild className="ml-auto h-7 shrink-0 px-2.5 text-12">
        <AppLink href={CHAMP_SELECT_HREF} onNavigate={onNavigate}>
          Back to champ select
          <ArrowRight aria-hidden="true" />
        </AppLink>
      </Button>
    </div>
  )
}

/** Your game is live (LCU phase InProgress). The app jumps there from Home / your profile; elsewhere it offers this banner. */
export function useInGameHref(): string | null {
  const desktop = useDesktopNav()
  const lcu = desktop?.nav.lcu
  const a = lcu?.state === 'connected' && lcu.phase === 'InProgress' ? lcu.account : null
  return a?.platform ? liveHref(a.platform, { gameName: a.gameName, tagLine: a.tagLine }) : null
}

/** Desktop only: "You're in game · Open live game" under the navbar on every page but the live page. */
export function LiveGameBanner({
  current,
  onNavigate,
}: {
  current?: Section | undefined
  onNavigate?: Navigate | undefined
}) {
  const desktop = useDesktopNav()
  const href = useInGameHref()
  if (!desktop || !href || current === 'live') return null
  return (
    <div className="flex items-center gap-3 bg-[color-mix(in_oklab,var(--color-accent)_12%,var(--color-raised))] px-4 py-2 text-13 seam-t animate-[fc-drop-in_200ms_ease-out] md:px-10">
      <b className="font-semibold">You're in game.</b>
      <Button asChild className="h-7 px-2.5 text-12">
        <AppLink href={href} onNavigate={onNavigate}>
          Open live game
          <ArrowRight aria-hidden="true" />
        </AppLink>
      </Button>
      {desktop.nav.autoOpenLive && (
        <span className="ml-auto text-12 text-fg-faint max-sm:hidden">Auto-open is on for Home and your profile</span>
      )}
    </div>
  )
}
