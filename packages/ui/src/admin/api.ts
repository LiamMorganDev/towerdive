import type {
  AdminOverview,
  AdminQueueName,
  AdminReleases,
  AdminSettings,
  AdminSystem,
  AdminUserDetail,
  AdminUsers,
  AdminUsersQuery,
  AuditPage,
  AuditQuery,
  SiteSettings,
  SiteSettingsPatch,
} from '@towerdive/shared'
import { createContext, useContext } from 'react'

/** What the admin views call. The web wires the server fns (session cookie → Bearer) behind it. */
export type AdminApi = {
  overview: () => Promise<AdminOverview>
  system: () => Promise<AdminSystem>
  users: (q: Partial<AdminUsersQuery>) => Promise<AdminUsers>
  user: (id: string) => Promise<AdminUserDetail | null>
  signOutUser: (id: string) => Promise<{ count: number }>
  unlinkUser: (id: string, puuid: string) => Promise<void>
  deleteUser: (id: string) => Promise<void>
  /** Profile bio → '' (audit-logged). */
  clearBio: (id: string) => Promise<void>
  settings: () => Promise<AdminSettings>
  patchSettings: (patch: SiteSettingsPatch, opts?: { undo?: boolean }) => Promise<SiteSettings>
  releases: () => Promise<AdminReleases>
  audit: (q: Partial<AuditQuery>) => Promise<AuditPage>
  queueAction: (name: AdminQueueName, action: 'run' | 'retry-failed' | 'clear-failed') => Promise<{ count: number }>
}

const AdminApiContext = createContext<AdminApi | null>(null)
export const AdminApiProvider = AdminApiContext.Provider

export function useAdminApi(): AdminApi {
  const api = useContext(AdminApiContext)
  if (!api) throw new Error('AdminApiProvider missing')
  return api
}
