// In-memory SquadsStore for route tests (apps/api/src/app.test.ts).

import { type HydratedSquad, type SquadMatchRow, squadStats } from '@towerdive/db'
import {
  type AdminSquadAddMember,
  type AdminSquadDetail,
  type AdminSquadPatch,
  type AdminSquads,
  DEFAULT_TEXTURE_STRENGTH,
  type MySquads,
  type Platform,
  type ProfileSquad,
  type RiotId,
  SQUAD_MEMBERS_MAX,
  SQUAD_MEMBERS_MIN,
  SQUADS_CAP,
  type Squad,
  type SquadIcon,
  type SquadInput,
  type SquadMember,
  type SquadPatch,
  type SquadSuggestion,
  type SquadSummary,
  slugify,
  squadMemberSlug,
  squadRiotIdKey,
} from '@towerdive/shared'
import type { SquadsStore } from './app.ts'
import type { fakeAccounts } from './fake-accounts.ts'

const DEFAULT_FILTERS = { with: [], exact: false, q: 'ALL' as const, season: 'all' as const }

export function fakeSquads(
  acc: ReturnType<typeof fakeAccounts>,
  opts: {
    matches?: SquadMatchRow[]
    memberRefreshedAt?: Record<string, string | null>
    suggestions?: SquadSuggestion[]
  } = {},
) {
  const map = new Map<string, Squad>()
  const matches = opts.matches ?? []
  const refreshedAtByKey = opts.memberRefreshedAt ?? {}
  const suggestionsList = opts.suggestions ?? []
  let seq = 0

  const hydrate = (s: Squad): HydratedSquad => {
    const memberRefreshedAt: Record<string, string | null> = {}
    for (const m of s.members) memberRefreshedAt[m.riotIdKey] = refreshedAtByKey[m.riotIdKey] ?? null
    return { squad: s, memberRefreshedAt }
  }

  const resolveIcons = (ownerId: string, icon: SquadIcon | null, members: SquadMember[]) => {
    const ownerPrimaryIcon = acc.links.get(ownerId)?.find((l) => l.primary)?.profileIconId ?? null
    const firstMemberIcon = members.find((m) => m.profileIconId !== null)?.profileIconId ?? null
    const fallback = ownerPrimaryIcon ?? firstMemberIcon ?? null
    const effectiveIcon: SquadIcon | null =
      icon ?? (fallback !== null ? { type: 'profile', value: String(fallback) } : null)
    const iconId = icon?.type === 'profile' ? Number(icon.value) : null
    const effectiveIconId = effectiveIcon?.type === 'profile' ? Number(effectiveIcon.value) : null
    return { icon, effectiveIcon, iconId, effectiveIconId }
  }

  const toSummary = (s: Squad): SquadSummary => {
    const stats = squadStats(s.members, matches, DEFAULT_FILTERS)
    return {
      id: s.id,
      slug: s.slug,
      name: s.name,
      tagline: s.tagline,
      tag: s.tag,
      iconId: s.iconId,
      effectiveIconId: s.effectiveIconId,
      icon: s.icon,
      effectiveIcon: s.effectiveIcon,
      theme: s.theme,
      splashChampion: s.splashChampion,
      splashSkin: s.splashSkin,
      signatureChampions: s.signatureChampions,
      defaultQueue: s.defaultQueue,
      defaultSeason: s.defaultSeason,
      platform: s.platform,
      ownerId: s.ownerId,
      ownerName: s.ownerName,
      memberCount: s.members.length,
      memberIcons: s.members.map((m) => m.profileIconId),
      games: stats.totals.games,
      wins: stats.totals.wins,
      losses: stats.totals.losses,
      winRate: stats.totals.winRate,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    }
  }

  const toMembers = (inputs: SquadInput['members'], now: string, prev?: SquadMember[]): SquadMember[] => {
    const prevByKey = new Map((prev ?? []).map((m) => [m.riotIdKey, m]))
    return inputs.map((m) => {
      const key = squadRiotIdKey(m.gameName, m.tagLine)
      const old = prevByKey.get(key)
      // Resolve puuid from linked accounts if any user has linked it
      let puuid = old?.puuid ?? null
      if (!puuid) {
        for (const list of acc.links.values()) {
          const found = list.find((l) => squadRiotIdKey(l.riotId.gameName, l.riotId.tagLine) === key)
          if (found) {
            puuid = found.puuid
            break
          }
        }
      }
      return {
        riotIdKey: key,
        slug: squadMemberSlug(m.gameName, m.tagLine),
        gameName: m.gameName,
        tagLine: m.tagLine,
        puuid,
        role: m.role ?? null,
        profileIconId: old?.profileIconId ?? null,
        addedAt: old?.addedAt ?? now,
      }
    })
  }

  const store: SquadsStore = {
    getBySlug: async (slug) => {
      const s = [...map.values()].find((x) => x.slug === slug.toLowerCase())
      return s ? hydrate(s) : null
    },
    getMatches: async () => matches,
    listForUser: async (userId): Promise<MySquads> => {
      const all = [...map.values()]
      const owned = all.filter((s) => s.ownerId === userId).map(toSummary)
      const userLinks = acc.links.get(userId) ?? []
      const puuids = new Set(userLinks.map((l) => l.puuid))
      const keys = new Set(userLinks.map((l) => `${l.platform}:${squadRiotIdKey(l.riotId.gameName, l.riotId.tagLine)}`))
      const memberOf = all
        .filter(
          (s) =>
            s.ownerId !== userId &&
            s.members.some((m) => (m.puuid && puuids.has(m.puuid)) || keys.has(`${s.platform}:${m.riotIdKey}`)),
        )
        .map(toSummary)
      return { cap: SQUADS_CAP, owned, memberOf }
    },
    listForProfile: async (platform: Platform, riotId: RiotId): Promise<ProfileSquad[]> => {
      const key = squadRiotIdKey(riotId.gameName, riotId.tagLine)
      return [...map.values()]
        .filter((s) => s.platform === platform && s.members.some((m) => m.riotIdKey === key))
        .map((s) => {
          const sum = toSummary(s)
          return {
            id: sum.id,
            slug: sum.slug,
            name: sum.name,
            tag: sum.tag,
            platform: sum.platform,
            effectiveIconId: sum.effectiveIconId,
            icon: sum.icon,
            effectiveIcon: sum.effectiveIcon,
            theme: sum.theme,
            splashChampion: sum.splashChampion,
            splashSkin: sum.splashSkin,
            signatureChampions: sum.signatureChampions,
            defaultQueue: sum.defaultQueue,
            defaultSeason: sum.defaultSeason,
            memberCount: sum.memberCount,
            games: sum.games,
            wins: sum.wins,
            losses: sum.losses,
            winRate: sum.winRate,
          }
        })
    },
    create: async (ownerId: string, input: SquadInput) => {
      const slug = slugify(input.name)
      if (!slug) return 'bad_slug'
      const ownedCount = [...map.values()].filter((s) => s.ownerId === ownerId).length
      if (ownedCount >= SQUADS_CAP) return 'full'
      if ([...map.values()].some((s) => s.slug === slug)) return 'taken'
      const now = new Date().toISOString()
      const id = `squad-${++seq}`
      const ownerName = acc.users.get(ownerId)?.name ?? 'Owner'
      const members = toMembers(input.members, now)
      const explicitIcon: SquadIcon | null =
        input.icon != null ? input.icon : input.iconId != null ? { type: 'profile', value: String(input.iconId) } : null
      const icons = resolveIcons(ownerId, explicitIcon, members)
      const squad: Squad = {
        id,
        slug,
        name: input.name,
        tagline: input.tagline ?? '',
        tag: input.tag ?? '',
        ...icons,
        theme: input.theme ?? null,
        splashChampion: input.splashChampion ?? null,
        splashSkin: input.splashSkin ?? null,
        splashFocusY: input.splashFocusY ?? null,
        textureStrength: DEFAULT_TEXTURE_STRENGTH,
        signatureChampions: input.signatureChampions ?? [],
        defaultQueue: input.defaultQueue ?? null,
        defaultSeason: input.defaultSeason ?? null,
        defaultMin: input.defaultMin ?? null,
        platform: input.platform,
        ownerId,
        ownerName,
        createdAt: now,
        updatedAt: now,
        members,
      }
      map.set(id, squad)
      return { squad }
    },
    update: async (ownerId: string, squadId: string, patch: SquadPatch) => {
      const cur = map.get(squadId)
      if (!cur) return 'not_found'
      if (cur.ownerId !== ownerId) return 'forbidden'
      let nextSlug = cur.slug
      if (patch.name !== undefined) {
        nextSlug = slugify(patch.name)
        if (!nextSlug) return 'bad_slug'
        if ([...map.values()].some((s) => s.slug === nextSlug && s.id !== squadId)) return 'taken'
      }
      const now = new Date().toISOString()
      const nextMembers = patch.members ? toMembers(patch.members, now, cur.members) : cur.members
      const nextExplicitIcon: SquadIcon | null =
        patch.icon !== undefined
          ? patch.icon
          : patch.iconId !== undefined
            ? patch.iconId !== null
              ? { type: 'profile', value: String(patch.iconId) }
              : null
            : cur.icon
      const icons = resolveIcons(cur.ownerId, nextExplicitIcon, nextMembers)
      const updated: Squad = {
        ...cur,
        name: patch.name ?? cur.name,
        slug: nextSlug,
        tagline: patch.tagline ?? cur.tagline,
        tag: patch.tag ?? cur.tag,
        ...icons,
        theme: patch.theme !== undefined ? patch.theme : cur.theme,
        splashChampion: patch.splashChampion !== undefined ? patch.splashChampion : cur.splashChampion,
        splashSkin: patch.splashSkin !== undefined ? patch.splashSkin : cur.splashSkin,
        splashFocusY: patch.splashFocusY !== undefined ? patch.splashFocusY : cur.splashFocusY,
        textureStrength: patch.textureStrength ?? cur.textureStrength,
        signatureChampions: patch.signatureChampions !== undefined ? patch.signatureChampions : cur.signatureChampions,
        defaultQueue: patch.defaultQueue !== undefined ? patch.defaultQueue : cur.defaultQueue,
        defaultSeason: patch.defaultSeason !== undefined ? patch.defaultSeason : cur.defaultSeason,
        defaultMin: patch.defaultMin !== undefined ? patch.defaultMin : cur.defaultMin,
        updatedAt: now,
        members: nextMembers,
      }
      map.set(squadId, updated)
      return { squad: updated }
    },
    delete: async (ownerId: string, squadId: string) => {
      const cur = map.get(squadId)
      if (!cur) return 'not_found'
      if (cur.ownerId !== ownerId) return 'forbidden'
      map.delete(squadId)
      return 'deleted'
    },
    leave: async (userId: string, squadId: string) => {
      const cur = map.get(squadId)
      if (!cur) return 'not_found'
      const userLinks = acc.links.get(userId) ?? []
      const puuids = new Set(userLinks.map((l) => l.puuid))
      const keys = new Set(
        userLinks
          .filter((l) => l.platform === cur.platform)
          .map((l) => squadRiotIdKey(l.riotId.gameName, l.riotId.tagLine)),
      )
      const next = cur.members.filter((m) => !(m.puuid && puuids.has(m.puuid)) && !keys.has(m.riotIdKey))
      if (next.length === cur.members.length) return 'not_member'
      map.set(squadId, { ...cur, members: next })
      return 'left'
    },
    suggestions: async () => suggestionsList,
    adminList: async (q?: string): Promise<AdminSquads> => {
      const needle = q?.trim().toLowerCase()
      const rows = [...map.values()]
        .filter(
          (s) =>
            !needle ||
            s.name.toLowerCase().includes(needle) ||
            s.ownerName.toLowerCase().includes(needle) ||
            s.members.some((m) => m.riotIdKey.includes(needle)),
        )
        .map((s) => {
          const sum = toSummary(s)
          return {
            id: sum.id,
            slug: sum.slug,
            name: sum.name,
            platform: sum.platform,
            effectiveIconId: sum.effectiveIconId,
            ownerId: sum.ownerId,
            ownerName: sum.ownerName,
            memberCount: sum.memberCount,
            gamesTogether: sum.games,
            createdAt: sum.createdAt,
            updatedAt: sum.updatedAt,
          }
        })
      return { total: rows.length, rows }
    },
    adminDetail: async (squadId: string): Promise<AdminSquadDetail | null> => {
      const cur = map.get(squadId)
      if (!cur) return null
      const sum = toSummary(cur)
      return { squad: cur, ownerProviders: ['discord'], gamesTogether: sum.games, audit: [] }
    },
    adminPatch: async (squadId: string, patch: AdminSquadPatch) => {
      const cur = map.get(squadId)
      if (!cur) return 'not_found'
      let nextSlug = cur.slug
      if (patch.name !== undefined) {
        nextSlug = slugify(patch.name)
        if (!nextSlug) return 'bad_slug'
        if ([...map.values()].some((s) => s.slug === nextSlug && s.id !== squadId)) return 'taken'
      }
      let newOwnerName = cur.ownerName
      if (patch.ownerId !== undefined && patch.ownerId !== cur.ownerId) {
        const u = acc.users.get(patch.ownerId)
        if (!u) return 'owner_not_found'
        newOwnerName = u.name
      }
      const updated: Squad = {
        ...cur,
        name: patch.name ?? cur.name,
        slug: nextSlug,
        ownerId: patch.ownerId ?? cur.ownerId,
        ownerName: newOwnerName,
        updatedAt: new Date().toISOString(),
      }
      map.set(squadId, updated)
      return {
        squad: updated,
        oldName: cur.name,
        oldOwnerId: cur.ownerId,
        oldOwnerName: cur.ownerName,
        newOwnerName,
      }
    },
    adminAddMember: async (squadId: string, input: AdminSquadAddMember) => {
      const cur = map.get(squadId)
      if (!cur) return 'not_found'
      const key = squadRiotIdKey(input.gameName, input.tagLine)
      if (cur.members.some((m) => m.riotIdKey === key)) return 'exists'
      if (cur.members.length >= SQUAD_MEMBERS_MAX) return 'full'
      const now = new Date().toISOString()
      const [added] = toMembers([input], now)
      if (!added) return 'not_found'
      const updated: Squad = { ...cur, members: [...cur.members, added], updatedAt: now }
      map.set(squadId, updated)
      return { squad: updated, memberLabel: `${input.gameName}#${input.tagLine}` }
    },
    adminRemoveMember: async (squadId: string, keyOrSlug: string) => {
      const cur = map.get(squadId)
      if (!cur) return 'not_found'
      const k = keyOrSlug.toLowerCase()
      const target = cur.members.find((m) => m.riotIdKey === k || m.slug === k)
      if (!target) return 'member_not_found'
      if (cur.members.length <= SQUAD_MEMBERS_MIN) return 'too_few'
      const updated: Squad = {
        ...cur,
        members: cur.members.filter((m) => m.riotIdKey !== target.riotIdKey),
        updatedAt: new Date().toISOString(),
      }
      map.set(squadId, updated)
      return { squad: updated, memberLabel: `${target.gameName}#${target.tagLine}` }
    },
    adminDelete: async (squadId: string) => {
      const cur = map.get(squadId)
      if (!cur) return 'not_found'
      map.delete(squadId)
      return { name: cur.name, slug: cur.slug }
    },
  }
  return { store, map }
}
