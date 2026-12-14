import type { Account, Platform, RiotId } from '@towerdive/shared'
import { platformBySlug } from '@towerdive/shared'
import { use } from 'react'
import { useAccount } from '../account/account-context.tsx'
import { type DesktopNav, DesktopNavContext } from '../client/lcu-status.tsx'

/** The player towerdive treats as "you". */
export type MyAccount = { platform: Platform; riotId: RiotId; puuid?: string | undefined }

/**
 * The one place that answers "who am I" (SPEC §3.1 "You"): on desktop the League client's account while it's
 * connected (signed in or not; also the last one it reported once League closes); otherwise the signed-in account's
 * primary linked Riot account. Signed out with no client → nobody.
 */
export function useMyAccount(): MyAccount | null {
  const { account } = useAccount()
  return myAccountOf(use(DesktopNavContext), account)
}

/** `useMyAccount` outside render (the desktop sign-in callback). */
export function myAccountOf(nav: DesktopNav | null, account: Account | null): MyAccount | null {
  const a = (nav?.lcu.state === 'connected' ? nav.lcu.account : null) ?? nav?.lastAccount ?? null
  if (a?.platform) return { platform: a.platform, riotId: { gameName: a.gameName, tagLine: a.tagLine }, puuid: a.puuid }
  const p = account?.primary
  return p ? { platform: p.platform, riotId: p.riotId, puuid: p.puuid } : null
}

const slugOf = Object.fromEntries(Object.entries(platformBySlug).map(([slug, p]) => [p, slug])) as Record<
  Platform,
  string
>

/** `/live/<region slug>/<Name-TAG>`, the live game page. */
export const liveHref = (platform: Platform, riotId: RiotId) =>
  `/live/${slugOf[platform]}/${encodeURIComponent(`${riotId.gameName}-${riotId.tagLine}`)}`
