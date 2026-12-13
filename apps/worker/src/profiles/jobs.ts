import { type Db, saveProfile, storedMatches } from '@towerdive/db'
import type { RiotClient } from '@towerdive/riot'
import { profileRefreshJobSchema } from '@towerdive/shared'
import { type Job, UnrecoverableError } from 'bullmq'
import { allSources, type SourceControl } from '../admin.ts'
import { championLookup } from './champions.ts'
import { PlayerNotFound, PROFILE_SOURCES, refreshProfile } from './refresh.ts'

export function profilesProcessor(db: Db, riot: RiotClient | null, control: SourceControl = allSources) {
  return async (job: Job) => {
    const data = profileRefreshJobSchema.parse(job.data)
    // Settings → Data sources: read at the start of every job.
    const sources = await control.enabled(PROFILE_SOURCES)
    if (sources.length === 0 && !riot) throw new Error('every profile source is switched off')
    try {
      return await refreshProfile(data, {
        sources,
        onResult: (id, ok) => void control.record(id, ok),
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
