import {
  type MySquads,
  mySquadsSchema,
  type Platform,
  type ProfileSquad,
  profileSquadSchema,
  type Squad,
  type SquadFilters,
  type SquadInput,
  type SquadPage,
  type SquadPatch,
  type SquadSuggestion,
  squadPageSchema,
  squadSchema,
  squadSuggestionSchema,
} from '@towerdive/shared'
import { SignedOutError } from './account.ts'

/** A refused squad request the UI explains (cap reached, name taken, bio filter, forbidden, etc.). */
export class SquadError extends Error {
  readonly code: string
  readonly field?: string | undefined
  readonly status: number
  constructor(code: string, status: number, field?: string) {
    super(code)
    this.code = code
    this.status = status
    this.field = field
  }
}

export type SquadRefreshResult = {
  refreshing: boolean
  queued: number
  skipped: number
}

function buildSquadQuery(filters?: Partial<SquadFilters>): string {
  if (!filters) return ''
  const q = new URLSearchParams()
  if (filters.with && filters.with.length > 0) q.set('with', filters.with.join(','))
  if (filters.exact) q.set('exact', '1')
  if (filters.min !== undefined) q.set('min', String(filters.min))
  if (filters.q && filters.q !== 'ALL') q.set('q', filters.q)
  if (filters.season && filters.season !== 'all') q.set('season', filters.season)
  const s = q.toString()
  return s ? `?${s}` : ''
}

async function readError(res: Response): Promise<{ code: string; field?: string }> {
  try {
    const b = (await res.json()) as { error?: unknown; field?: unknown }
    return {
      code: typeof b.error === 'string' && b.error ? b.error : String(res.status),
      ...(typeof b.field === 'string' && b.field ? { field: b.field } : {}),
    }
  } catch {
    return { code: String(res.status) }
  }
}

/**
 * Squads API calls. Public reads (`getSquadPage`, `refreshSquad`, `getProfileSquads`) work without a token;
 * `getSquadPage` accepts an optional Bearer token to compute `viewerRole`. Authenticated mutations throw
 * `SignedOutError` on 401 and `SquadError` on 400/403/404/409.
 */
export function createSquadsClient({ apiUrl }: { apiUrl: string }) {
  const api = apiUrl.replace(/\/+$/, '')

  async function authed<T>(
    token: string,
    method: string,
    path: string,
    parse: (x: unknown) => T,
    body?: unknown,
  ): Promise<T> {
    const res = await fetch(`${api}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(10_000),
    })
    if (res.status === 401) throw new SignedOutError()
    if ([400, 403, 404, 409].includes(res.status)) {
      const { code, field } = await readError(res)
      throw new SquadError(code, res.status, field)
    }
    if (!res.ok) throw new Error(`${method} ${path} → ${res.status}`)
    return res.status === 204 ? (undefined as T) : parse(await res.json())
  }

  const none = () => undefined

  return {
    /** Public squad page + stats. Returns `null` when the slug doesn't exist (404). */
    async getSquadPage(slug: string, filters?: Partial<SquadFilters>, token?: string): Promise<SquadPage | null> {
      const qs = buildSquadQuery(filters)
      const res = await fetch(`${api}/squads/${encodeURIComponent(slug)}${qs}`, {
        ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
        signal: AbortSignal.timeout(10_000),
      })
      if (res.status === 404) return null
      if (!res.ok) throw new Error(`GET /squads/${slug} → ${res.status}`)
      return squadPageSchema.parse(await res.json())
    },

    /** Queue a refresh for all squad members (respects per-player 2-min cooldown). */
    async refreshSquad(slug: string): Promise<SquadRefreshResult> {
      const res = await fetch(`${api}/squads/${encodeURIComponent(slug)}/refresh`, {
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
      })
      if (res.status === 404) throw new SquadError('not_found', 404)
      if (!res.ok) throw new Error(`POST /squads/${slug}/refresh → ${res.status}`)
      return (await res.json()) as SquadRefreshResult
    },

    /** Owned (with cap) + member-of squads for the signed-in user. */
    getMySquads: (token: string): Promise<MySquads> =>
      authed(token, 'GET', '/me/squads', (x) => mySquadsSchema.parse(x)),

    /** Create a new squad. Throws `SquadError` with `'full'`, `'taken'`, `'bio_link'`, `'bio_blocked'`, etc. */
    createSquad: (token: string, input: SquadInput): Promise<Squad> =>
      authed(token, 'POST', '/me/squads', (x) => squadSchema.parse(x), input),

    /** Update an owned squad (name, tagline, icon, members/roles). */
    updateSquad: (token: string, id: string, patch: SquadPatch): Promise<Squad> =>
      authed(token, 'PATCH', `/me/squads/${encodeURIComponent(id)}`, (x) => squadSchema.parse(x), patch),

    /** Delete an owned squad. */
    deleteSquad: (token: string, id: string): Promise<void> =>
      authed(token, 'DELETE', `/me/squads/${encodeURIComponent(id)}`, none),

    /** Leave a squad (removes member rows matching the caller's linked puuids). */
    leaveSquad: (token: string, id: string): Promise<void> =>
      authed(token, 'DELETE', `/me/squads/${encodeURIComponent(id)}/membership`, none),

    /** Top "with" players from the user's primary account Encounters. */
    getSquadSuggestions: (
      token: string,
      params?: { squadId?: string | undefined; platform?: Platform | undefined },
    ): Promise<SquadSuggestion[]> => {
      const q = new URLSearchParams()
      if (params?.squadId) q.set('squadId', params.squadId)
      if (params?.platform) q.set('platform', params.platform)
      const qs = q.toString() ? `?${q}` : ''
      return authed(token, 'GET', `/me/squad-suggestions${qs}`, (x) => squadSuggestionSchema.array().parse(x))
    },

    /** Squads a player profile belongs to. Returns `[]` on error or unknown profile. */
    async getProfileSquads(platform: string, riotId: string): Promise<ProfileSquad[]> {
      try {
        const res = await fetch(
          `${api}/profiles/${encodeURIComponent(platform)}/${encodeURIComponent(riotId)}/squads`,
          { signal: AbortSignal.timeout(5000) },
        )
        if (!res.ok) return []
        const parsed = profileSquadSchema.array().safeParse(await res.json())
        return parsed.success ? parsed.data : []
      } catch {
        return []
      }
    },
  }
}

export type SquadsClient = ReturnType<typeof createSquadsClient>
