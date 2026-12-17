import { notFound } from '@tanstack/react-router'
import { AdminApiError, createAdminClient, SignedOutError } from '@towerdive/client'
import type { AdminApi, AdminVersions } from '@towerdive/ui/admin'
import { getDesktopToken } from './auth.tsx'

// The desktop calls the admin api straight from the webview with the keyring session token (the web goes through
// server fns because its token is an httpOnly cookie). The api answers 404 to non-admins.
const client = createAdminClient({ apiUrl: import.meta.env.VITE_API_URL ?? 'http://localhost:3000' })

async function withToken<T>(f: (token: string) => Promise<T>): Promise<T> {
  const token = await getDesktopToken()
  if (!token) throw new Error('signed out')
  return f(token)
}

export const adminApi: AdminApi = {
  sentry: (status) => withToken((t) => client.sentry(t, status)),
  overview: () => withToken((t) => client.overview(t)),
  system: () => withToken((t) => client.system(t)),
  crawler: () => withToken((t) => client.crawler(t)),
  crawlerAction: (platform, action) => withToken((t) => client.crawlerAction(t, platform, action)),
  users: (q) => withToken((t) => client.users(t, q)),
  user: (id) => withToken((t) => client.user(t, id)),
  signOutUser: (id) => withToken((t) => client.signOutUser(t, id)),
  signOutSession: (id, key) => withToken((t) => client.signOutSession(t, id, key)),
  unlinkUser: (id, puuid) => withToken((t) => client.unlinkUser(t, id, puuid)),
  deleteUser: (id) => withToken((t) => client.deleteUser(t, id)),
  clearBio: (id) => withToken((t) => client.clearBio(t, id)),
  listAdminSquads: (q) => withToken((t) => client.listAdminSquads(t, q)),
  getAdminSquad: (id) => withToken((t) => client.getAdminSquad(t, id)),
  patchAdminSquad: (id, patch) => withToken((t) => client.patchAdminSquad(t, id, patch)),
  addAdminSquadMember: (id, input) => withToken((t) => client.addAdminSquadMember(t, id, input)),
  removeAdminSquadMember: (id, key) => withToken((t) => client.removeAdminSquadMember(t, id, key)),
  deleteAdminSquad: (id) => withToken((t) => client.deleteAdminSquad(t, id)),
  settings: () => withToken((t) => client.settings(t)),
  patchSettings: (patch, opts) => withToken((t) => client.patchSettings(t, patch, opts)),
  releases: () => withToken((t) => client.releases(t)),
  audit: (q) => withToken((t) => client.audit(t, q)),
  queueAction: (name, action) => withToken((t) => client.queueAction(t, name, action)),
  fullRefreshProfile: (platform, riotId) => withToken((t) => client.fullRefreshProfile(t, platform, riotId)),
}

const hidden = (e: unknown) =>
  e instanceof SignedOutError || (e instanceof AdminApiError && e.status === 404) || String(e).includes('signed out')

/** Sidebar footer versions; signed out or not an admin = no such page (same as the web). */
export async function loadAdminVersions(): Promise<{ versions: AdminVersions }> {
  try {
    const o = await adminApi.overview()
    return { versions: { ...o.versions } }
  } catch (e) {
    if (hidden(e)) throw notFound()
    // The api is down or erroring: the pages show their own error panels; only the footer line is missing.
    return { versions: null }
  }
}

/** The Umami share URL for the Visitors embed (null = not configured). */
export const loadAdminVisitors = () => withToken((t) => client.visitors(t)).then((v) => v.shareUrl)
