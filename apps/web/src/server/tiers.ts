import { createServerFn } from '@tanstack/react-start'
import {
  type Role,
  roleSchema,
  type TierBracket,
  type TierRegion,
  tierBracketSchema,
  tierRegionSchema,
} from '@towerdive/shared'
import { client } from './api.ts'

export const getTierList = createServerFn({ method: 'GET' })
  .validator(
    (d: { bracket: TierBracket; region: TierRegion; patch?: string | undefined; me?: string | undefined }) => ({
      bracket: tierBracketSchema.parse(d.bracket),
      region: tierRegionSchema.parse(d.region),
      patch: d.patch,
      me: d.me,
    }),
  )
  .handler(({ data }) => client().getTierList(data))

export const getMatchups = createServerFn({ method: 'GET' })
  .validator((d: { championKey: number; role: Role; me?: string | undefined }) => ({
    championKey: Math.trunc(Number(d.championKey)),
    role: roleSchema.parse(d.role),
    me: d.me,
  }))
  .handler(({ data }) => client().getMatchups(data))

export const getVs = createServerFn({ method: 'GET' })
  .validator((d: { champion: string; opponent: string; role?: Role | undefined; me?: string | undefined }) => {
    const ok = (s: unknown) => typeof s === 'string' && /^[a-z0-9]{1,40}$/i.test(s)
    if (!ok(d.champion) || !ok(d.opponent)) throw new Error('bad champion')
    return {
      champion: d.champion.toLowerCase(),
      opponent: d.opponent.toLowerCase(),
      role: roleSchema.optional().parse(d.role),
      me: d.me,
    }
  })
  .handler(({ data }) => client().getVs(data))
