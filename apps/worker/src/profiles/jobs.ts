import { type Db, saveProfile, storedMatches } from '@towerdive/db'
import type { RiotClient } from '@towerdive/riot'
import { profileRefreshJobSchema } from '@towerdive/shared'
import { type Job, UnrecoverableError } from 'bullmq'
import { championLookup } from './champions.ts'
import { PlayerNotFound, refreshProfile } from './refresh.ts'

export function profilesProcessor(db: Db, riot: RiotClient | null) {
  return async (job: Job) => {
    const data = profileRefreshJobSchema.parse(job.data)
    try {
      return await refreshProfile(data, {
        riot,
        champions: championLookup,
        stored: (platform, riotId) => storedMatches(db, platform, riotId),
        save: (w) => saveProfile(db, w),
      })
    } catch (e) {
      // The api reads this message to tell "no such player" from "sources down".
      if (e instanceof PlayerNotFound) throw new UnrecoverableError(e.message)
      throw e
    }
  }
}
