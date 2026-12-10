import { z } from 'zod'

export const healthSchema = z.object({
  status: z.literal('ok'),
  service: z.string(),
})
export type Health = z.infer<typeof healthSchema>

export * from './builds.ts'
export { type MockProfileVariant, mockAccount, mockMatchDetail, mockProfile } from './mock/profile.ts'
export * from './profile.ts'
export * from './profile-sources.ts'
export * from './tiers.ts'
