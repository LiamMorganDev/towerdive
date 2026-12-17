import { createFileRoute, notFound, Outlet, useNavigate, useRouterState } from '@tanstack/react-router'
import { type AdminApi, AdminApiProvider, AdminShell, type AdminVersions, sectionOf } from '@towerdive/ui/admin'
import { useCallback } from 'react'
import {
  adminAddSquadMember,
  adminClearBio,
  adminCrawlerAction,
  adminDeleteSquad,
  adminDeleteUser,
  adminFullRefreshProfile,
  adminPatchSettings,
  adminPatchSquad,
  adminQueueAction,
  adminRemoveSquadMember,
  adminSignOutSession,
  adminSignOutUser,
  adminUnlinkUser,
  getAdminAudit,
  getAdminCrawler,
  getAdminOverview,
  getAdminReleases,
  getAdminSentry,
  getAdminSettings,
  getAdminSquad,
  getAdminSquads,
  getAdminSystem,
  getAdminUser,
  getAdminUsers,
} from '../server/admin.ts'

/** The admin views talk to the api only through these server fns (the session cookie never reaches the browser's JS). */
const adminApi: AdminApi = {
  sentry: (data) => getAdminSentry({ data }),
  overview: () => getAdminOverview(),
  system: () => getAdminSystem(),
  crawler: () => getAdminCrawler(),
  crawlerAction: (platform, action) => adminCrawlerAction({ data: { platform, action } }),
  users: (q) => getAdminUsers({ data: q }),
  user: (id) => getAdminUser({ data: { id } }),
  signOutUser: (id) => adminSignOutUser({ data: { id } }),
  signOutSession: (id, key) => adminSignOutSession({ data: { id, key } }),
  unlinkUser: (id, puuid) => adminUnlinkUser({ data: { id, puuid } }),
  deleteUser: (id) => adminDeleteUser({ data: { id } }),
  clearBio: (id) => adminClearBio({ data: { id } }),
  listAdminSquads: (q) => getAdminSquads({ data: { q } }),
  getAdminSquad: (id) => getAdminSquad({ data: { id } }),
  patchAdminSquad: (id, patch) => adminPatchSquad({ data: { id, patch } }),
  addAdminSquadMember: (id, input) => adminAddSquadMember({ data: { id, input } }),
  removeAdminSquadMember: (id, key) => adminRemoveSquadMember({ data: { id, key } }),
  deleteAdminSquad: (id) => adminDeleteSquad({ data: { id } }),
  settings: () => getAdminSettings(),
  patchSettings: (patch, opts) => adminPatchSettings({ data: { patch, undo: opts?.undo === true } }),
  releases: () => getAdminReleases(),
  audit: (q) => getAdminAudit({ data: q }),
  queueAction: (name, action) => adminQueueAction({ data: { name, action } }),
  fullRefreshProfile: (platform, riotId) => adminFullRefreshProfile({ data: { platform, riotId } }),
}

export const Route = createFileRoute('/admin')({
  // Sidebar footer versions. The api answers 404 to non-admins (and 401 when signed out): both are "no such page".
  staleTime: 5 * 60_000,
  loader: async (): Promise<{ versions: AdminVersions }> => {
    try {
      const o = await getAdminOverview()
      return { versions: { ...o.versions } }
    } catch (e) {
      const m = e instanceof Error ? e.message : ''
      if (/→ 404|signed out/.test(m)) throw notFound()
      // The api is down or erroring: the pages show their own error panels; only the footer line is missing.
      return { versions: null }
    }
  },
  head: () => ({ meta: [{ title: 'Admin · towerdive' }] }),
  component: AdminLayout,
})

function AdminLayout() {
  const { versions } = Route.useLoaderData()
  const navigate = useNavigate()
  const path = useRouterState({ select: (s) => s.location.pathname })
  const onNavigate = useCallback((href: string) => navigate({ href }), [navigate])
  return (
    <AdminApiProvider value={adminApi}>
      <AdminShell current={sectionOf(path)} versions={versions} onNavigate={onNavigate}>
        <Outlet />
      </AdminShell>
    </AdminApiProvider>
  )
}
