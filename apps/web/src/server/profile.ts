import { createServerFn } from '@tanstack/react-start'
import { type MatchDetail, matchDetailSchema, type ProfileResponse, profileResponseSchema } from '@towerdive/shared'

type Player = { platform: string; riotId: string }
const api = () => process.env.API_URL ?? 'http://localhost:3000'
// Slugs come from the URL: keep them to what a region code / Riot ID slug can be before they reach the api path.
const player = (d: Player) => {
  if (!/^[a-z]{2,4}$/.test(d.platform) || typeof d.riotId !== 'string' || d.riotId.length > 40)
    throw new Error('bad player')
  return { platform: d.platform, riotId: d.riotId }
}
const path = (d: Player) => `${api()}/profiles/${d.platform}/${encodeURIComponent(d.riotId)}`

/** Stored profile + refresh state; the api queues a refresh when it's missing or stale. */
export const getProfile = createServerFn({ method: 'GET' })
  .validator(player)
  .handler(async ({ data }): Promise<ProfileResponse> => {
    const res = await fetch(path(data))
    if (!res.ok) throw new Error(`profile → ${res.status}`)
    return profileResponseSchema.parse(await res.json())
  })

/** The Update button. Resolves false while the 2-minute cooldown runs. */
export const refreshProfile = createServerFn({ method: 'POST' })
  .validator(player)
  .handler(async ({ data }): Promise<boolean> => {
    const res = await fetch(`${path(data)}/refresh`, { method: 'POST' })
    if (res.status === 429) return false
    if (!res.ok) throw new Error(`refresh → ${res.status}`)
    return true
  })

export const getMatchDetail = createServerFn({ method: 'GET' })
  .validator((d: Player & { matchId: string }) => {
    if (!/^[\w:-]{1,80}$/.test(d.matchId)) throw new Error('bad match id')
    return { ...player(d), matchId: d.matchId }
  })
  .handler(async ({ data }): Promise<MatchDetail> => {
    const res = await fetch(`${path(data)}/matches/${encodeURIComponent(data.matchId)}`)
    if (!res.ok) throw new Error(`match → ${res.status}`)
    return matchDetailSchema.parse(await res.json())
  })
