import {
  type AdminCrawler,
  type AdminOverview,
  type AdminQueueName,
  type AdminReleases,
  type AdminSentry,
  type AdminSettings,
  type AdminSquadAddMember,
  type AdminSquadDetail,
  type AdminSquadPatch,
  type AdminSquads,
  type AdminSystem,
  type AdminUserDetail,
  type AdminUsers,
  type AdminUsersQuery,
  type AdminVisitors,
  type AuditPage,
  type AuditQuery,
  adminCrawlerSchema,
  adminOverviewSchema,
  adminReleasesSchema,
  adminSentrySchema,
  adminSettingsSchema,
  adminSquadDetailSchema,
  adminSquadsSchema,
  adminSystemSchema,
  adminUserDetailSchema,
  adminUsersSchema,
  adminVisitorsSchema,
  auditPageSchema,
  type CrawlerAction,
  type Platform,
  type SentryStatus,
  type SiteConfig,
  type SiteSettings,
  type SiteSettingsPatch,
  type Squad,
  siteConfigSchema,
  siteSettingsSchema,
  squadSchema,
} from '@towerdive/shared'
import { SignedOutError } from './account.ts'

/** A non-2xx admin reply. 404 = not an admin (or the thing is gone); 502 = GitHub/Redis behind the api failed. */
export class AdminApiError extends Error {
  readonly status: number
  constructor(status: number, what: string) {
    super(`${what} → ${status}`)
    this.status = status
  }
}

/** Public site settings (banner, maintenance, sign-ins): no token. Web server fns and the desktop poll this. */
export async function fetchSiteConfig(apiUrl: string): Promise<SiteConfig> {
  const res = await fetch(`${apiUrl.replace(/\/+$/, '')}/site-config`, { signal: AbortSignal.timeout(5000) })
  if (!res.ok) throw new Error(`GET /site-config → ${res.status}`)
  return siteConfigSchema.parse(await res.json())
}

const qs = (o: Record<string, string | number | undefined>) => {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== '') q.set(k, String(v))
  const s = q.toString()
  return s ? `?${s}` : ''
}

/**
 * Admin calls with a session token (Bearer), like `createAccountClient`. 401 → `SignedOutError`; any other non-2xx →
 * `AdminApiError` with `.status`.
 */
export function createAdminClient({ apiUrl }: { apiUrl: string }) {
  const api = apiUrl.replace(/\/+$/, '')
  async function call<T>(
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
      // Releases hit GitHub and system probes Redis/Umami: give them room.
      signal: AbortSignal.timeout(15_000),
    })
    if (res.status === 401) throw new SignedOutError()
    if (!res.ok) {
      let detail: string | undefined
      if (res.status === 400 || res.status === 409) {
        try {
          const j = (await res.json()) as { error?: unknown }
          if (typeof j.error === 'string' && j.error) detail = j.error
        } catch {}
      }
      throw new AdminApiError(res.status, detail ? `${method} ${path} (${detail})` : `${method} ${path}`)
    }
    return parse(res.status === 204 ? undefined : await res.json())
  }
  const none = () => undefined
  const countOf = (x: unknown) => ({ count: Number((x as { count: unknown }).count) })
  const e = encodeURIComponent
  return {
    overview: (token: string): Promise<AdminOverview> =>
      call(token, 'GET', '/admin/overview', (x) => adminOverviewSchema.parse(x)),
    system: (token: string): Promise<AdminSystem> =>
      call(token, 'GET', '/admin/system', (x) => adminSystemSchema.parse(x)),
    crawler: (token: string): Promise<AdminCrawler> =>
      call(token, 'GET', '/admin/crawler', (x) => adminCrawlerSchema.parse(x)),
    /** Pause / resume a platform, sync its ladder now, retry its failed jobs. `count` = jobs touched (retry) or 1. */
    crawlerAction: (token: string, platform: Platform, action: CrawlerAction): Promise<{ count: number }> =>
      call(token, 'POST', `/admin/crawler/${e(platform)}/${action}`, countOf),
    users: (token: string, q: Partial<AdminUsersQuery>): Promise<AdminUsers> =>
      call(token, 'GET', `/admin/users${qs(q)}`, (x) => adminUsersSchema.parse(x)),
    /** null when the user is gone. */
    user: async (token: string, id: string): Promise<AdminUserDetail | null> => {
      try {
        return await call(token, 'GET', `/admin/users/${e(id)}`, (x) => adminUserDetailSchema.parse(x))
      } catch (err) {
        if (err instanceof AdminApiError && err.status === 404) return null
        throw err
      }
    },
    signOutUser: (token: string, id: string): Promise<{ count: number }> =>
      call(token, 'POST', `/admin/users/${e(id)}/sign-out`, countOf),
    signOutSession: (token: string, id: string, key: string): Promise<void> =>
      call(token, 'DELETE', `/admin/users/${e(id)}/sessions/${e(key)}`, none),
    unlinkUser: (token: string, id: string, puuid: string): Promise<void> =>
      call(token, 'DELETE', `/admin/users/${e(id)}/links/${e(puuid)}`, none),
    deleteUser: (token: string, id: string): Promise<void> => call(token, 'DELETE', `/admin/users/${e(id)}`, none),
    clearBio: (token: string, id: string): Promise<void> =>
      call(token, 'POST', `/admin/users/${e(id)}/clear-bio`, none),
    listAdminSquads: (token: string, q?: string): Promise<AdminSquads> =>
      call(token, 'GET', `/admin/squads${qs({ q })}`, (x) => adminSquadsSchema.parse(x)),
    /** null when the squad is gone. */
    getAdminSquad: async (token: string, id: string): Promise<AdminSquadDetail | null> => {
      try {
        return await call(token, 'GET', `/admin/squads/${e(id)}`, (x) => adminSquadDetailSchema.parse(x))
      } catch (err) {
        if (err instanceof AdminApiError && err.status === 404) return null
        throw err
      }
    },
    patchAdminSquad: (token: string, id: string, patch: AdminSquadPatch): Promise<Squad> =>
      call(token, 'PATCH', `/admin/squads/${e(id)}`, (x) => squadSchema.parse(x), patch),
    addAdminSquadMember: (token: string, id: string, input: AdminSquadAddMember): Promise<Squad> =>
      call(token, 'POST', `/admin/squads/${e(id)}/members`, (x) => squadSchema.parse(x), input),
    removeAdminSquadMember: (token: string, id: string, key: string): Promise<Squad> =>
      call(token, 'DELETE', `/admin/squads/${e(id)}/members/${e(key)}`, (x) => squadSchema.parse(x)),
    deleteAdminSquad: (token: string, id: string): Promise<void> =>
      call(token, 'DELETE', `/admin/squads/${e(id)}`, none),
    settings: (token: string): Promise<AdminSettings> =>
      call(token, 'GET', '/admin/settings', (x) => adminSettingsSchema.parse(x)),
    /** `undo` marks the audit row as an Undo re-save. */
    patchSettings: (token: string, patch: SiteSettingsPatch, opts?: { undo?: boolean }): Promise<SiteSettings> =>
      call(token, 'PATCH', `/admin/settings${opts?.undo ? '?undo=1' : ''}`, (x) => siteSettingsSchema.parse(x), patch),
    sentry: (token: string, status: SentryStatus): Promise<AdminSentry> =>
      call(token, 'GET', '/admin/sentry?status=' + status, (x) => adminSentrySchema.parse(x)),
    /** Umami share URL for the Visitors embed (null = not set up). */
    visitors: (token: string): Promise<AdminVisitors> =>
      call(token, 'GET', '/admin/visitors', (x) => adminVisitorsSchema.parse(x)),
    releases: (token: string): Promise<AdminReleases> =>
      call(token, 'GET', '/admin/releases', (x) => adminReleasesSchema.parse(x)),
    audit: (token: string, q: Partial<AuditQuery>): Promise<AuditPage> =>
      call(token, 'GET', `/admin/audit${qs(q)}`, (x) => auditPageSchema.parse(x)),
    /** Renew + deep history + re-fetch every game (audit-logged). `platform` / `riotId` are URL slugs ("euw", "Name-TAG"). */
    fullRefreshProfile: (token: string, platform: string, riotId: string): Promise<void> =>
      call(token, 'POST', `/admin/profiles/${e(platform)}/${e(riotId)}/full-refresh`, none),
    queueAction: (
      token: string,
      name: AdminQueueName,
      action: 'run' | 'retry-failed' | 'clear-failed',
    ): Promise<{ count: number }> => call(token, 'POST', `/admin/queues/${e(name)}/${action}`, countOf),
  }
}
export type AdminClient = ReturnType<typeof createAdminClient>
