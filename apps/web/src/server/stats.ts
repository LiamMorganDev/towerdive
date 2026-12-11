import { createServerFn } from '@tanstack/react-start'
import {
  type ChampionStatsResponse,
  entitySlug,
  type ItemSlotStat,
  type ItemStat,
  type ProfileSuggestion,
  profileSearchQuerySchema,
  profileSuggestionSchema,
  type Role,
  type RuneStat,
  type SearchIndexEntry,
  SHARDS,
} from '@towerdive/shared'
import type { ItemPageData, ItemsStatic, RunePageData, RunesStatic, ShardPageData } from '@towerdive/ui'
import { ddStatic, json } from './champion.ts'
import {
  buildSearchIndex,
  exactSuggestion,
  isShopItem,
  itemCategory,
  itemRarity,
  itemStats,
  mainRoles,
  plainText,
  richText,
  runeStats,
  shardStats,
  splashSkins,
  topChampions,
} from './pure.ts'

const api = () => process.env.API_URL ?? 'http://localhost:3000'

async function championNames() {
  const dd = await ddStatic()
  return { dd, champions: Object.fromEntries(dd.champions.map((c) => [Number(c.key), { id: c.id, name: c.name }])) }
}

/** Items page: every item's win rate overall and by buy slot + names, art version and shop categories. */
export const getItemsPage = createServerFn({ method: 'GET' }).handler(
  async (): Promise<{ items: ItemStat[]; slots: ItemSlotStat[]; data: ItemsStatic }> => {
    const [res, dd] = await Promise.all([
      json<{ items: ItemStat[]; slots: ItemSlotStat[] }>(`${api()}/stats/items`),
      ddStatic(),
    ])
    const items: ItemsStatic['items'] = {}
    for (const [id, it] of Object.entries(dd.items)) {
      items[Number(id)] = { name: it.name, cat: itemCategory(it), gold: it.gold?.total ?? 0 }
    }
    return { ...res, data: { version: dd.version, items } }
  },
)

/** Runes page: every rune and shard's win rate + names, art and tree positions from Data Dragon. */
export const getRunesPage = createServerFn({ method: 'GET' }).handler(
  async (): Promise<{ runes: RuneStat[]; data: RunesStatic }> => {
    const [res, dd] = await Promise.all([json<{ runes: RuneStat[] }>(`${api()}/stats/runes`), ddStatic()])
    const runes: RunesStatic['runes'] = {}
    for (const [ti, style] of dd.styles.entries())
      for (const [row, slot] of style.slots.entries())
        for (const [i, r] of slot.runes.entries())
          runes[r.id] = { name: r.name, icon: r.icon, tree: style.name, row, order: ti * 1000 + row * 100 + i }
    return { runes: res.runes, data: { runes } }
  },
)

const int = (v: unknown, max = 1e9) => {
  const n = Number(v)
  if (!Number.isInteger(n) || n < 1 || n > max) throw new Error('bad id')
  return n
}

/** The static search entries (champions, shop items, runes, stat shards); ships to the client once. */
export const getSearchIndex = createServerFn({ method: 'GET' }).handler((): Promise<SearchIndexEntry[]> => {
  if (indexCache && Date.now() - indexCache.at < (indexCache.degraded.on ? 60_000 : 3_600_000)) return indexCache.data
  // A degraded index (no roles) is only kept a minute so it picks the roles up once the api answers.
  const degraded = { on: false }
  const data = (async () => {
    const dd = await ddStatic()
    // Main roles from the stored tier list (Emerald+ Global); without it (api down, nothing stored) champions show their title.
    const roles = await json<{ rows: { championId: string; role: Role; games: number }[] }>(
      `${api()}/tiers?role=ALL&bracket=EMERALD_PLUS&region=GLOBAL`,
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
})
// shortcut: per-process cache like ddStatic (skins only change on a patch); move to Redis if we scale out.
const skinCache = new Map<string, Promise<number[]>>()
function skinsOf(version: string, id: string): Promise<number[]> {
  const key = `${version}/${id}`
  let p = skinCache.get(key)
  if (!p) {
    p = json<{ data: Record<string, { skins: { num: number; parentSkin?: number }[] }> }>(
      `https://ddragon.leagueoflegends.com/cdn/${version}/data/en_US/champion/${id}.json`,
      AbortSignal.timeout(1500),
    ).then((r) => splashSkins(Object.values(r.data)[0]?.skins ?? []))
    p.catch(() => skinCache.delete(key))
    skinCache.set(key, p)
  }
  return p
}

/** Home's splash: a random champion and a random one of its skins (default only when the skin list fails). */
export const getHomeSplash = createServerFn({ method: 'GET' }).handler(
  async (): Promise<{ id: string; skin: number } | null> => {
    const dd = await ddStatic()
    const c = dd.champions[Math.floor(Math.random() * dd.champions.length)]
    if (!c) return null
    const skins = await skinsOf(dd.version, c.id).catch(() => [0])
    return { id: c.id, skin: skins[Math.floor(Math.random() * skins.length)] ?? 0 }
  },
)

// shortcut: per-process cache like ddStatic; move to Redis if we scale out.
let indexCache: { at: number; degraded: { on: boolean }; data: Promise<SearchIndexEntry[]> } | undefined

/** Never throws: bad input, a slow or failing api all give `[]`. */
async function suggest(platform: string, query: string): Promise<ProfileSuggestion[]> {
  const q = profileSearchQuerySchema.safeParse({ platform, q: query })
  if (!q.success) return []
  try {
    const url = `${api()}/search/profiles?${new URLSearchParams({ platform: q.data.platform, q: q.data.q })}`
    const res = await fetch(url, { signal: AbortSignal.timeout(1500) })
    if (!res.ok) return []
    const body = profileSuggestionSchema.array().safeParse(await res.json())
    return body.success ? body.data : []
  } catch {
    return []
  }
}

/** Stored-profile suggestions for the search box. Never throws. */
export const searchProfiles = createServerFn({ method: 'GET' })
  .validator((d: { platform: string; q: string }) => ({ platform: String(d.platform), q: String(d.q) }))
  .handler(({ data }) => suggest(data.platform, data.q))

/** The "This is me" profile's stored suggestion row (rank + season record), or null when it isn't stored. Never throws. */
export const getMeSuggestion = createServerFn({ method: 'GET' })
  .validator((d: { platform: string; gameName: string; tagLine: string }) => ({
    platform: String(d.platform),
    gameName: String(d.gameName),
    tagLine: String(d.tagLine),
  }))
  .handler(async ({ data }): Promise<ProfileSuggestion | null> => {
    const rows = await suggest(data.platform, `${data.gameName}#${data.tagLine}`.toLowerCase())
    return exactSuggestion(rows, data.gameName, data.tagLine)
  })

/** The live Data Dragon version, for static art URLs (root route). */
export const getDdVersion = createServerFn({ method: 'GET' }).handler(async () => (await ddStatic()).version)

/** Item and rune names by id for icons that only know an id (match rows); replaces fetching Data Dragon in the browser. */
export const getEntityNames = createServerFn({ method: 'GET' }).handler(
  async (): Promise<{ items: Record<number, string> }> => {
    const dd = await ddStatic()
    return {
      items: Object.fromEntries(Object.entries(dd.items).map(([id, it]) => [Number(id), it.name])),
    }
  },
)

/** Item page: Data Dragon info + build path + stats from the api. null = unknown item id. */
export const getItemPage = createServerFn({ method: 'GET' })
  .validator((d: { id: number }) => ({ id: int(d.id) }))
  .handler(async ({ data: { id } }): Promise<(ItemPageData & { slug: string }) | null> => {
    const { dd, champions } = await championNames()
    const it = dd.items[String(id)]
    if (!it) return null
    const [res, top] = await Promise.all([
      json<{ items: ItemStat[]; slots: ItemSlotStat[]; patch?: string | null }>(`${api()}/stats/items`),
      json<ChampionStatsResponse>(`${api()}/stats/items/${id}/champions`),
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
  })

/** Rune page: Data Dragon info, the runes in its row and stats from the api. null = unknown rune id. */
export const getRunePage = createServerFn({ method: 'GET' })
  .validator((d: { id: number }) => ({ id: int(d.id) }))
  .handler(async ({ data: { id } }): Promise<(RunePageData & { slug: string }) | null> => {
    const { dd, champions } = await championNames()
    for (const style of dd.styles)
      for (const [row, slot] of style.slots.entries()) {
        const rune = slot.runes.find((r) => r.id === id)
        if (!rune) continue
        const [res, top] = await Promise.all([
          json<{ runes: RuneStat[] }>(`${api()}/stats/runes`),
          json<ChampionStatsResponse>(`${api()}/stats/runes/${id}/champions`),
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
  })

/** Stat shard page: per-row stats and top champions. null = not a stat shard id. */
export const getShardPage = createServerFn({ method: 'GET' })
  .validator((d: { id: number }) => ({ id: int(d.id) }))
  .handler(async ({ data: { id } }): Promise<ShardPageData | null> => {
    const shard = SHARDS[id]
    if (!shard) return null
    const { dd, champions } = await championNames()
    const keystones = new Set(dd.styles.flatMap((s) => s.slots[0]?.runes.map((r) => r.id) ?? []))
    const [res, ...tops] = await Promise.all([
      json<{ runes: RuneStat[] }>(`${api()}/stats/runes`),
      ...shard.rows.map((r) => json<ChampionStatsResponse>(`${api()}/stats/runes/${id}/champions?shard=${r}`)),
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
  })
