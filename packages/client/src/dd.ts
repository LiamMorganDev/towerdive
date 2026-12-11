import { type DdItem, splashSkins } from './pure.ts'

export const DD = 'https://ddragon.leagueoflegends.com'

/** GET + JSON; a non-2xx status throws. */
export async function json<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, signal ? { signal } : {})
  if (!res.ok) throw new Error(`GET ${url} → ${res.status}`)
  return res.json() as Promise<T>
}

export type DdChampion = { id: string; key: string; name: string; title: string }
export type DdRuneStyle = {
  id: number
  name: string
  icon: string
  slots: { runes: { id: number; name: string; icon: string; longDesc: string }[] }[]
}
export type DdStatic = {
  version: string
  champions: DdChampion[]
  items: Record<string, DdItem>
  styles: DdRuneStyle[]
  spells: { key: string; name: string; image: { full: string } }[]
}

// shortcut: per-process (per-window on desktop) cache refreshed hourly; fine for one web container, move to Redis if we scale out.
let cache: { at: number; data: Promise<DdStatic> } | undefined
/** The live Data Dragon version and its champion, item, rune and summoner spell data. */
export function ddStatic(): Promise<DdStatic> {
  if (cache && Date.now() - cache.at < 3_600_000) return cache.data
  const data = (async () => {
    const [version] = await json<string[]>(`${DD}/api/versions.json`)
    const base = `${DD}/cdn/${version}/data/en_US`
    const [champions, items, styles, spells] = await Promise.all([
      json<{ data: Record<string, DdChampion> }>(`${base}/champion.json`),
      json<{ data: Record<string, DdItem> }>(`${base}/item.json`),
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

// shortcut: per-process cache like ddStatic (skins only change on a patch); move to Redis if we scale out.
const skinCache = new Map<string, Promise<number[]>>()
/** A champion's skin nums that have their own splash art. */
export function skinsOf(version: string, id: string): Promise<number[]> {
  const key = `${version}/${id}`
  let p = skinCache.get(key)
  if (!p) {
    p = json<{ data: Record<string, { skins: { num: number; parentSkin?: number }[] }> }>(
      `${DD}/cdn/${version}/data/en_US/champion/${id}.json`,
      AbortSignal.timeout(1500),
    ).then((r) => splashSkins(Object.values(r.data)[0]?.skins ?? []))
    p.catch(() => skinCache.delete(key))
    skinCache.set(key, p)
  }
  return p
}
