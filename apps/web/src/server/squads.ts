import { createServerFn } from '@tanstack/react-start'
import { getCookie } from '@tanstack/react-start/server'
import { createSquadsClient, SignedOutError, SquadError } from '@towerdive/client'
import {
  type MySquads,
  type Platform,
  type ProfileSquad,
  platformSchema,
  type Squad,
  type SquadFilters,
  type SquadPage,
  type SquadSuggestion,
  squadFiltersSchema,
  squadInputSchema,
  squadPatchSchema,
} from '@towerdive/shared'

const SESSION_COOKIE = 'td_session'
const squads = () => createSquadsClient({ apiUrl: process.env.API_URL ?? 'http://localhost:3000' })

export type SquadMutationResult = { ok: true; squad: Squad } | { ok: false; code: string; field?: string | undefined }

const slugOf = (d: unknown) => {
  const slug = (d as { slug?: unknown } | null)?.slug
  if (typeof slug !== 'string' || slug.length < 1 || slug.length > 80) throw new Error('bad slug')
  return { slug }
}

const idOf = (d: unknown) => {
  const id = (d as { id?: unknown } | null)?.id
  if (typeof id !== 'string' || id.length < 1 || id.length > 80) throw new Error('bad id')
  return { id }
}

export const getSquadPage = createServerFn({ method: 'GET' })
  .validator((d: unknown) => {
    const obj = d as { slug?: unknown; filters?: unknown } | null
    const { slug } = slugOf(obj)
    const filters = obj?.filters !== undefined ? squadFiltersSchema.partial().parse(obj.filters) : undefined
    return { slug, filters }
  })
  .handler(({ data }): Promise<SquadPage | null> => {
    const token = getCookie(SESSION_COOKIE)
    return squads().getSquadPage(data.slug, data.filters as Partial<SquadFilters> | undefined, token || undefined)
  })

export const refreshSquad = createServerFn({ method: 'POST' })
  .validator(slugOf)
  .handler(({ data }) => squads().refreshSquad(data.slug))

/** Owned + member-of squads for the signed-in user; `null` when signed out. */
export const getMySquads = createServerFn({ method: 'GET' }).handler(async (): Promise<MySquads | null> => {
  const token = getCookie(SESSION_COOKIE)
  if (!token) return null
  try {
    return await squads().getMySquads(token)
  } catch (e) {
    if (e instanceof SignedOutError) return null
    throw e
  }
})

export const createSquad = createServerFn({ method: 'POST' })
  .validator((d: unknown) => squadInputSchema.parse(d))
  .handler(async ({ data }): Promise<SquadMutationResult> => {
    const token = getCookie(SESSION_COOKIE)
    if (!token) return { ok: false, code: 'signed_out' }
    try {
      const squad = await squads().createSquad(token, data)
      return { ok: true, squad }
    } catch (e) {
      if (e instanceof SquadError) return { ok: false, code: e.code, field: e.field }
      if (e instanceof SignedOutError) return { ok: false, code: 'signed_out' }
      throw e
    }
  })

export const updateSquad = createServerFn({ method: 'POST' })
  .validator((d: unknown) => {
    const obj = d as { id?: unknown; patch?: unknown } | null
    const { id } = idOf(obj)
    const patch = squadPatchSchema.parse(obj?.patch)
    return { id, patch }
  })
  .handler(async ({ data }): Promise<SquadMutationResult> => {
    const token = getCookie(SESSION_COOKIE)
    if (!token) return { ok: false, code: 'signed_out' }
    try {
      const squad = await squads().updateSquad(token, data.id, data.patch)
      return { ok: true, squad }
    } catch (e) {
      if (e instanceof SquadError) return { ok: false, code: e.code, field: e.field }
      if (e instanceof SignedOutError) return { ok: false, code: 'signed_out' }
      throw e
    }
  })

export const deleteSquad = createServerFn({ method: 'POST' })
  .validator(idOf)
  .handler(async ({ data }) => {
    const token = getCookie(SESSION_COOKIE)
    if (!token) throw new Error('signed out')
    await squads().deleteSquad(token, data.id)
  })

export const leaveSquad = createServerFn({ method: 'POST' })
  .validator(idOf)
  .handler(async ({ data }) => {
    const token = getCookie(SESSION_COOKIE)
    if (!token) throw new Error('signed out')
    await squads().leaveSquad(token, data.id)
  })

export const getSquadSuggestions = createServerFn({ method: 'GET' })
  .validator((d: unknown): { squadId?: string | undefined; platform?: Platform | undefined } | undefined => {
    if (d == null) return undefined
    const obj = d as { squadId?: unknown; platform?: unknown }
    const squadId =
      typeof obj.squadId === 'string' && obj.squadId.length >= 1 && obj.squadId.length <= 80 ? obj.squadId : undefined
    const platform = obj.platform !== undefined ? platformSchema.parse(obj.platform) : undefined
    return { squadId, platform }
  })
  .handler(async ({ data }): Promise<SquadSuggestion[]> => {
    const token = getCookie(SESSION_COOKIE)
    if (!token) return []
    try {
      return await squads().getSquadSuggestions(token, data)
    } catch {
      return []
    }
  })

export const getProfileSquads = createServerFn({ method: 'GET' })
  .validator((d: unknown) => {
    const obj = d as { platform?: unknown; riotId?: unknown } | null
    if (
      typeof obj?.platform !== 'string' ||
      !/^[a-z]{2,4}$/.test(obj.platform) ||
      typeof obj?.riotId !== 'string' ||
      obj.riotId.length < 1 ||
      obj.riotId.length > 40
    ) {
      throw new Error('bad player')
    }
    return { platform: obj.platform, riotId: obj.riotId }
  })
  .handler(({ data }): Promise<ProfileSquad[]> => squads().getProfileSquads(data.platform, data.riotId))
