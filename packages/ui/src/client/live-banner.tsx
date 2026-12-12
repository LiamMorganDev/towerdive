import { ArrowRight } from 'lucide-react'
import { Button } from '../components/button.tsx'
import { liveHref } from '../lib/my-account.ts'
import type { Section } from '../profile/nav.tsx'
import { AppLink, type Navigate } from '../tiers/parts.tsx'
import { useDesktopNav } from './lcu-status.tsx'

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
