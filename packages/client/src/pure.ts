import {
  type ChampionStat,
  type ItemSlotStat,
  type ItemStat,
  type Role,
  type RuneStat,
  type SearchIndexEntry,
  SHARDS,
  slugify,
} from '@towerdive/shared'
import type { ItemCategory, ItemPageData, TextPart } from '@towerdive/ui'

/** Data Dragon item.json entry (only what we read). */
export type DdItem = {
  name: string
  tags?: string[]
  gold?: { total: number; purchasable?: boolean }
  /** Summoner's Rift is map "11". */
  maps?: Record<string, boolean>
  inStore?: boolean
  description?: string
  from?: string[]
  into?: string[]
}

/** Shop category from Data Dragon tags (first match wins): ability power, then attack, then defense. */
export function itemCategory(item: DdItem): ItemCategory | null {
  const t = new Set(item.tags ?? [])
  if (t.has('Boots')) return 'boots'
  if (t.has('SpellDamage')) return 'ap'
  if (t.has('Damage') || t.has('CriticalStrike') || t.has('AttackSpeed')) return 'ad'
  if (t.has('Armor') || t.has('SpellBlock') || t.has('Health')) return 'def'
  return null
}

/**
 * Core paths with each boot swapped for a real item: the top non-boot item bought in that slot, else the most-bought
 * non-boot item. Paths that end up equal are summed. shortcut: a path with no free replacement keeps the gap.
 */
export function coreReplacingBoots<T extends { games: number; wins: number; score: number; value: number[] }>(
  core: T[],
  opts: { isBoots: (id: number) => boolean; slotItems: (slot: number) => number[]; anyItems: number[] },
): T[] {
  const out = new Map<string, T>()
  for (const o of core) {
    const value: number[] = []
    o.value.forEach((id, pos) => {
      if (!opts.isBoots(id)) {
        value.push(id)
        return
      }
      const taken = (c: number) => o.value.includes(c) || value.includes(c)
      const pick = [...opts.slotItems(pos + 1), ...opts.anyItems].find((c) => !opts.isBoots(c) && !taken(c))
      if (pick !== undefined) value.push(pick)
    })
    if (!value.length) continue
    const k = value.join()
    const m = out.get(k)
    out.set(
      k,
      m
        ? { ...m, games: m.games + o.games, wins: m.wins + o.wins, score: Math.min(1, m.score + o.score) }
        : { ...o, value },
    )
  }
  return [...out.values()].sort((a, b) => b.score - a.score)
}

/**
 * When a patch went live, for the chart boundary line. shortcut: no source gives patch dates, so this assumes
 * Riot's two-week cadence counted back from 16.24 (2026-12-03); only season 16 is known. Store the date with the patch instead.
 */
export function patchStart(patch: string): string | null {
  const [season, n] = patch.split('.').map(Number)
  if (season !== 16 || !n) return null
  const d = new Date(Date.UTC(2026, 11, 3))
  d.setUTCDate(d.getUTCDate() - 14 * (24 - n))
  return d.toISOString().slice(0, 10)
}

/** The newest patch and the ones before it in its season ("16.24" → 16.24, 16.23, 16.22, 16.21), so the chart can mark a patch change older than the stored patches. */
export function patchesBack(newest: string, count = 4): string[] {
  const [season, n] = newest.split('.').map(Number)
  if (!season || !n) return [newest]
  return Array.from({ length: Math.min(count, n) }, (_, i) => `${season}.${n - i}`)
}

const CATEGORY_LABEL: Record<ItemCategory, string> = {
  ad: 'Attack',
  ap: 'Ability power',
  def: 'Defense',
  boots: 'Boots',
}

/** Buyable on Summoner's Rift with a shop category (what the search lists and `/items` is about). */
export const isShopItem = (it: DdItem) =>
  it.gold?.purchasable === true && it.maps?.['11'] === true && it.inStore !== false && itemCategory(it) !== null

/** The id in a route param ("3031" or "3031-infinity-edge"); null when it doesn't start with digits. */
export function parseEntityId(param: string): number | null {
  const m = /^(\d{1,9})(?:-|$)/.exec(param)
  return m ? Number(m[1]) : null
}

/** Data Dragon descriptions are tag soup (`<mainText><stats>…<br>`): plain text, one line per `<br>`. */
export function plainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

const decode = (s: string) =>
  s
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')

/** Like `plainText`, but keeps `<attention>` stat values as `strong` parts (data, never HTML) so the UI can bold them. */
export function richText(html: string): TextPart[] {
  const parts: TextPart[] = []
  let strong = false
  for (const tok of html.split(/(<[^>]*>)/)) {
    if (tok.startsWith('<')) {
      if (/^<br\s*\/?>$/i.test(tok)) parts.push({ text: '\n' })
      else if (/^<attention[\s>]/i.test(tok)) strong = true
      else if (/^<\/attention>/i.test(tok)) strong = false
    } else if (tok) parts.push(strong ? { text: decode(tok), strong } : { text: decode(tok) })
  }
  const out: TextPart[] = []
  for (const p of parts) {
    const last = out.at(-1)
    if (last && !last.strong === !p.strong) last.text += p.text
    else out.push({ ...p })
  }
  for (const p of out) p.text = p.text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n')
  const first = out[0]
  if (first) first.text = first.text.trimStart()
  const last = out.at(-1)
  if (last) last.text = last.text.trimEnd()
  return out.filter((p) => p.text)
}

/** Shop tier from Data Dragon's build tree (it has no rarity field): `into` is limited to shop items by the caller. */
export function itemRarity(item: DdItem, into: number): string {
  const t = new Set(item.tags ?? [])
  if (t.has('Boots')) return 'Boots'
  if (t.has('Lane') || t.has('Jungle')) return 'Starter'
  if (into > 0) return item.from?.length ? 'Epic' : 'Basic'
  return item.from?.length ? 'Legendary' : 'Basic'
}

const ROLE_SHORT: Record<Role, string> = {
  TOP: 'Top',
  JUNGLE: 'Jungle',
  MIDDLE: 'Mid',
  BOTTOM: 'Bot',
  UTILITY: 'Support',
}

/** Data Dragon skin nums that have their own splash art: chromas (they carry `parentSkin`) have none. Always includes 0. */
export function splashSkins(skins: { num: number; parentSkin?: number }[]): number[] {
  const nums = skins.filter((s) => s.parentSkin === undefined).map((s) => s.num)
  return nums.includes(0) ? nums : [0, ...nums]
}

/** The skin whose splash to paint for a skin picked in champ select: chromas use their parent skin; unknown → 0. */
export function splashSkinFor(skins: { num: number; parentSkin?: number }[], num: number): number {
  const s = skins.find((x) => x.num === num)
  return s ? (s.parentSkin ?? s.num) : 0
}

/** Per champion id its main role (most games) plus the second when it has at least a quarter of that champion's games. */
export function mainRoles(rows: { championId: string; role: Role; games: number }[]): Record<string, Role[]> {
  const by = new Map<string, { role: Role; games: number }[]>()
  for (const r of rows) by.set(r.championId, [...(by.get(r.championId) ?? []), r])
  const out: Record<string, Role[]> = {}
  for (const [id, rs] of by) {
    const sorted = rs.filter((r) => r.games > 0).sort((a, b) => b.games - a.games)
    const total = sum(sorted)
    const [first, second] = sorted
    if (first) out[id] = second && second.games >= total / 4 ? [first.role, second.role] : [first.role]
  }
  return out
}

/** The static search entries: every champion, shop item, rune and stat shard (slim, shipped to the client once). */
export function buildSearchIndex(
  dd: {
    champions: { id: string; name: string; title: string }[]
    items: Record<string, DdItem>
    styles: { name: string; slots: { runes: { id: number; name: string; icon: string }[] }[] }[]
  },
  /** Main roles per champion id (`mainRoles`); a champion without any shows its title instead. */
  roles: Record<string, Role[]> = {},
): SearchIndexEntry[] {
  const out: SearchIndexEntry[] = dd.champions.map((c) => ({
    type: 'champion',
    id: c.id,
    name: c.name,
    meta: roles[c.id]?.map((r) => ROLE_SHORT[r]).join(' · ') || c.title,
    icon: c.id,
  }))
  for (const [id, it] of Object.entries(dd.items)) {
    const cat = itemCategory(it)
    if (!cat || !isShopItem(it)) continue
    out.push({
      type: 'item',
      id,
      name: it.name,
      meta: `${(it.gold?.total ?? 0).toLocaleString('en-US')}g · ${CATEGORY_LABEL[cat]}`,
      icon: id,
      slug: slugify(it.name),
    })
  }
  for (const style of dd.styles)
    for (const [row, slot] of style.slots.entries())
      for (const r of slot.runes)
        out.push({
          type: 'rune',
          id: String(r.id),
          name: r.name,
          meta: `${style.name} · ${row === 0 ? 'Keystone' : `Row ${row}`}`,
          icon: r.icon,
          slug: slugify(r.name),
        })
  for (const [id, s] of Object.entries(SHARDS))
    out.push({ type: 'shard', id, name: s.name, meta: 'Stat shard', icon: `perk-images/StatMods/${s.icon}.png` })
  return out
}

// The page types are the UI's (`@towerdive/ui`); derive the parts so there is one definition.
type PageStat = ItemPageData['stat']
type PageChampion = ItemPageData['champions'][number]

const pct = (wins: number, games: number) => (games ? (100 * wins) / games : null)
const sum = (rows: { games: number }[]) => rows.reduce((a, r) => a + r.games, 0)
/** Games-weighted win rate of a set of rows (what `/items` and `/runes` compare their ▲▼ to). */
const avgOf = (rows: { wins: number; games: number }[]) =>
  pct(
    rows.reduce((a, r) => a + r.wins, 0),
    sum(rows),
  )

const pageStat = (row: { wins: number; games: number } | undefined, total: number, avg: number | null): PageStat => ({
  win: row ? pct(row.wins, row.games) : null,
  pick: row && total ? (100 * row.games) / total : null,
  games: row?.games ?? 0,
  avgWin: avg,
})

/** An item's overall row, and its win rate per buy slot 1–5 (null win / minute = no games / no buy time). */
export function itemStats(items: ItemStat[], slots: ItemSlotStat[], id: number) {
  // Every game reaches a 1st item, so that sample is the "all games" an any-slot pick is out of (as on /items).
  const total = sum(slots.filter((s) => s.slot === 1)) || sum(items)
  return {
    stat: pageStat(
      items.find((i) => i.item === id),
      total,
      avgOf(items),
    ),
    slots: [1, 2, 3, 4, 5].map((slot) => {
      const r = slots.find((s) => s.item === id && s.slot === slot)
      return { slot, win: r ? pct(r.wins, r.games) : null, games: r?.games ?? 0, minute: r?.minute ?? null }
    }),
  }
}

/** Every game takes one keystone, so keystone games are "all games": the denominator of every rune / shard pick (as on /runes). */
const runeTotal = (runes: RuneStat[], isKeystone: (id: number) => boolean) =>
  sum(runes.filter((r) => !r.shard && isKeystone(r.id)))

/** A rune's stat per id, averaged against `rowIds`, the runes sharing its tree row. */
export function runeStats(runes: RuneStat[], rowIds: number[], isKeystone: (id: number) => boolean) {
  const total = runeTotal(runes, isKeystone)
  const row = runes.filter((r) => !r.shard && rowIds.includes(r.id))
  const avg = avgOf(row)
  return (id: number) =>
    pageStat(
      row.find((r) => r.id === id),
      total,
      avg,
    )
}

/** A shard's stat in each row; `offered` false = the row can't take it. */
export function shardStats(runes: RuneStat[], id: number, isKeystone: (id: number) => boolean) {
  const total = runeTotal(runes, isKeystone)
  return (['offense', 'flex', 'defense'] as const).map((slot) => ({
    slot,
    offered: SHARDS[id]?.rows.includes(slot) ?? false,
    ...pageStat(
      runes.find((r) => r.shard === slot && r.id === id),
      total,
      avgOf(runes.filter((r) => r.shard === slot)),
    ),
  }))
}

/** Champion + role rows summed (a shard's come from up to three rows), top `limit` by games, with names. */
export function topChampions(
  rows: ChampionStat[],
  champions: Record<number, { id: string; name: string }>,
  limit = 10,
): PageChampion[] {
  const by = new Map<string, ChampionStat>()
  for (const r of rows) {
    const k = `${r.championKey}-${r.role}`
    const m = by.get(k)
    by.set(k, m ? { ...m, games: m.games + r.games, wins: m.wins + r.wins } : r)
  }
  return [...by.values()]
    .flatMap((r) => {
      const c = champions[r.championKey]
      return c && r.games > 0
        ? [
            {
              championKey: r.championKey,
              championId: c.id,
              name: c.name,
              role: r.role,
              win: (100 * r.wins) / r.games,
              games: r.games,
            },
          ]
        : []
    })
    .sort((a, b) => b.games - a.games)
    .slice(0, limit)
}

/** The stored profile whose Riot ID is exactly this one: a prefix search for "name#EUW" can also return "#EUW1". */
export function exactSuggestion<T extends { gameName: string; tagLine: string }>(
  rows: T[],
  gameName: string,
  tagLine: string,
): T | null {
  const key = `${gameName}#${tagLine}`.toLowerCase()
  return rows.find((r) => `${r.gameName}#${r.tagLine}`.toLowerCase() === key) ?? null
}
