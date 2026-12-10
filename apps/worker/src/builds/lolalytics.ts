// PoC scraper (SPEC §2): private deploy only, replaced by the Riot crawler before public launch.
// Endpoint, Qwik serialisation and key table: docs/BUILD_SOURCES.md#lolalytics.
import { type BuildCandidate, type BuildSource, buildCandidateSchema, type Role } from '@towerdive/shared'
import { getJson, mainRoles } from './http.ts'

const LANES: Record<string, Role> = {
  top: 'TOP',
  jungle: 'JUNGLE',
  middle: 'MIDDLE',
  bottom: 'BOTTOM',
  support: 'UTILITY',
}
const SKILLS = ['', 'Q', 'W', 'E', 'R'] as const
/** Rune tree order lolalytics indexes `summary.pick.runes.page` by (the client's order, not id order). */
const STYLES = [8000, 8100, 8200, 8400, 8300] as const

/**
 * Qwik City route data: `_objs` holds every value once; objects and arrays refer to other entries
 * by base-36 index. Resolves recursively from `_entry`; control-char strings (undefined, QRLs) become undefined.
 */
export function decodeQwik(q: { _entry: string; _objs: unknown[] }): unknown {
  const cache = new Map<number, unknown>()
  const at = (ref: string): unknown => {
    const i = Number.parseInt(ref, 36)
    if (cache.has(i)) return cache.get(i)
    const v = q._objs[i]
    if (typeof v === 'string') {
      const s = v.charCodeAt(0) < 32 ? undefined : v
      cache.set(i, s)
      return s
    }
    if (v === null || typeof v !== 'object') return v
    const out: unknown = Array.isArray(v) ? [] : {}
    cache.set(i, out) // set before recursing so reference cycles terminate
    for (const [k, ref2] of Object.entries(v)) (out as Record<string, unknown>)[k] = at(ref2 as string)
    return out
  }
  return at(q._entry)
}

type Pick = {
  skillpriority: { id: string }
  skillorder: { id: number | string; n: number; wr: number }
  sums: { ids: number[]; n: number; wr: number }
  runes: {
    n: number
    wr: number
    page: { pri: number; sec: number }
    set: { pri: number[]; sec: number[]; mod: number[] }
  }
  items: {
    start: { n: number; wr: number; set: number[] }
    core: { n: number; wr: number; set: number[] }
    item4: ItemOption[]
    item5: ItemOption[]
    item6: ItemOption[]
  }
}
type ItemOption = { id: number; n: number; wr: number }
export type LolalyticsBuild = {
  header: { patch: string; n: number; wr: number }
  summary: { pick: Pick }
  /** [itemId, wr, pickRate, games, avgMinute] */
  boots: [number, number, number, number, number][]
}
type Loaders = { loaders: Record<string, Record<string, unknown>> }

/** The loader holding `header` is the build data; the others hold nav / i18n / champion lists. */
export function findBuild(decoded: unknown): LolalyticsBuild {
  const build = Object.values((decoded as Loaders).loaders).find((l) => l && 'header' in l)
  if (!build) throw new Error('lolalytics: no build loader (header) in q-data')
  return build as unknown as LolalyticsBuild
}

/** Champion key → slug, from the `champPath` map every q-data page carries. */
export function champSlugs(decoded: unknown): Record<string, string> {
  const meta = Object.values((decoded as Loaders).loaders).find((l) => l && 'champPath' in l)
  if (!meta) throw new Error('lolalytics: no champPath in q-data')
  return meta.champPath as Record<string, string>
}

const wins = (n: number, wr: number) => Math.round((n * wr) / 100)
const sample = <T>(n: number, wr: number, value: T) => ({ games: n, wins: wins(n, wr), value })

export function parseLolalytics(championKey: number, role: Role, b: LolalyticsBuild): BuildCandidate {
  const { header: h, summary } = b
  const p = summary.pick
  const { runes, items } = p
  const situational = new Map<number, { games: number; wins: number }>()
  // Same as u.gg: summed across the 4th/5th/6th item slots, only used for ranking.
  for (const o of [...items.item4, ...items.item5, ...items.item6]) {
    const s = situational.get(o.id) ?? { games: 0, wins: 0 }
    situational.set(o.id, { games: s.games + o.n, wins: s.wins + wins(o.n, o.wr) })
  }
  const style = (i: number) => STYLES[i]
  return buildCandidateSchema.parse({
    source: 'lolalytics',
    championKey,
    role,
    patch: h.patch,
    games: h.n,
    wins: wins(h.n, h.wr),
    runes: [
      sample(runes.n, runes.wr, {
        primaryStyle: style(runes.page.pri),
        subStyle: style(runes.page.sec),
        perks: [...runes.set.pri, ...runes.set.sec],
        shards: runes.set.mod,
      }),
    ],
    spells: [sample(p.sums.n, p.sums.wr, p.sums.ids)],
    starterItems: [sample(items.start.n, items.start.wr, items.start.set)],
    coreItems: [sample(items.core.n, items.core.wr, items.core.set)],
    // 9999 = "no boots" placeholder row
    boots: b.boots.filter(([id]) => id !== 9999).map(([id, wr, , n]) => sample(n, wr, id)),
    situationalItems: [...situational].map(([value, s]) => ({ ...s, value })).sort((x, y) => y.games - x.games),
    skillOrder: [
      sample(p.skillorder.n, p.skillorder.wr, {
        levels: [...String(p.skillorder.id)].map((d) => SKILLS[Number(d)]),
        maxOrder: [...p.skillpriority.id],
      }),
    ],
  })
}

export const lolalyticsUrl = (slug: string, lane: string) =>
  `https://lolalytics.com/lol/${slug}/build/q-data.json?lane=${lane}&tier=emerald_plus`

export function createLolalytics(fetchJson: (url: string) => Promise<unknown> = getJson): BuildSource {
  let slugs: { at: number; map: Promise<Record<string, string>> } | undefined
  // Any champion page lists every champion's slug; Aatrox is just the bootstrap.
  const slugFor = async (championKey: number) => {
    if (!slugs || Date.now() - slugs.at > 3_600_000) {
      const map = fetchJson(lolalyticsUrl('aatrox', 'top')).then((q) => champSlugs(decodeQwik(q as never)))
      slugs = { at: Date.now(), map }
      map.catch(() => (slugs = undefined))
    }
    const slug = (await slugs.map)[String(championKey)]
    if (!slug) throw new Error(`lolalytics: no slug for champion ${championKey}`)
    return slug
  }
  return {
    id: 'lolalytics',
    async fetchChampion(championKey) {
      const slug = await slugFor(championKey)
      const out: { role: Role; build: LolalyticsBuild; games: number }[] = []
      for (const [lane, role] of Object.entries(LANES)) {
        const q = await fetchJson(lolalyticsUrl(slug, lane))
        try {
          const build = findBuild(decodeQwik(q as never))
          out.push({ role, build, games: build.header.n })
        } catch (e) {
          console.warn(`lolalytics ${championKey} ${lane} skipped: ${String(e)}`)
        }
      }
      return mainRoles(out).flatMap((o) => {
        try {
          return [parseLolalytics(championKey, o.role, o.build)]
        } catch (e) {
          console.warn(`lolalytics ${championKey} ${o.role} skipped: ${String(e)}`)
          return []
        }
      })
    },
  }
}

export const lolalytics = createLolalytics()
