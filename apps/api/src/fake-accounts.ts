// In-memory AccountStore + OAuth provider for route tests (the real rules are tested in packages/db/accounts.test.ts).

import { settingsAuditInputs } from '@towerdive/db'
import {
  type AdminCrawler,
  type AuditRow,
  type AuthProvider,
  CRAWL_PLATFORM_INFO,
  EMPTY_CUSTOMISATION,
  FAVOURITES_CAP,
  type Favourite,
  favouriteKey,
  type LinkedAccount,
  type Platform,
  regionalHostSchema,
  SITE_SETTINGS_DEFAULTS,
  type SiteSettings,
  scraperSourceIdSchema,
  type UserSettings,
} from '@towerdive/shared'
import { type CrawlerProbe, PlatformPaused } from './admin/crawler.ts'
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
  const merges: { into: string; from: string }[] = []
  const providersOf = (u: { ids: Set<string> }) => [...new Set([...u.ids].map((i) => i.split(':')[0] as AuthProvider))]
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
        providers: providersOf(u),
        signIns: [...u.ids].map((i) => ({
          provider: i.split(':')[0] as AuthProvider,
          handle: null,
          connectedAt: '2026-12-12T10:00:00.000Z',
        })),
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
      const k = `${input.platform}:${input.riotId.gameName}#${input.riotId.tagLine}`.toLowerCase()
      const own = (links.get(userId) ?? []).some(
        (l) => `${l.platform}:${l.riotId.gameName}#${l.riotId.tagLine}`.toLowerCase() === k,
      )
      if (own) return 'self'
      const list = favs.get(userId) ?? []
      if (list.some((f) => `${f.platform}:${f.riotId.gameName}#${f.riotId.tagLine}`.toLowerCase() === k))
        return 'exists'
      if (list.length >= FAVOURITES_CAP) return 'full'
      favs.set(userId, [
        ...list,
        {
          ...input,
          profileIconId: null,
          rank: null,
          streak: null,
          addedAt: new Date().toISOString(),
          towerdive: [...links.values()].some((ls) => ls.some((l) => favouriteKey(l) === k)),
        },
      ])
      return 'added'
    },
    removeFavourite: async (userId, input) => {
      const k = `${input.platform}:${input.riotId.gameName}#${input.riotId.tagLine}`.toLowerCase()
      favs.set(
        userId,
        (favs.get(userId) ?? []).filter(
          (f) => `${f.platform}:${f.riotId.gameName}#${f.riotId.tagLine}`.toLowerCase() !== k,
        ),
      )
    },
    setFavouriteOrder: async (userId, order) => {
      const list = favs.get(userId) ?? []
      const want = order.map(favouriteKey)
      const byKey = new Map(list.map((f) => [favouriteKey(f), f]))
      if (want.length !== list.length || new Set(want).size !== want.length || want.some((k) => !byKey.has(k)))
        return 'mismatch'
      favs.set(
        userId,
        want.map((k) => byKey.get(k) as Favourite),
      )
      return 'ok'
    },
    favouritePuuids: async (userId) => {
      const all = [...links.values()].flat()
      return new Map(
        (favs.get(userId) ?? []).map((f) => {
          const l = all.find((x) => favouriteKey(x) === favouriteKey(f))
          return [favouriteKey(f), l?.shareStatus ? l.puuid : null]
        }),
      )
    },
    linkShareStatus: async (userId, puuid) => links.get(userId)?.find((l) => l.puuid === puuid)?.shareStatus ?? null,
    statusPuuid: async (platform, riotId) => {
      const k = `${riotId.gameName}#${riotId.tagLine}`.toLowerCase()
      const l = [...links.values()]
        .flat()
        .find((x) => x.platform === platform && `${x.riotId.gameName}#${x.riotId.tagLine}`.toLowerCase() === k)
      return l?.shareStatus ? l.puuid : null
    },
    linkRiotAccount: async (userId, input) => {
      const k = `${input.platform}:${input.riotId.gameName}#${input.riotId.tagLine}`.toLowerCase()
      favs.set(
        userId,
        (favs.get(userId) ?? []).filter(
          (f) => `${f.platform}:${f.riotId.gameName}#${f.riotId.tagLine}`.toLowerCase() !== k,
        ),
      )
      const list = links.get(userId) ?? []
      const had = list.find((l) => l.puuid === input.puuid)
      if (had) return { firstTime: false, primary: had.primary }
      const primary = list.length === 0
      const at = new Date().toISOString()
      links.set(userId, [
        ...list,
        {
          ...input,
          profileIconId: input.profileIconId ?? null,
          rank: null,
          primary,
          linkedAt: at,
          lastSeenAt: at,
          showLook: true,
          customisation: { ...EMPTY_CUSTOMISATION, savedAt: null },
          listAsAlt: true,
          streak: null,
          lastGame: null,
          shareStatus: true,
        },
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
    attachOAuthIdentity: async (userId, p) => {
      const key = `${p.provider}:${p.providerUserId}`
      for (const [uid, u] of users) if (u.ids.has(key)) return uid === userId ? 'same' : { otherUserId: uid }
      users.get(userId)?.ids.add(key)
      return 'attached'
    },
    removeOAuthIdentity: async (userId, provider) => {
      const u = users.get(userId)
      const mine = [...(u?.ids ?? [])].filter((i) => i.startsWith(`${provider}:`))
      if (!u || mine.length === 0) return 'none'
      if (mine.length === u.ids.size) return 'last'
      for (const i of mine) u.ids.delete(i)
      return 'removed'
    },
    mergeSide: async (userId) => {
      const u = users.get(userId)
      return u
        ? {
            displayName: u.name,
            providers: providersOf(u),
            createdAt: '2026-12-12T10:00:00.000Z',
            links: links.get(userId)?.length ?? 0,
            favourites: favs.get(userId)?.length ?? 0,
          }
        : null
    },
    mergeUsers: async (into, from) => {
      const a = users.get(into)
      const b = users.get(from)
      if (!a || !b || into === from) return false
      for (const i of b.ids) a.ids.add(i)
      links.set(into, [...(links.get(into) ?? []), ...(links.get(from) ?? []).map((l) => ({ ...l, primary: false }))])
      users.delete(from)
      merges.push({ into, from })
      return true
    },
    saveCustomisation: async (userId, puuid, patch) => {
      const l = links.get(userId)?.find((x) => x.puuid === puuid)
      if (!l) return null
      return Object.assign(l.customisation, patch, { savedAt: '2026-12-13T10:00:00.000Z' })
    },
    setLinkVisibility: async (userId, puuid, v) => {
      const l = links.get(userId)?.find((x) => x.puuid === puuid)
      if (!l) return false
      Object.assign(l, v)
      return true
    },
    ownerForPuuid: async (puuid, who) => {
      const sameWho = (x: LinkedAccount) =>
        !!who &&
        x.platform === who.platform &&
        x.riotId.gameName.toLowerCase() === who.riotId.gameName.toLowerCase() &&
        x.riotId.tagLine.toLowerCase() === who.riotId.tagLine.toLowerCase()
      for (const list of links.values()) {
        const l = list.find((x) => x.puuid === puuid || sameWho(x))
        if (!l) continue
        if (!l.showLook) return null
        const { savedAt: _, ...look } = l.customisation
        return {
          ...look,
          alts: list
            .filter((x) => x.puuid !== l.puuid && x.listAsAlt)
            .map(({ platform, riotId, profileIconId, rank }) => ({ platform, riotId, profileIconId, rank })),
        }
      }
      return null
    },
    clearBio: async (userId) => {
      const had = (links.get(userId) ?? []).filter((l) => l.customisation.bio)
      const old = had.map((l) => l.customisation.bio).join(' / ')
      for (const l of had) l.customisation.bio = ''
      return old || null
    },
  }
  return { store, sessions, users, links, merges }
}

/** In-memory admin deps over `fakeAccounts()`. `ids` = ADMIN_USER_IDS. */
export function fakeAdmin(acc: ReturnType<typeof fakeAccounts>, ids: string[] = []) {
  const audit: AuditRow[] = []
  const queueCalls: string[] = []
  const state = {
    settings: structuredClone(SITE_SETTINGS_DEFAULTS) as SiteSettings,
    releasesFail: false,
    busy: false,
    /** Platforms the fake crawler has paused. */
    paused: new Set<Platform>(),
  }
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
  const crawlerCalls: string[] = []
  const platforms = Object.entries(CRAWL_PLATFORM_INFO) as [Platform, (typeof CRAWL_PLATFORM_INFO)[Platform]][]
  const crawler: CrawlerProbe = {
    stats: async (): Promise<AdminCrawler> => ({
      meta: {
        platforms: platforms.length,
        patches: [],
        currentPatch: null,
        cap: { crawler: 70, total: 100, windowSec: 120 },
        redisOk: true,
        firstSync: null,
      },
      platforms: platforms.map(([code, info]) => ({
        code,
        ...info,
        today: 0,
        kept: 0,
        pool: [0, 0, 0, 0, 0],
        crawledToday: [0, 0, 0, 0, 0],
        oldestCrawledAt: [null, null, null, null, null],
        lastSyncAt: null,
        nextSyncAt: null,
        retryAt: null,
        queue: { waiting: 0, active: 0 },
        failedJobs: 0,
        errors24h: 0,
        errors: [],
        paused: state.paused.has(code),
        status: state.paused.has(code) ? 'paused' : 'ok',
        warn: null,
      })),
      hosts: regionalHostSchema.options.map((id) => ({
        id,
        platforms: platforms.filter(([, i]) => i.host === id).map(([c]) => c),
        window: { crawler: 0, onDemand: 0 },
        series: Array.from({ length: 24 }, (_, i) => ({
          hour: new Date(i * 3_600_000).toISOString(),
          crawler: 0,
          onDemand: 0,
        })),
      })),
      coverage: (['GLOBAL', 'EUW', 'EUNE', 'KR', 'NA'] as const).map((region) => ({
        region,
        builds: [0, 0],
        matchups: [0, 0],
      })),
    }),
    overview: async () => ({
      today: 0,
      platforms: platforms.length,
      ok: platforms.length - state.paused.size,
      needsYou: 0,
      needsYouCode: null,
      paused: state.paused.size,
      perDay: Array.from({ length: 30 }, (_, i) => ({
        date: new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10),
        count: 0,
      })),
    }),
    action: async (platform, action) => {
      if (action === 'sync' && state.paused.has(platform)) throw new PlatformPaused(`${platform} is paused`)
      if (action === 'sync' && state.busy) throw new AlreadyQueued(`${platform} is already syncing`)
      if (action === 'pause') state.paused.add(platform)
      if (action === 'resume') state.paused.delete(platform)
      crawlerCalls.push(`${platform} ${action}`)
      return action === 'retry-failed' ? 3 : 1
    },
  }
  const deps: AdminDeps = {
    ids,
    system,
    crawler,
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
          // shortcut: the fake's key is the raw session id (the real store hashes it)
          sessions: [...acc.sessions]
            .filter(([, uid]) => uid === id)
            .map(([sid]) => ({ key: sid, client: 'web' as const, createdAt: at, lastSeenAt: at })),
          counts: { sessions: mine, signIns: u.ids.size, links: l.length, favourites: 0, hasSettings: false },
          bio: l
            .map((x) => x.customisation.bio)
            .filter(Boolean)
            .join(' / '),
          squads: [],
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
      signOutSession: async (id, key) => (acc.sessions.get(key) === id && acc.sessions.delete(key) ? 'web' : null),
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
  return { deps, audit, queueCalls, crawlerCalls, state }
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
    if (code === 'third') return { ...fakeProfile, providerUserId: 'discord-3', email: null, displayName: 'third' }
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
