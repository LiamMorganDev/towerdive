import { createServerFn } from '@tanstack/react-start'
import {
  type MatchupsResponse,
  matchupsResponseSchema,
  type Role,
  roleSchema,
  type TierBracket,
  type TierRegion,
  type TiersResponse,
  tierBracketSchema,
  tierRegionSchema,
  tiersResponseSchema,
  type VsResponse,
  vsResponseSchema,
} from '@towerdive/shared'
import { ddStatic } from './champion.ts'

const api = () => process.env.API_URL ?? 'http://localhost:3000'
/** Data Dragon id → display name, for every champion. */
export type ChampionNames = Record<string, string>

async function get<T>(path: string, parse: (x: unknown) => T): Promise<T> {
  const res = await fetch(`${api()}${path}`)
  if (!res.ok) throw new Error(`${path.split('?')[0]} → ${res.status}`)
  return parse(await res.json())
}
const names = async (): Promise<ChampionNames> =>
  Object.fromEntries((await ddStatic()).champions.map((c) => [c.id, c.name]))
// `me` is "euw/Name-TAG" from the browser's "This is me"; keep it to that shape before it reaches the api.
const meParam = (me: unknown) =>
  typeof me === 'string' && /^[a-z]{2,4}\/[^/?#&]{3,40}$/.test(me) ? `&me=${encodeURIComponent(me)}` : ''
const patchParam = (p: unknown) => (typeof p === 'string' && /^\d+\.\d+$/.test(p) ? `&patch=${p}` : '')

type TierListIn = { bracket: TierBracket; region: TierRegion; patch?: string | undefined; me?: string | undefined }

/** Every role's rows for one bracket × region × patch (the page filters roles client-side) + champion names. */
export const getTierList = createServerFn({ method: 'GET' })
  .validator((d: TierListIn) => ({
    bracket: tierBracketSchema.parse(d.bracket),
    region: tierRegionSchema.parse(d.region),
    patch: d.patch,
    me: d.me,
  }))
  .handler(async ({ data }): Promise<{ res: TiersResponse; names: ChampionNames }> => {
    const q = `bracket=${data.bracket}&region=${data.region}${patchParam(data.patch)}${meParam(data.me)}`
    const [res, n] = await Promise.all([get(`/tiers?role=ALL&${q}`, (x) => tiersResponseSchema.parse(x)), names()])
    return { res, names: n }
  })

/** One champion's lane matchups in a role (Global · Emerald+, like the builds). */
export const getMatchups = createServerFn({ method: 'GET' })
  .validator((d: { championKey: number; role: Role; me?: string | undefined }) => ({
    championKey: Math.trunc(Number(d.championKey)),
    role: roleSchema.parse(d.role),
    me: d.me,
  }))
  .handler(async ({ data }): Promise<{ res: MatchupsResponse; names: ChampionNames }> => {
    const [res, n] = await Promise.all([
      get(`/matchups/${data.championKey}?role=${data.role}${meParam(data.me)}`, (x) => matchupsResponseSchema.parse(x)),
      names(),
    ])
    return { res, names: n }
  })

export type VsPageData = {
  vs: VsResponse
  a: { id: string; key: number; name: string }
  b: { id: string; key: number; name: string }
  names: ChampionNames
}

/** The vs page: both champions from Data Dragon ids in the URL, then the pair from the api. */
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
  .handler(async ({ data }): Promise<VsPageData | null> => {
    const dd = await ddStatic()
    const find = (id: string) => dd.champions.find((c) => c.id.toLowerCase() === id)
    const [a, b] = [find(data.champion), find(data.opponent)]
    if (!a || !b) return null
    const role = data.role ? `role=${data.role}` : ''
    const vs = await get(`/matchups/${a.key}/${b.key}?${role}${meParam(data.me)}`, (x) => vsResponseSchema.parse(x))
    const side = (c: typeof a) => ({ id: c.id, key: Number(c.key), name: c.name })
    return { vs, a: side(a), b: side(b), names: Object.fromEntries(dd.champions.map((c) => [c.id, c.name])) }
  })
