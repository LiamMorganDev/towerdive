// In-memory AccountStore + OAuth provider for route tests (the real rules are tested in packages/db/accounts.test.ts).

import { settingsAuditInputs } from '@towerdive/db'
import {
  type AuditRow,
  FAVOURITES_CAP,
  type Favourite,
  type LinkedAccount,
  SITE_SETTINGS_DEFAULTS,
  type SiteSettings,
  scraperSourceIdSchema,
  type UserSettings,
} from '@towerdive/shared'
import type { SystemProbe } from './admin/system.ts'
import { AlreadyQueued } from './admin/system.ts'
import type { AccountStore, AdminDeps } from './app.ts'
import type { AuthConfig, OAuthClient, ProviderProfile } from './auth.ts'

export function fakeAccounts() {
  const users = new Map<string, { name: string; ids: Set<string> }>()
  const sessions = new Map<string, string>()
  const favs = new Map<string, Favourite[]>()
  const links = new Map<string, LinkedAccount[]>()
  const settings = new Map<string, UserSettings>()
  let n = 0
  const store: AccountStore = {
    findOAuthUser: async (provider, id) => {
      for (const [uid, u] of users) if (u.ids.has(`${provider}:${id}`)) return uid
      return null
    },
    upsertOAuthUser: async (p, allowCreate) => {
      for (const [id, u] of users) if (u.ids.has(`${p.provider}:${p.providerUserId}`)) return id
      if (!allowCreate) return null
      const id = `user-${++n}`
      users.set(id, { name: p.displayName, ids: new Set([`${p.provider}:${p.providerUserId}`]) })
      return id
    },
    createSession: async (userId) => {
      const id = `sid-${++n}`
      sessions.set(id, userId)
      return { id, expiresAt: new Date(Date.now() + 86_400_000) }
    },
    useSession: async (id) => {
      const userId = sessions.get(id)
      return userId && users.has(userId) ? { userId } : null
    },
    deleteSession: async (id) => {
      sessions.delete(id)
    },
    getAccount: async (userId, isAdmin) => {
      const u = users.get(userId)
      if (!u) return null
      const l = links.get(userId) ?? []
      return {
        displayName: u.name,
        avatarUrl: null,
        providers: ['discord'],
        linked: l,
        primary: l.find((x) => x.primary) ?? null,
        favourites: favs.get(userId) ?? [],
        isAdmin,
        id: userId,
      }
    },
    deleteUser: async (userId) => {
      users.delete(userId)
    },
    getSettings: async (userId) => settings.get(userId) ?? {},
    patchSettings: async (userId, patch) => {
      const s = { ...settings.get(userId), ...patch }
      settings.set(userId, s)
      return s
    },
    addFavourite: async (userId, input) => {
      const list = favs.get(userId) ?? []
      if (list.some((f) => f.riotId.gameName === input.riotId.gameName)) return 'exists'
      if (list.length >= FAVOURITES_CAP) return 'full'
      favs.set(userId, [
        { ...input, profileIconId: null, rank: null, streak: null, addedAt: new Date().toISOString() },
        ...list,
      ])
      return 'added'
    },
    removeFavourite: async (userId, input) => {
      favs.set(
        userId,
        (favs.get(userId) ?? []).filter((f) => f.riotId.gameName !== input.riotId.gameName),
      )
    },
    linkRiotAccount: async (userId, input) => {
      const list = links.get(userId) ?? []
      const had = list.find((l) => l.puuid === input.puuid)
      if (had) return { firstTime: false, primary: had.primary }
      const primary = list.length === 0
      const at = new Date().toISOString()
      links.set(userId, [
        ...list,
        { ...input, profileIconId: input.profileIconId ?? null, rank: null, primary, linkedAt: at, lastSeenAt: at },
      ])
      return { firstTime: true, primary }
    },
    unlinkRiotAccount: async (userId, puuid) => {
      const list = links.get(userId) ?? []
      links.set(
        userId,
        list.filter((l) => l.puuid !== puuid),
      )
      return list.some((l) => l.puuid === puuid)
    },
    setPrimaryLink: async (userId, puuid) => {
      const list = links.get(userId) ?? []
      if (!list.some((l) => l.puuid === puuid)) return false
      for (const l of list) l.primary = l.puuid === puuid
      return true
    },
  }
  return { store, sessions, users, links }
}

/** In-memory admin deps over `fakeAccounts()`. `ids` = ADMIN_USER_IDS. */
export function fakeAdmin(acc: ReturnType<typeof fakeAccounts>, ids: string[] = []) {
  const audit: AuditRow[] = []
  const queueCalls: string[] = []
  const state = { settings: structuredClone(SITE_SETTINGS_DEFAULTS) as SiteSettings, releasesFail: false, busy: false }
  const system: SystemProbe = {
    services: async () => [
      { id: 'api', name: 'API', status: 'ok', detail: 'Up 1 min · v0.4.0' },
      { id: 'riot', name: 'Riot API key', status: 'warn', detail: 'Key not set' },
      { id: 'umami', name: 'Umami', status: 'off', detail: 'Not set up' },
    ],
    queues: async () =>
      (['builds', 'tiers', 'profiles', 'live'] as const).map((name) => ({
        name,
        waiting: 0,
        active: 0,
        delayed: 0,
        failed: 0,
        completed: 0,
        nextRunAt: null,
        canRun: name === 'builds' || name === 'tiers',
      })),
    throughput: async () =>
      Array.from({ length: 24 }, (_, i) => ({ hour: new Date(i * 3_600_000).toISOString(), completed: 0, failed: 0 })),
    lastRuns: async () => [],
    sources: async (settings) =>
      scraperSourceIdSchema.options.map((id) => ({
        id,
        on: settings.sources[id] !== false,
        status: settings.sources[id] === false ? ('off' as const) : ('ok' as const),
        days: Array.from({ length: 7 }, (_, i) => ({ date: `2026-12-0${i + 1}`, ok: 0, failed: 0 })),
        lastRunAt: null,
        lastOkAt: null,
      })),
    healthSeries: async () =>
      Array.from({ length: 30 }, (_, i) => ({
        date: new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10),
        min: null,
      })),
    queueAction: async (name, action) => {
      if (state.busy) throw new AlreadyQueued(`${name} is already running or queued`)
      queueCalls.push(`${name} ${action}`)
      return 1
    },
  }
  const deps: AdminDeps = {
    ids,
    system,
    releases: async () => {
      if (state.releasesFail) throw new Error('GitHub is down')
      return { site: [], desktop: [] }
    },
    umamiShareUrl: 'https://stats.example.test/share/abc',
    version: { site: '0.4.0', deployedAt: '2026-12-12T10:00:00.000Z' },
    store: {
      listUsers: async () => ({ total: acc.users.size, newThisWeek: acc.users.size, rows: [] }),
      getUser: async (id) => {
        const u = acc.users.get(id)
        if (!u) return null
        const at = '2026-12-12T10:00:00.000Z'
        const l = acc.links.get(id) ?? []
        const mine = [...acc.sessions.values()].filter((v) => v === id).length
        return {
          user: {
            id,
            displayName: u.name,
            avatarUrl: null,
            isAdmin: ids.includes(id),
            createdAt: at,
            lastActiveAt: null,
          },
          identities: [],
          links: l,
          sessions: [],
          counts: { sessions: mine, signIns: u.ids.size, links: l.length, favourites: 0, hasSettings: false },
          audit: [],
        }
      },
      countUsers: async () => acc.users.size,
      countNewUsers: async () => acc.users.size,
      signups: async () =>
        Array.from({ length: 30 }, (_, i) => ({
          date: new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10),
          count: 0,
        })),
      signOutUser: async (id) => {
        let n = 0
        for (const [sid, uid] of acc.sessions) if (uid === id && acc.sessions.delete(sid)) n++
        return n
      },
      insertAudit: async (a) => {
        audit.unshift({
          id: audit.length + 1,
          adminName: null,
          ...a,
          details: a.details ?? {},
          createdAt: new Date().toISOString(),
        })
      },
      listAudit: async () => ({ rows: audit, nextBefore: null }),
      getSettings: async () => state.settings,
      patchSettings: async (patch, adminId, undo) => {
        const old = state.settings
        state.settings = Object.assign({}, old, patch)
        for (const a of settingsAuditInputs(patch, old, state.settings, adminId, undo))
          audit.unshift({
            id: audit.length + 1,
            adminName: null,
            ...a,
            details: a.details ?? {},
            createdAt: new Date().toISOString(),
          })
        return { old, new: state.settings }
      },
      dataCounts: async () => ({ profiles: 0, matches: 0, builds: { patch: null, count: 0 }, tierRows: 0, dbBytes: 0 }),
    },
  }
  return { deps, audit, queueCalls, state }
}

export const fakeProfile: ProviderProfile = {
  providerUserId: 'discord-1',
  email: 'me@example.com',
  emailVerified: true,
  displayName: 'liam.plays',
  avatarUrl: null,
}

/** A provider whose authorize URL echoes state; `code=good` signs in as `fakeProfile`. */
export const fakeProvider: OAuthClient = {
  url: (state) => new URL(`https://provider.test/authorize?state=${state}`),
  profile: async (code) => {
    if (code === 'other') return { ...fakeProfile, providerUserId: 'discord-2', displayName: 'other.person' }
    if (code !== 'good') throw new Error('bad code')
    return fakeProfile
  },
}

export const testAuth = (): AuthConfig => ({
  secret: new TextEncoder().encode('test-secret-test-secret-test-secret!!'),
  webUrl: 'https://web.test',
  cookieDomain: '.web.test',
  secure: true,
  providers: { discord: fakeProvider },
})
