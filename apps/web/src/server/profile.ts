import { createServerFn } from '@tanstack/react-start'
import type { Player } from '@towerdive/client'
import { client } from './api.ts'

// Slugs come from the URL: keep them to what a region code / Riot ID slug can be before they reach the api path.
const player = (d: Player) => {
  if (!/^[a-z]{2,4}$/.test(d.platform) || typeof d.riotId !== 'string' || d.riotId.length > 40)
    throw new Error('bad player')
  return { platform: d.platform, riotId: d.riotId }
}

export const getProfile = createServerFn({ method: 'GET' })
  .validator(player)
  .handler(({ data }) => client().getProfile(data))

export const refreshProfile = createServerFn({ method: 'POST' })
  .validator(player)
  .handler(({ data }) => client().refreshProfile(data))

export const getMatchDetail = createServerFn({ method: 'GET' })
  .validator((d: Player & { matchId: string }) => {
    if (!/^[\w:-]{1,80}$/.test(d.matchId)) throw new Error('bad match id')
    return { ...player(d), matchId: d.matchId }
  })
  .handler(({ data }) => client().getMatchDetail(data))

/** Profile button: is this player in a game? (cached spectator check; null on failure) */
export const getLiveStatus = createServerFn({ method: 'GET' })
  .validator(player)
  .handler(({ data }) => client().getLiveStatus(data))

/** Live game page: the full check + spell/rune art. */
export const getLiveGame = createServerFn({ method: 'GET' })
  .validator(player)
  .handler(({ data }) => client().getLiveGame(data))

export const getLiveArt = createServerFn({ method: 'GET' }).handler(() => client().getLiveArt())
