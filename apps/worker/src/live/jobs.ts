import { championRoleGames, type Db, findPuuid, liveRecords } from '@towerdive/db'
import type { RiotClient } from '@towerdive/riot'
import { type LiveGame, liveJobSchema, type ProfileRefreshJob, profileJobId } from '@towerdive/shared'
import { type Job, UnrecoverableError } from 'bullmq'
import { championLookup } from '../profiles/champions.ts'
import { PlayerNotFound } from '../profiles/refresh.ts'
import { checkLive } from './check.ts'

/** How long a game counts as "its players were refreshed" (longer than any game). */
export const GAME_REFRESH_TTL_SEC = 3 * 60 * 60

type RefreshQueue = {
  addBulk(jobs: { name: string; data: ProfileRefreshJob; opts: object }[]): Promise<unknown>
}
type OnceStore = { set(key: string, v: string, ex: 'EX', ttl: number, nx: 'NX'): Promise<unknown> }

/**
 * How long a live check reuses our key's puuid for a Riot ID instead of asking account-v1 (status polls run every 5–10 s).
 * An hour covers a game plus queue time in one lookup, and bounds how long a renamed Riot ID still points at its old owner.
 */
export const LIVE_PUUID_TTL_SEC = 60 * 60
type PuuidStore = {
  get(key: string): Promise<string | null>
  set(key: string, v: string, ex: 'EX', ttl: number): Promise<unknown>
}
const puuidKey = (platform: string, riotId: { gameName: string; tagLine: string }) =>
  `live_puuid_${platform}_${`${riotId.gameName}#${riotId.tagLine}`.toLowerCase()}`

/**
 * A live game was found: refresh every visible player's profile once per game, so the live page's records
 * catch up (the page re-checks once they've had time). Same job id as the api's, so a pending refresh isn't doubled.
 * Light: no backfill / timelines (the page only needs the stored records); lifo puts them ahead of other waiting refreshes.
 */
export function refreshGamePlayers(queue: RefreshQueue, once: OnceStore) {
  return async (game: LiveGame) => {
    if (!(await once.set(`live_refreshed_${game.platform}_${game.gameId}`, '1', 'EX', GAME_REFRESH_TTL_SEC, 'NX')))
      return
    const ids = game.participants.flatMap((p) => (p.riotId ? [p.riotId] : []))
    await queue.addBulk(
      ids.map((riotId) => ({
        name: 'profile:refresh',
        data: { platform: game.platform, riotId, renew: true, history: 'recent' as const, light: true },
        opts: {
          jobId: profileJobId(game.platform, riotId),
          lifo: true,
          attempts: 2,
          backoff: { type: 'exponential', delay: 10_000 },
          removeOnComplete: true,
          removeOnFail: { age: 120 },
        },
      })),
    )
  }
}

export function liveProcessor(
  db: Db,
  riot: RiotClient | null,
  onGame?: (game: LiveGame) => Promise<void>,
  cache?: PuuidStore,
) {
  return async (job: Job) => {
    const data = liveJobSchema.parse(job.data)
    // Spectator has no scrape source: without a key the api reports "failed".
    if (!riot) throw new UnrecoverableError('no RIOT_API_KEY')
    try {
      const live = await checkLive(data, {
        riot,
        champions: championLookup,
        puuids: cache && {
          get: (platform, riotId) => cache.get(puuidKey(platform, riotId)),
          set: (platform, riotId, puuid) => cache.set(puuidKey(platform, riotId), puuid, 'EX', LIVE_PUUID_TTL_SEC),
        },
        findPuuid: (platform, riotId) => findPuuid(db, platform, riotId),
        records: (players) => liveRecords(db, players),
        roleGames: (keys) => championRoleGames(db, keys),
      })
      // A failed enqueue shouldn't sink the live page.
      if (live.inGame && live.game && onGame) await onGame(live.game).catch((e) => console.error('live refresh', e))
      return live
    } catch (e) {
      // The api reads this message to tell "no such player" from "Riot down".
      if (e instanceof PlayerNotFound) throw new UnrecoverableError(e.message)
      throw e
    }
  }
}
