import type { Platform, RiotId } from '@towerdive/shared'
import { platformBySlug } from '@towerdive/shared'
import { use } from 'react'
import { DesktopNavContext } from '../client/lcu-status.tsx'

/** The player towerdive treats as "you". */
export type MyAccount = { platform: Platform; riotId: RiotId }

/**
 * The one place that answers "who am I": desktop = the League client's account (also while League is closed, the last
 * one it reported); web = nobody yet. Accounts will point this at the primary linked account.
 */
export function useMyAccount(): MyAccount | null {
  const nav = use(DesktopNavContext)
  const a = (nav?.lcu.state === 'connected' ? nav.lcu.account : null) ?? nav?.lastAccount ?? null
  return a?.platform ? { platform: a.platform, riotId: { gameName: a.gameName, tagLine: a.tagLine } } : null
}

const slugOf = Object.fromEntries(Object.entries(platformBySlug).map(([slug, p]) => [p, slug])) as Record<
  Platform,
  string
>

/** `/live/<region slug>/<Name-TAG>`, the live game page. */
export const liveHref = (platform: Platform, riotId: RiotId) =>
  `/live/${slugOf[platform]}/${encodeURIComponent(`${riotId.gameName}-${riotId.tagLine}`)}`
