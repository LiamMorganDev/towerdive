import type {
  AdminCrawler,
  AdminOverview,
  AdminQueueName,
  AdminReleases,
  AdminSentry,
  AdminSettings,
  AdminSquadAddMember,
  AdminSquadDetail,
  AdminSquadPatch,
  AdminSquads,
  AdminSystem,
  AdminUserDetail,
  AdminUsers,
  AdminUsersQuery,
  AuditPage,
  AuditQuery,
  CrawlerAction,
  Platform,
  SentryStatus,
  SiteSettings,
  SiteSettingsPatch,
  Squad,
} from '@towerdive/shared'
import { createContext, useContext } from 'react'

/** What the admin views call. The web wires the server fns (session cookie → Bearer) behind it. */
export type AdminApi = {
  sentry: (status: SentryStatus) => Promise<AdminSentry>
  overview: () => Promise<AdminOverview>
  system: () => Promise<AdminSystem>
  crawler: () => Promise<AdminCrawler>
  /** pause / resume / sync (ladder now) / retry-failed; `count` = jobs retried, else 1. 409 = paused or already syncing. */
  crawlerAction: (platform: Platform, action: CrawlerAction) => Promise<{ count: number }>
  users: (q: Partial<AdminUsersQuery>) => Promise<AdminUsers>
  user: (id: string) => Promise<AdminUserDetail | null>
  signOutUser: (id: string) => Promise<{ count: number }>
  /** One session by its `key` (audit-logged). */
  signOutSession: (id: string, key: string) => Promise<void>
  unlinkUser: (id: string, puuid: string) => Promise<void>
  deleteUser: (id: string) => Promise<void>
  /** Profile bio → '' (audit-logged). */
  clearBio: (id: string) => Promise<void>
  listAdminSquads: (q?: string) => Promise<AdminSquads>
  getAdminSquad: (id: string) => Promise<AdminSquadDetail | null>
  patchAdminSquad: (id: string, patch: AdminSquadPatch) => Promise<Squad>
  addAdminSquadMember: (id: string, input: AdminSquadAddMember) => Promise<Squad>
  removeAdminSquadMember: (id: string, key: string) => Promise<Squad>
  deleteAdminSquad: (id: string) => Promise<void>
  settings: () => Promise<AdminSettings>
  patchSettings: (patch: SiteSettingsPatch, opts?: { undo?: boolean }) => Promise<SiteSettings>
  releases: () => Promise<AdminReleases>
  audit: (q: Partial<AuditQuery>) => Promise<AuditPage>
  /** Admin full refresh of one profile (URL slugs: "euw", "Name-TAG"). */
  fullRefreshProfile: (platform: string, riotId: string) => Promise<void>
  queueAction: (name: AdminQueueName, action: 'run' | 'retry-failed' | 'clear-failed') => Promise<{ count: number }>
}

const AdminApiContext = createContext<AdminApi | null>(null)
export const AdminApiProvider = AdminApiContext.Provider

export function useAdminApi(): AdminApi {
  const api = useContext(AdminApiContext)
  if (!api) throw new Error('AdminApiProvider missing')
  return api
}
