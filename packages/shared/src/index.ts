import { z } from 'zod'

export const healthSchema = z.object({
  status: z.literal('ok'),
  service: z.string(),
})
export type Health = z.infer<typeof healthSchema>

export * from './account.ts'
export * from './admin.ts'
export * from './builds.ts'
export * from './champion-class.ts'
export * from './crawl.ts'
export * from './lcu.ts'
export * from './live.ts'
export { type MockProfileVariant, mockAccount, mockMatchDetail, mockProfile } from './mock/profile.ts'
export * from './playstyle.ts'
export * from './profile.ts'
export * from './profile-sources.ts'
export * from './ranked.ts'
export * from './search.ts'
export * from './shards.ts'
export * from './slug.ts'
export * from './squads.ts'
export * from './summary.ts'
export * from './tiers.ts'
