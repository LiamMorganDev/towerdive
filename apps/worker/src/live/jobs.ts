import { championRoleGames, type Db, findPuuid, liveRecords } from '@towerdive/db'
import type { RiotClient } from '@towerdive/riot'
import { liveJobSchema } from '@towerdive/shared'
import { type Job, UnrecoverableError } from 'bullmq'
import { championLookup } from '../profiles/champions.ts'
import { PlayerNotFound } from '../profiles/refresh.ts'
import { checkLive } from './check.ts'

export function liveProcessor(db: Db, riot: RiotClient | null) {
  return async (job: Job) => {
    const data = liveJobSchema.parse(job.data)
    // Spectator has no scrape source: without a key the api reports "failed".
    if (!riot) throw new UnrecoverableError('no RIOT_API_KEY')
    try {
      return await checkLive(data, {
        riot,
        champions: championLookup,
        findPuuid: (platform, riotId) => findPuuid(db, platform, riotId),
        records: (players) => liveRecords(db, players),
        roleGames: (keys) => championRoleGames(db, keys),
      })
    } catch (e) {
      // The api reads this message to tell "no such player" from "Riot down".
      if (e instanceof PlayerNotFound) throw new UnrecoverableError(e.message)
      throw e
    }
  }
}
