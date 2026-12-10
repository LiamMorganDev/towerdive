import { type Platform, platformBySlug, platformSchema } from '@towerdive/shared'
import { useSyncExternalStore } from 'react'

/** "This is me": the browser remembers whose own record to show (desktop later swaps in the LCU account). */
export type Me = { platform: Platform; gameName: string; tagLine: string; puuid?: string | undefined }

const KEY = 'towerdive:me'
const listeners = new Set<() => void>()
let cached: { raw: string | null; me: Me | null } = { raw: null, me: null }

function read(): Me | null {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(KEY)
  } catch {
    return null // storage blocked (private window, previews)
  }
  if (raw === cached.raw) return cached.me
  let me: Me | null = null
  try {
    const v = raw ? (JSON.parse(raw) as Partial<Me>) : null
    if (
      v &&
      platformSchema.safeParse(v.platform).success &&
      typeof v.gameName === 'string' &&
      typeof v.tagLine === 'string'
    )
      me = { platform: v.platform as Platform, gameName: v.gameName, tagLine: v.tagLine, puuid: v.puuid }
  } catch {}
  cached = { raw, me }
  return me
}

export function setMe(me: Me | null) {
  try {
    if (me) localStorage.setItem(KEY, JSON.stringify(me))
    else localStorage.removeItem(KEY)
  } catch {}
  for (const l of listeners) l()
}

function subscribe(l: () => void) {
  listeners.add(l)
  const onStorage = (e: StorageEvent) => e.key === KEY && l()
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(l)
    window.removeEventListener('storage', onStorage)
  }
}

/** Client-only: the server snapshot is always null, so server HTML never has the You column (no hydration mismatch). */
export function useMe(): Me | null {
  return useSyncExternalStore(subscribe, read, () => null)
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
