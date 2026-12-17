import { z } from 'zod'

/** Where profile data came from (SPEC §2): five PoC scrapers, plus the Riot API (primary where it has the data). */
export const profileSourceIdSchema = z.enum(['opgg', 'ugg', 'blitz', 'deeplol', 'xdx', 'riot'])
export type ProfileSourceId = z.infer<typeof profileSourceIdSchema>
