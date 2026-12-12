// In-memory AccountStore + OAuth provider for route tests (the real rules are tested in packages/db/accounts.test.ts).
import { FAVOURITES_CAP, type Favourite, type LinkedAccount, type UserSettings } from '@towerdive/shared'
import type { AccountStore } from './app.ts'
import type { AuthConfig, OAuthClient, ProviderProfile } from './auth.ts'

export function fakeAccounts() {
  const users = new Map<string, { name: string; ids: Set<string> }>()
  const sessions = new Map<string, string>()
  const favs = new Map<string, Favourite[]>()
  const links = new Map<string, LinkedAccount[]>()
  const settings = new Map<string, UserSettings>()
  let n = 0
  const store: AccountStore = {
    upsertOAuthUser: async (p) => {
      for (const [id, u] of users) if (u.ids.has(`${p.provider}:${p.providerUserId}`)) return id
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
    getAccount: async (userId) => {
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
  return { store, sessions, users }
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
