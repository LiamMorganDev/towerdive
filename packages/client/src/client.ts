import {
  type ChampionStatsResponse,
  entitySlug,
  type ItemSlotStat,
  type ItemStat,
  type LiveResponse,
  type LpReport,
  liveResponseSchema,
  type MatchDetail,
  type MatchupsResponse,
  type MergedBuild,
  matchDetailSchema,
  matchupsResponseSchema,
  mergedBuildSchema,
  type PatchStat,
  type ProfileResponse,
  type ProfileSuggestion,
  profileResponseSchema,
  profileSearchQuerySchema,
  profileSuggestionSchema,
  type Role,
  type RuneStat,
  type SearchIndexEntry,
  SHARDS,
  type TierBracket,
  type TierRegion,
  type TiersResponse,
  tiersResponseSchema,
  type VsChampionsResponse,
  type VsResponse,
  vsChampionsResponseSchema,
  vsResponseSchema,
} from '@towerdive/shared'
import type {
  ChampionStatic,
  ItemPageData,
  ItemsStatic,
  LiveStatic,
  PatchStart,
  RunePageData,
  RunesStatic,
  ShardPageData,
} from '@towerdive/ui'
import { DD, ddStatic, json, skinsOf, splashSkinNamesOf, splashSkinOf } from './dd.ts'
import {
  buildSearchIndex,
  coreReplacingBoots,
  exactSuggestion,
  isShopItem,
  itemCategory,
  itemRarity,
  itemStats,
  mainRoles,
  patchesBack,
  patchStart,
  plainText,
  richText,
  runeStats,
  shardStats,
  topChampions,
} from './pure.ts'

/** Where the towerdive api lives: the web server's `API_URL`, the desktop's `VITE_API_URL`. */
export type ClientConfig = { apiUrl: string }

export type ChampionPageData = {
  data: ChampionStatic
  builds: MergedBuild[]
  /** Every role's newest two stored patches, for the patch comparison. */
  patches: PatchStat[]
  patchStarts: PatchStart[]
}
/** Data Dragon id → display name, for every champion. */
export type ChampionNames = Record<string, string>
export type VsPageData = {
  vs: VsResponse
  a: { id: string; key: number; name: string }
  b: { id: string; key: number; name: string }
  names: ChampionNames
}
export type Player = { platform: string; riotId: string }

// `me` is "euw/Name-TAG" ("me": primary linked account or League client); keep it to that shape before it reaches the api.
const meParam = (me: unknown) =>
  typeof me === 'string' && /^[a-z]{2,4}\/[^/?#&]{3,40}$/.test(me) ? `&me=${encodeURIComponent(me)}` : ''
const patchParam = (p: unknown) => (typeof p === 'string' && /^\d+\.\d+$/.test(p) ? `&patch=${p}` : '')

// shortcut: per-process cache like ddStatic; move to Redis if we scale out.
let indexCache: { at: number; degraded: { on: boolean }; data: Promise<SearchIndexEntry[]> } | undefined

async function championNames() {
  const dd = await ddStatic()
  return { dd, champions: Object.fromEntries(dd.champions.map((c) => [Number(c.key), { id: c.id, name: c.name }])) }
}
const names = async (): Promise<ChampionNames> =>
  Object.fromEntries((await ddStatic()).champions.map((c) => [c.id, c.name]))

/**
 * Every page's data: the towerdive api at `apiUrl` plus Data Dragon, shaped for the `@towerdive/ui` pages.
 * Browser-safe (plain `fetch`): the web server wraps it in server functions, the desktop calls it directly.
 */
export function createClient({ apiUrl }: ClientConfig) {
  const api = apiUrl.replace(/\/+$/, '')
  async function get<T>(path: string, parse: (x: unknown) => T): Promise<T> {
    const res = await fetch(`${api}${path}`)
    if (!res.ok) throw new Error(`${path.split('?')[0]} → ${res.status}`)
    return parse(await res.json())
  }
  const playerPath = (d: Player) => `${api}/profiles/${encodeURIComponent(d.platform)}/${encodeURIComponent(d.riotId)}`

  /** Never throws: bad input, a slow or failing api all give `[]`. */
  async function suggest(platform: string, query: string): Promise<ProfileSuggestion[]> {
    const q = profileSearchQuerySchema.safeParse({ platform, q: query })
    if (!q.success) return []
    try {
      const url = `${api}/search/profiles?${new URLSearchParams({ platform: q.data.platform, q: q.data.q })}`
      const res = await fetch(url, { signal: AbortSignal.timeout(1500) })
      if (!res.ok) return []
      const body = profileSuggestionSchema.array().safeParse(await res.json())
      return body.success ? body.data : []
    } catch {
      return []
    }
  }

  /** Spell and rune names/art for the live page (Data Dragon only). */
  async function liveArt(): Promise<LiveStatic> {
    const dd = await ddStatic()
    const runes: LiveStatic['runes'] = {}
    for (const st of dd.styles) {
      runes[st.id] = { name: st.name, icon: st.icon }
      for (const r of st.slots[0]?.runes ?? []) runes[r.id] = { name: r.name, icon: r.icon }
    }
    const spells = Object.fromEntries(dd.spells.map((sp) => [Number(sp.key), { name: sp.name, image: sp.image.full }]))
    const champions = Object.fromEntries(dd.champions.map((c) => [Number(c.key), { id: c.id, name: c.name }]))
    return { version: dd.version, spells, runes, champions }
  }

  return {
    /** Champion page: Data Dragon names/art for the ids its builds use + the merged builds. null = unknown champion. */
    async getChampionPage(champion: string): Promise<ChampionPageData | null> {
      const dd = await ddStatic()
      const id = champion.toLowerCase()
      const c = dd.champions.find((x) => x.id.toLowerCase() === id)
      if (!c) return null
      const [res, full] = await Promise.all([
        json<{ builds: unknown[]; patches?: PatchStat[] }>(`${api}/builds/${c.key}`),
        json<{ data: Record<string, { spells: { name: string; image: { full: string } }[] }> }>(
          `${DD}/cdn/${dd.version}/data/en_US/champion/${c.id}.json`,
        ),
      ])
      // Boots stay in their own block; u.gg and Blitz also list them in the core path, so swap them for a real item.
      const isBoots = (id: number) => itemCategory(dd.items[String(id)] ?? { name: '' }) === 'boots'
      const builds = res.builds.map((b) => {
        const build = mergedBuildSchema.parse(b)
        const slotItems = (slot: number) =>
          build.itemSlots.filter((r) => r.value.slot === slot).map((r) => r.value.item)
        const anyItems = build.items.map((o) => o.value)
        const variants = build.variants.map((v) => {
          const coreBoots = v.coreItems.filter(isBoots)
          const nonBoots = v.coreItems.filter((id) => !isBoots(id))
          const boots = v.boots.length ? v.boots : coreBoots
          return { ...v, coreItems: nonBoots.length ? nonBoots : v.coreItems, boots }
        })
        return {
          ...build,
          coreItems: coreReplacingBoots(build.coreItems, { isBoots, slotItems, anyItems }),
          variants,
        }
      })
      const patches = res.patches ?? []
      const patchStarts = [...new Set(patches.flatMap((p) => patchesBack(p.patch)))].flatMap((patch) => {
        const date = patchStart(patch)
        return date ? [{ patch, date }] : []
      })
      const spells = full.data[c.id]?.spells ?? []
      const ability = (i: number) => ({ name: spells[i]?.name ?? '', image: spells[i]?.image.full ?? '' })
      const itemIds = new Set(
        builds.flatMap((b) => [
          ...b.starterItems.flatMap((o) => o.value),
          ...b.coreItems.flatMap((o) => o.value),
          ...b.boots.map((o) => o.value),
          ...b.situationalItems.map((o) => o.value),
          ...b.itemSlots.map((o) => o.value.item),
          ...b.items.map((o) => o.value),
          ...b.variants.flatMap((v) => [...v.starterItems, ...v.coreItems, ...v.boots, ...v.situationalItems]),
        ]),
      )
      const runes: ChampionStatic['runes'] = {}
      const trees: ChampionStatic['trees'] = {}
      for (const s of dd.styles) {
        runes[s.id] = { name: s.name, icon: s.icon }
        trees[s.id] = s.slots.map((sl) => sl.runes.map((r) => r.id))
        for (const sl of s.slots) for (const r of sl.runes) runes[r.id] = { name: r.name, icon: r.icon }
      }
      return {
        builds,
        patches,
        patchStarts,
        data: {
          version: dd.version,
          champion: { id: c.id, key: Number(c.key), name: c.name, title: c.title },
          items: Object.fromEntries([...itemIds].map((id) => [id, dd.items[id]?.name ?? `Item ${id}`])),
          itemTags: Object.fromEntries([...itemIds].map((id) => [id, dd.items[id]?.tags ?? []])),
          runes,
          trees,
          spells: Object.fromEntries(dd.spells.map((s) => [Number(s.key), { name: s.name, image: s.image.full }])),
          abilities: { Q: ability(0), W: ability(1), E: ability(2), R: ability(3) },
        },
      }
    },

    /** Items page: every item's win rate overall and by buy slot + names, art version and shop categories. */
    async getItemsPage(): Promise<{ items: ItemStat[]; slots: ItemSlotStat[]; data: ItemsStatic }> {
      const [res, dd] = await Promise.all([
        json<{ items: ItemStat[]; slots: ItemSlotStat[] }>(`${api}/stats/items`),
        ddStatic(),
      ])
      const items: ItemsStatic['items'] = {}
      for (const [id, it] of Object.entries(dd.items)) {
        items[Number(id)] = { name: it.name, cat: itemCategory(it), gold: it.gold?.total ?? 0 }
      }
      return { ...res, data: { version: dd.version, items } }
    },

    /** Runes page: every rune and shard's win rate + names, art and tree positions from Data Dragon. */
    async getRunesPage(): Promise<{ runes: RuneStat[]; data: RunesStatic }> {
      const [res, dd] = await Promise.all([json<{ runes: RuneStat[] }>(`${api}/stats/runes`), ddStatic()])
      const runes: RunesStatic['runes'] = {}
      for (const [ti, style] of dd.styles.entries())
        for (const [row, slot] of style.slots.entries())
          for (const [i, r] of slot.runes.entries())
            runes[r.id] = { name: r.name, icon: r.icon, tree: style.name, row, order: ti * 1000 + row * 100 + i }
      return { runes: res.runes, data: { runes } }
    },

    /** The static search entries (champions, shop items, runes, stat shards); fetched once and cached. */
    getSearchIndex(): Promise<SearchIndexEntry[]> {
      if (indexCache && Date.now() - indexCache.at < (indexCache.degraded.on ? 60_000 : 3_600_000))
        return indexCache.data
      // A degraded index (no roles) is only kept a minute so it picks the roles up once the api answers.
      const degraded = { on: false }
      const data = (async () => {
        const dd = await ddStatic()
        // Main roles from the stored tier list (Emerald+ Global); without it (api down, nothing stored) champions show their title.
        const roles = await json<{ rows: { championId: string; role: Role; games: number }[] }>(
          `${api}/tiers?role=ALL&bracket=EMERALD_PLUS&region=GLOBAL`,
          AbortSignal.timeout(1500),
        ).then(
          (t) => mainRoles(t.rows),
          () => null,
        )
        degraded.on = !roles
        return buildSearchIndex(dd, roles ?? {})
      })()
      indexCache = { at: Date.now(), degraded, data }
      data.catch(() => (indexCache = undefined))
      return data
    },

    /** The profile Background picker's skin strip: skins with their own splash, default first ("Default" named). */
    async getChampionSkins(id: string): Promise<{ num: number; name: string }[]> {
      const dd = await ddStatic()
      const skins = await splashSkinNamesOf(dd.version, id)
      return skins.map((s) => (s.num === 0 ? { num: 0, name: 'Default' } : s))
    },

    /** Home's splash: a random champion and a random one of its skins (default only when the skin list fails). */
    async getHomeSplash(): Promise<{ id: string; skin: number } | null> {
      const dd = await ddStatic()
      const c = dd.champions[Math.floor(Math.random() * dd.champions.length)]
      if (!c) return null
      const skins = await skinsOf(dd.version, c.id).catch(() => [0])
      return { id: c.id, skin: skins[Math.floor(Math.random() * skins.length)] ?? 0 }
    },

    /**
     * The end-game card's art for an LCU champion key + skin num: the Data Dragon id/name and the splash skin
     * (chroma → parent skin; a failed skin lookup → 0) with its name (the champion's for the base skin). null for a key
     * Data Dragon doesn't know.
     */
    async getChampionArt(
      key: number,
      skinNum: number,
    ): Promise<{ id: string; name: string; skin: number; skinName: string } | null> {
      const { dd, champions } = await championNames()
      const c = champions[key]
      if (!c) return null
      const s = skinNum ? await splashSkinOf(dd.version, c.id, skinNum).catch(() => null) : null
      return { ...c, skin: s?.num ?? 0, skinName: s && s.name !== 'default' ? s.name : c.name }
    },

    /** Stored-profile suggestions for the search box. Never throws. */
    searchProfiles: (platform: string, q: string) => suggest(platform, q),

    /** "Me"'s stored suggestion row (rank + season record), or null when it isn't stored. Never throws. */
    async getMeSuggestion(platform: string, gameName: string, tagLine: string): Promise<ProfileSuggestion | null> {
      const rows = await suggest(platform, `${gameName}#${tagLine}`.toLowerCase())
      return exactSuggestion(rows, gameName, tagLine)
    },

    /** The live Data Dragon version, for static art URLs. */
    getDdVersion: async () => (await ddStatic()).version,

    /** Item names by id for icons that only know an id (match rows). */
    async getEntityNames(): Promise<{ items: Record<number, string> }> {
      const dd = await ddStatic()
      return { items: Object.fromEntries(Object.entries(dd.items).map(([id, it]) => [Number(id), it.name])) }
    },

    /** Item page: Data Dragon info + build path + stats from the api. null = unknown item id. */
    async getItemPage(id: number): Promise<(ItemPageData & { slug: string }) | null> {
      const { dd, champions } = await championNames()
      const it = dd.items[String(id)]
      if (!it) return null
      const [res, top] = await Promise.all([
        json<{ items: ItemStat[]; slots: ItemSlotStat[]; patch?: string | null }>(`${api}/stats/items`),
        json<ChampionStatsResponse>(`${api}/stats/items/${id}/champions`),
      ])
      const ref = (key: string): ItemPageData['from'] => {
        const x = dd.items[key]
        return x
          ? [{ id: Number(key), slug: entitySlug(Number(key), x.name), name: x.name, cost: x.gold?.total ?? 0 }]
          : []
      }
      const into = [...new Set(it.into ?? [])].flatMap((k) => (dd.items[k] && isShopItem(dd.items[k]) ? ref(k) : []))
      return {
        version: dd.version,
        patch: res.patch ?? null,
        id,
        slug: entitySlug(id, it.name),
        name: it.name,
        cost: it.gold?.total ?? 0,
        category: itemCategory(it),
        rarity: itemRarity(it, into.length),
        description: richText(it.description ?? ''),
        from: (it.from ?? []).flatMap(ref),
        into,
        ...itemStats(res.items, res.slots, id),
        champions: topChampions(top.champions, champions),
      }
    },

    /** Rune page: Data Dragon info, the runes in its row and stats from the api. null = unknown rune id. */
    async getRunePage(id: number): Promise<(RunePageData & { slug: string }) | null> {
      const { dd, champions } = await championNames()
      for (const style of dd.styles)
        for (const [row, slot] of style.slots.entries()) {
          const rune = slot.runes.find((r) => r.id === id)
          if (!rune) continue
          const [res, top] = await Promise.all([
            json<{ runes: RuneStat[] }>(`${api}/stats/runes`),
            json<ChampionStatsResponse>(`${api}/stats/runes/${id}/champions`),
          ])
          const keystones = new Set(dd.styles.flatMap((s) => s.slots[0]?.runes.map((r) => r.id) ?? []))
          const statOf = runeStats(
            res.runes,
            slot.runes.map((r) => r.id),
            (rid) => keystones.has(rid),
          )
          return {
            id,
            slug: entitySlug(id, rune.name),
            name: rune.name,
            tree: style.name,
            row,
            icon: rune.icon,
            description: plainText(rune.longDesc),
            stat: statOf(id),
            sameRow: slot.runes.map((r) => ({
              id: r.id,
              name: r.name,
              icon: r.icon,
              current: r.id === id,
              ...statOf(r.id),
            })),
            champions: topChampions(top.champions, champions),
          }
        }
      return null
    },

    /** Stat shard page: per-row stats and top champions. null = not a stat shard id. */
    async getShardPage(id: number): Promise<ShardPageData | null> {
      const shard = SHARDS[id]
      if (!shard) return null
      const { dd, champions } = await championNames()
      const keystones = new Set(dd.styles.flatMap((s) => s.slots[0]?.runes.map((r) => r.id) ?? []))
      const [res, ...tops] = await Promise.all([
        json<{ runes: RuneStat[] }>(`${api}/stats/runes`),
        ...shard.rows.map((r) => json<ChampionStatsResponse>(`${api}/stats/runes/${id}/champions?shard=${r}`)),
      ])
      return {
        id,
        name: shard.name,
        description: shard.description,
        icon: `perk-images/StatMods/${shard.icon}.png`,
        rows: shardStats(res.runes, id, (rid) => keystones.has(rid)),
        champions: topChampions(
          tops.flatMap((t) => t.champions),
          champions,
        ),
      }
    },

    /** Every role's rows for one bracket × region × patch (the page filters roles client-side) + champion names. */
    async getTierList(d: {
      bracket: TierBracket
      region: TierRegion
      patch?: string | undefined
      me?: string | undefined
    }): Promise<{ res: TiersResponse; names: ChampionNames }> {
      const q = `bracket=${d.bracket}&region=${d.region}${patchParam(d.patch)}${meParam(d.me)}`
      const [res, n] = await Promise.all([get(`/tiers?role=ALL&${q}`, (x) => tiersResponseSchema.parse(x)), names()])
      return { res, names: n }
    },

    /** One champion's lane matchups in a role (Global · Emerald+, like the builds). */
    async getMatchups(d: {
      championKey: number
      role: Role
      me?: string | undefined
    }): Promise<{ res: MatchupsResponse; names: ChampionNames }> {
      const [res, n] = await Promise.all([
        get(`/matchups/${Math.trunc(d.championKey)}?role=${d.role}${meParam(d.me)}`, (x) =>
          matchupsResponseSchema.parse(x),
        ),
        names(),
      ])
      return { res, names: n }
    },

    /** The vs page: both champions from Data Dragon ids, then the pair from the api. null = unknown champion. */
    async getVs(d: {
      champion: string
      opponent: string
      role?: Role | undefined
      me?: string | undefined
    }): Promise<VsPageData | null> {
      const dd = await ddStatic()
      const find = (id: string) => dd.champions.find((c) => c.id.toLowerCase() === id.toLowerCase())
      const [a, b] = [find(d.champion), find(d.opponent)]
      if (!a || !b) return null
      const role = d.role ? `role=${d.role}` : ''
      const vs = await get(`/matchups/${a.key}/${b.key}?${role}${meParam(d.me)}`, (x) => vsResponseSchema.parse(x))
      const side = (c: typeof a) => ({ id: c.id, key: Number(c.key), name: c.name })
      return { vs, a: side(a), b: side(b), names: Object.fromEntries(dd.champions.map((c) => [c.id, c.name])) }
    },

    /** Stored profile + refresh state; the api queues a refresh when it's missing or stale. */
    async getProfile(d: Player): Promise<ProfileResponse> {
      const res = await fetch(playerPath(d))
      if (!res.ok) throw new Error(`profile → ${res.status}`)
      return profileResponseSchema.parse(await res.json())
    },

    /** The Update button. Resolves false while the 2-minute cooldown runs. */
    /** Your ranked record vs each enemy champion this season, lane record in `role` (champ select). Never refreshes. */
    getVsChampions(d: Player & { role: Role }): Promise<VsChampionsResponse> {
      return get(
        `/profiles/${encodeURIComponent(d.platform)}/${encodeURIComponent(d.riotId)}/vs-champions?role=${d.role}`,
        (x) => vsChampionsResponseSchema.parse(x),
      )
    },

    /** Desktop end-of-game: the game's exact LP (unverified until the server reconciles it). Never throws. */
    async reportLp(r: LpReport): Promise<boolean> {
      try {
        const res = await fetch(`${api}/lp-reports`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(r),
        })
        return res.ok
      } catch {
        return false
      }
    },

    async refreshProfile(d: Player): Promise<boolean> {
      const res = await fetch(`${playerPath(d)}/refresh`, { method: 'POST' })
      if (res.status === 429) return false
      if (!res.ok) throw new Error(`refresh → ${res.status}`)
      return true
    },

    /** Is this player in a game (profile button)? One cached spectator check via the worker. null on any failure. */
    async getLiveStatus(d: Player): Promise<LiveResponse | null> {
      try {
        const res = await fetch(`${api}/live/${encodeURIComponent(d.platform)}/${encodeURIComponent(d.riotId)}`)
        return res.ok ? liveResponseSchema.parse(await res.json()) : null
      } catch {
        return null
      }
    },

    /** Spell and rune names/art for the live page (Data Dragon only). */
    getLiveArt: liveArt,

    /** The live game page: the full check (ranks, records, mastery) + art. Throws when the api is down. */
    async getLiveGame(d: Player): Promise<{ res: LiveResponse; art: LiveStatic }> {
      const [res, art] = await Promise.all([
        get(`/live/${encodeURIComponent(d.platform)}/${encodeURIComponent(d.riotId)}?full=1`, (x) =>
          liveResponseSchema.parse(x),
        ),
        liveArt(),
      ])
      return { res, art }
    },

    async getMatchDetail(d: Player & { matchId: string }): Promise<MatchDetail> {
      const res = await fetch(`${playerPath(d)}/matches/${encodeURIComponent(d.matchId)}`)
      if (!res.ok) throw new Error(`match → ${res.status}`)
      return matchDetailSchema.parse(await res.json())
    },
  }
}

export type Client = ReturnType<typeof createClient>
