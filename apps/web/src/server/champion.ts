import { createServerFn } from '@tanstack/react-start'
import { type MergedBuild, mergedBuildSchema } from '@towerdive/shared'
import type { ChampionStatic } from '@towerdive/ui'

const DD = 'https://ddragon.leagueoflegends.com'

export async function json<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`GET ${url} → ${res.status}`)
  return res.json() as Promise<T>
}

type DdChampion = { id: string; key: string; name: string; title: string }
type DdRuneStyle = {
  id: number
  name: string
  icon: string
  slots: { runes: { id: number; name: string; icon: string }[] }[]
}
type DdStatic = {
  version: string
  champions: DdChampion[]
  items: Record<string, { name: string }>
  styles: DdRuneStyle[]
  spells: { key: string; name: string; image: { full: string } }[]
}

// shortcut: per-process cache refreshed hourly; fine for one web container, move to Redis if we scale out.
let cache: { at: number; data: Promise<DdStatic> } | undefined
export function ddStatic(): Promise<DdStatic> {
  if (cache && Date.now() - cache.at < 3_600_000) return cache.data
  const data = (async () => {
    const [version] = await json<string[]>(`${DD}/api/versions.json`)
    const base = `${DD}/cdn/${version}/data/en_US`
    const [champions, items, styles, spells] = await Promise.all([
      json<{ data: Record<string, DdChampion> }>(`${base}/champion.json`),
      json<{ data: Record<string, { name: string }> }>(`${base}/item.json`),
      json<DdRuneStyle[]>(`${base}/runesReforged.json`),
      json<{ data: Record<string, DdStatic['spells'][number]> }>(`${base}/summoner.json`),
    ])
    return {
      version: version ?? '',
      champions: Object.values(champions.data),
      items: items.data,
      styles,
      spells: Object.values(spells.data),
    }
  })()
  cache = { at: Date.now(), data }
  data.catch(() => (cache = undefined)) // don't cache a failed fetch
  return data
}

export type ChampionPageData = { data: ChampionStatic; builds: MergedBuild[] }

/** Champion page: Data Dragon names/art for the ids its builds use + the merged builds from the api. */
export const getChampionPage = createServerFn({ method: 'GET' })
  .validator((d: { champion: string }) => {
    // Data Dragon ids are letters/digits only ("MonkeyKing", "KSante"); reject anything else before it reaches a URL.
    if (typeof d.champion !== 'string' || !/^[a-z0-9]{1,40}$/i.test(d.champion)) throw new Error('bad champion')
    return { champion: d.champion.toLowerCase() }
  })
  .handler(async ({ data: { champion } }): Promise<ChampionPageData | null> => {
    const dd = await ddStatic()
    const c = dd.champions.find((x) => x.id.toLowerCase() === champion)
    if (!c) return null
    const api = process.env.API_URL ?? 'http://localhost:3000'
    const [res, full] = await Promise.all([
      json<{ builds: unknown[] }>(`${api}/builds/${c.key}`),
      json<{ data: Record<string, { spells: { name: string; image: { full: string } }[] }> }>(
        `${DD}/cdn/${dd.version}/data/en_US/champion/${c.id}.json`,
      ),
    ])
    const builds = res.builds.map((b) => mergedBuildSchema.parse(b))
    const spells = full.data[c.id]?.spells ?? []
    const ability = (i: number) => ({ name: spells[i]?.name ?? '', image: spells[i]?.image.full ?? '' })
    const itemIds = new Set(
      builds.flatMap((b) => [
        ...b.starterItems.flatMap((o) => o.value),
        ...b.coreItems.flatMap((o) => o.value),
        ...b.boots.map((o) => o.value),
        ...b.situationalItems.map((o) => o.value),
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
      data: {
        version: dd.version,
        champion: { id: c.id, key: Number(c.key), name: c.name, title: c.title },
        items: Object.fromEntries([...itemIds].map((id) => [id, dd.items[id]?.name ?? `Item ${id}`])),
        runes,
        trees,
        spells: Object.fromEntries(dd.spells.map((s) => [Number(s.key), { name: s.name, image: s.image.full }])),
        abilities: { Q: ability(0), W: ability(1), E: ability(2), R: ability(3) },
      },
    }
  })
