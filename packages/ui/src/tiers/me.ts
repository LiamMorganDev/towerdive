import { type Platform, platformBySlug } from '@towerdive/shared'
import { useEffect, useMemo } from 'react'
import { useMyAccount } from '../lib/my-account.ts'

/** Whose own record the tier list, matchups and vs page show (from `useMyAccount`: primary link or League client). */
export type Me = { platform: Platform; gameName: string; tagLine: string; puuid?: string | undefined }

/** The old "This is me" value (removed 2026-12-11): ignored, and deleted once. */
const LEGACY_KEY = 'towerdive:me'
let legacyCleared = false

export function useMe(): Me | null {
  const a = useMyAccount()
  useEffect(() => {
    if (legacyCleared) return
    legacyCleared = true
    try {
      localStorage.removeItem(LEGACY_KEY)
    } catch {}
  }, [])
  const key = a ? `${a.platform}:${a.riotId.gameName}#${a.riotId.tagLine}:${a.puuid ?? ''}` : ''
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed on the identity, not the object
  return useMemo(
    () => (a ? { platform: a.platform, gameName: a.riotId.gameName, tagLine: a.riotId.tagLine, puuid: a.puuid } : null),
    [key],
  )
}

const slugByPlatform = Object.fromEntries(Object.entries(platformBySlug).map(([s, p]) => [p, s])) as Record<
  Platform,
  string
>
/** The api's `me` query value: "euw/Name-TAG". */
export const meParam = (me: Me | null) =>
  me ? `${slugByPlatform[me.platform]}/${me.gameName}-${me.tagLine}` : undefined
export const isMe = (me: Me | null, platform: Platform, id: { gameName: string; tagLine: string }) =>
  !!me &&
  me.platform === platform &&
  `${me.gameName}#${me.tagLine}`.toLowerCase() === `${id.gameName}#${id.tagLine}`.toLowerCase()
