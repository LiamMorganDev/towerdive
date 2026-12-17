import { createServerFn } from '@tanstack/react-start'
import { deleteCookie, getCookie } from '@tanstack/react-start/server'
import { createAdminClient, SignedOutError } from '@towerdive/client'
import {
  type AdminQueueName,
  type AdminSquadAddMember,
  type AdminSquadPatch,
  adminQueueNameSchema,
  adminSquadAddMemberSchema,
  adminSquadPatchSchema,
  adminUsersQuerySchema,
  auditQuerySchema,
  type CrawlerAction,
  crawlerActionSchema,
  type Platform,
  platformSchema,
  type SiteSettingsPatch,
  sentryStatusSchema,
  siteSettingsPatchSchema,
} from '@towerdive/shared'

// Admin server fns: the browser calls these, they call the api with the session cookie as Bearer (pattern of
// account.ts). The api answers 404 to non-admins, so a non-admin sees errors here, never data.

const SESSION_COOKIE = 'td_session'
const admin = () => createAdminClient({ apiUrl: process.env.API_URL ?? 'http://localhost:3000' })

async function withToken<T>(f: (token: string) => Promise<T>): Promise<T> {
  const token = getCookie(SESSION_COOKIE)
  if (!token) throw new Error('signed out')
  try {
    return await f(token)
  } catch (e) {
    if (e instanceof SignedOutError) {
      deleteCookie(SESSION_COOKIE, {
        path: '/',
        ...(process.env.COOKIE_DOMAIN && { domain: process.env.COOKIE_DOMAIN }),
      })
      throw new Error('signed out')
    }
    throw e
  }
}

type Json = string | number | boolean | null | Json[] | { [k: string]: Json }
/** `unknown` (the audit rows' old/new values) becomes Json so the server fn's serializable-return check passes. */
type Wire<T> = unknown extends T ? Json : T extends object ? { [K in keyof T]: Wire<T[K]> } : T
const wire = <T>(v: T) => v as unknown as Wire<T>

const str =
  (max = 200) =>
  (d: unknown) => {
    if (typeof d !== 'string' || d.length < 1 || d.length > max) throw new Error('bad input')
    return d
  }
const idOf = (d: unknown) => ({ id: str()((d as { id?: unknown } | null)?.id) })

export const getAdminOverview = createServerFn({ method: 'GET' }).handler(() => withToken((t) => admin().overview(t)))
export const getAdminSystem = createServerFn({ method: 'GET' }).handler(() => withToken((t) => admin().system(t)))
export const getAdminCrawler = createServerFn({ method: 'GET' }).handler(() => withToken((t) => admin().crawler(t)))
export const getAdminReleases = createServerFn({ method: 'GET' }).handler(() => withToken((t) => admin().releases(t)))
export const getAdminSettings = createServerFn({ method: 'GET' }).handler(() => withToken((t) => admin().settings(t)))

export const getAdminSentry = createServerFn({ method: 'GET' })
  .validator((d: unknown) => sentryStatusSchema.parse(d))
  .handler(({ data }) => withToken((t) => admin().sentry(t, data)))

export const getAdminUsers = createServerFn({ method: 'GET' })
  .validator((d: unknown) => adminUsersQuerySchema.parse(d))
  .handler(({ data }) => withToken((t) => admin().users(t, data)))

export const getAdminUser = createServerFn({ method: 'GET' })
  .validator(idOf)
  .handler(({ data }) => withToken((t) => admin().user(t, data.id)).then(wire))

export const getAdminAudit = createServerFn({ method: 'GET' })
  .validator((d: unknown) => auditQuerySchema.parse(d))
  .handler(({ data }) => withToken((t) => admin().audit(t, data)).then(wire))

export const adminSignOutUser = createServerFn({ method: 'POST' })
  .validator(idOf)
  .handler(({ data }) => withToken((t) => admin().signOutUser(t, data.id)))

export const adminSignOutSession = createServerFn({ method: 'POST' })
  .validator((d: unknown) => ({ id: idOf(d).id, key: str(100)((d as { key?: unknown }).key) }))
  .handler(({ data }) => withToken((t) => admin().signOutSession(t, data.id, data.key)))

export const adminUnlinkUser = createServerFn({ method: 'POST' })
  .validator((d: unknown) => ({ id: idOf(d).id, puuid: str(100)((d as { puuid?: unknown }).puuid) }))
  .handler(({ data }) => withToken((t) => admin().unlinkUser(t, data.id, data.puuid)))

export const adminClearBio = createServerFn({ method: 'POST' })
  .validator(idOf)
  .handler(({ data }) => withToken((t) => admin().clearBio(t, data.id)))

export const adminDeleteUser = createServerFn({ method: 'POST' })
  .validator(idOf)
  .handler(({ data }) => withToken((t) => admin().deleteUser(t, data.id)))

export const getAdminSquads = createServerFn({ method: 'GET' })
  .validator((d: unknown) => {
    const q = (d as { q?: unknown } | null)?.q
    return { q: typeof q === 'string' && q.trim() ? q.trim().slice(0, 100) : undefined }
  })
  .handler(({ data }) => withToken((t) => admin().listAdminSquads(t, data.q)))

export const getAdminSquad = createServerFn({ method: 'GET' })
  .validator(idOf)
  .handler(({ data }) => withToken((t) => admin().getAdminSquad(t, data.id)).then(wire))

export const adminPatchSquad = createServerFn({ method: 'POST' })
  .validator((d: unknown): { id: string; patch: AdminSquadPatch } => ({
    id: idOf(d).id,
    patch: adminSquadPatchSchema.parse((d as { patch?: unknown } | null)?.patch),
  }))
  .handler(({ data }) => withToken((t) => admin().patchAdminSquad(t, data.id, data.patch)))

export const adminAddSquadMember = createServerFn({ method: 'POST' })
  .validator((d: unknown): { id: string; input: AdminSquadAddMember } => ({
    id: idOf(d).id,
    input: adminSquadAddMemberSchema.parse((d as { input?: unknown } | null)?.input),
  }))
  .handler(({ data }) => withToken((t) => admin().addAdminSquadMember(t, data.id, data.input)))

export const adminRemoveSquadMember = createServerFn({ method: 'POST' })
  .validator((d: unknown) => ({ id: idOf(d).id, key: str(100)((d as { key?: unknown } | null)?.key) }))
  .handler(({ data }) => withToken((t) => admin().removeAdminSquadMember(t, data.id, data.key)))

export const adminDeleteSquad = createServerFn({ method: 'POST' })
  .validator(idOf)
  .handler(({ data }) => withToken((t) => admin().deleteAdminSquad(t, data.id)))

export const adminPatchSettings = createServerFn({ method: 'POST' })
  .validator((d: unknown): { patch: SiteSettingsPatch; undo: boolean } => ({
    patch: siteSettingsPatchSchema.parse((d as { patch?: unknown } | null)?.patch),
    undo: (d as { undo?: unknown } | null)?.undo === true,
  }))
  .handler(({ data }) => withToken((t) => admin().patchSettings(t, data.patch, { undo: data.undo })))

export const adminFullRefreshProfile = createServerFn({ method: 'POST' })
  .validator((d: unknown) => {
    const { platform, riotId } = (d ?? {}) as { platform?: unknown; riotId?: unknown }
    return { platform: str(10)(platform), riotId: str(100)(riotId) }
  })
  .handler(({ data }) => withToken((t) => admin().fullRefreshProfile(t, data.platform, data.riotId)))

export const adminQueueAction = createServerFn({ method: 'POST' })
  .validator((d: unknown): { name: AdminQueueName; action: 'run' | 'retry-failed' | 'clear-failed' } => {
    const { name, action } = (d ?? {}) as { name?: unknown; action?: unknown }
    if (action !== 'run' && action !== 'retry-failed' && action !== 'clear-failed') throw new Error('bad action')
    return { name: adminQueueNameSchema.parse(name), action }
  })
  .handler(({ data }) => withToken((t) => admin().queueAction(t, data.name, data.action)))

export const adminCrawlerAction = createServerFn({ method: 'POST' })
  .validator((d: unknown): { platform: Platform; action: CrawlerAction } => {
    const { platform, action } = (d ?? {}) as { platform?: unknown; action?: unknown }
    return { platform: platformSchema.parse(platform), action: crawlerActionSchema.parse(action) }
  })
  .handler(({ data }) => withToken((t) => admin().crawlerAction(t, data.platform, data.action)))

/** The Umami share-page URL for the Visitors iframe (null = not configured); the api only tells admins. */
export const getAdminVisitors = createServerFn({ method: 'GET' }).handler(() =>
  withToken((t) => admin().visitors(t)).then((v) => v.shareUrl),
)
