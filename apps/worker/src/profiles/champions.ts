import type { ChampionLookup } from './merge.ts'

const DD = 'https://ddragon.leagueoflegends.com'
let cache: { at: number; lookup: Promise<ChampionLookup> } | undefined

/** Champion key → Data Dragon id/name from the latest patch, cached for an hour per process. */
export function championLookup(): Promise<ChampionLookup> {
  if (cache && Date.now() - cache.at < 3_600_000) return cache.lookup
  const lookup = (async () => {
    const [version] = (await (await fetch(`${DD}/api/versions.json`)).json()) as string[]
    const res = await fetch(`${DD}/cdn/${version}/data/en_US/champion.json`)
    if (!res.ok) throw new Error(`ddragon champion.json → ${res.status}`)
    const { data } = (await res.json()) as { data: Record<string, { id: string; key: string; name: string }> }
    const byKey = new Map(Object.values(data).map((c) => [Number(c.key), { id: c.id, name: c.name }]))
    // A champion newer than Data Dragon's latest patch: keep the game, show a placeholder name.
    return (key: number) => byKey.get(key) ?? { id: String(key), name: 'Unknown champion' }
  })()
  cache = { at: Date.now(), lookup }
  lookup.catch(() => (cache = undefined))
  return lookup
}
