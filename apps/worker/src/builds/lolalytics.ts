// PoC scraper (SPEC §2): private deploy only, replaced by the Riot crawler before public launch.
// Endpoint, Qwik serialisation and key table: docs/BUILD_SOURCES.md#lolalytics.
import {
  type BuildCandidate,
  type BuildSource,
  buildCandidateSchema,
  type Role,
  type ShardSlot,
} from '@towerdive/shared'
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
/** [itemId, wr, pickRate, games, avgMinute] */
type ItemRow = [number, number, number, number, number]
const RANKS = ['all', 'emerald', 'diamond_plus'] as const
type Graph = { dates: string[] } & Record<'wr' | 'pr' | 'br' | 'n', Record<(typeof RANKS)[number], number[]>>
export type LolalyticsBuild = {
  header: { patch: string; n: number; wr: number }
  summary: { pick: Pick }
  boots: ItemRow[]
  // The blocks below are optional: a thin lane's page may omit them.
  /** Completed item bought as the 1st…5th item. */
  item1?: ItemRow[]
  item2?: ItemRow[]
  item3?: ItemRow[]
  item4?: ItemRow[]
  item5?: ItemRow[]
  popularItem?: ItemRow[]
  /** Rune id (shards of the flex row end in "f") → [[pickRate, wr, games]]. */
  runes?: { stats: Record<string, [number, number, number][]> }
  graph?: Graph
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

const OFFENSE_SHARDS = new Set([5005, 5007, 5008])
/** Checked against live q-data (12 champions) and Blitz's shard rows: the same ids sit in the same rows. */
const FLEX_ONLY_SHARDS = new Set([5010])

/** Rune stats key → rune id + shard row; shards are the 50xx ids, flex ones carry an "f" suffix (5010 only exists there). */
function runeKey(key: string): { id: number; shard?: ShardSlot } {
  const id = Number.parseInt(key, 10)
  if (id < 5000 || id >= 6000) return { id }
  return {
    id,
    shard: key.endsWith('f') || FLEX_ONLY_SHARDS.has(id) ? 'flex' : OFFENSE_SHARDS.has(id) ? 'offense' : 'defense',
  }
}

/** Daily points for all ranks and Emerald+ (= emerald + diamond_plus, combined by games; lolalytics has no emerald_plus series). */
function history(g: Graph | undefined) {
  if (!g) return { all: [], emerald_plus: [] }
  const point = (i: number, ranks: readonly (typeof RANKS)[number][]) => {
    // Each rank's pick rate is n / its total games, so total = n / pr; ban rate averages over the same totals.
    const parts = ranks.map((r) => {
      const n = g.n[r][i] ?? 0
      const pr = g.pr[r][i] ?? 0
      return { n, wr: g.wr[r][i] ?? 0, br: g.br[r][i] ?? 0, total: pr > 0 ? (n * 100) / pr : 0 }
    })
    const n = parts.reduce((s, p) => s + p.n, 0)
    const total = parts.reduce((s, p) => s + p.total, 0)
    const avg = (f: (p: (typeof parts)[number]) => number, by: number) =>
      by > 0 ? Math.round((parts.reduce((s, p) => s + f(p), 0) / by) * 100) / 100 : 0
    return {
      date: g.dates[i],
      games: n,
      wr: avg((p) => p.wr * p.n, n),
      pr: avg((p) => p.n * 100, total),
      br: avg((p) => p.br * p.total, total),
    }
  }
  const series = (ranks: readonly (typeof RANKS)[number][]) => g.dates.map((_, i) => point(i, ranks))
  return { all: series(['all']), emerald_plus: series(['emerald', 'diamond_plus']) }
}

type Extras = 'itemSlots' | 'items' | 'runeStats' | 'history'
/**
 * The richer stat blocks are optional extras: each is built and validated on its own, and a malformed one
 * (missing graph rank, wins > games, item id 0) becomes empty with a warning instead of dropping the whole role.
 */
function extra<K extends Extras>(where: string, key: K, build: () => unknown) {
  const schema = buildCandidateSchema.shape[key]
  try {
    return schema.parse(build())
  } catch (e) {
    console.warn(`lolalytics ${key} skipped (${where}): ${String(e)}`)
    return schema.parse(undefined) // the schema default: empty
  }
}

export function parseLolalytics(championKey: number, role: Role, b: LolalyticsBuild): BuildCandidate {
  const at = `${championKey} ${role}`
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
    itemSlots: extra(at, 'itemSlots', () =>
      [b.item1, b.item2, b.item3, b.item4, b.item5].flatMap((rows, i) =>
        (rows ?? []).map(([item, wr, , n, minute]) => sample(n, wr, { slot: i + 1, item, minute: minute ?? null })),
      ),
    ),
    items: extra(at, 'items', () => (b.popularItem ?? []).map(([id, wr, , n]) => sample(n, wr, id))),
    runeStats: extra(at, 'runeStats', () =>
      Object.entries(b.runes?.stats ?? {}).map(([key, rows]) => ({
        // A rune can sit in several rows (e.g. primary and secondary tree): sum them.
        games: rows.reduce((s, [, , n]) => s + n, 0),
        wins: rows.reduce((s, [, wr, n]) => s + wins(n, wr), 0),
        value: runeKey(key),
      })),
    ),
    history: extra(at, 'history', () => history(b.graph)),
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

/** Champion key → lolalytics slug, cached for an hour. Any champion page lists every slug; Aatrox is the bootstrap. */
export function lolalyticsSlugs(fetchJson: (url: string) => Promise<unknown> = getJson) {
  let slugs: { at: number; map: Promise<Record<string, string>> } | undefined
  return async (championKey: number) => {
    if (!slugs || Date.now() - slugs.at > 3_600_000) {
      const map = fetchJson(lolalyticsUrl('aatrox', 'top')).then((q) => champSlugs(decodeQwik(q as never)))
      slugs = { at: Date.now(), map }
      map.catch(() => (slugs = undefined))
    }
    const slug = (await slugs.map)[String(championKey)]
    if (!slug) throw new Error(`lolalytics: no slug for champion ${championKey}`)
    return slug
  }
}

export function createLolalytics(fetchJson: (url: string) => Promise<unknown> = getJson): BuildSource {
  const slugFor = lolalyticsSlugs(fetchJson)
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
