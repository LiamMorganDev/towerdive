import { type PlatformSlug, type ProfileSuggestion, platformBySlug, type SearchIndexEntry } from '@towerdive/shared'
import { platformLabel, rankName } from '../lib/format.ts'

export type RowType = 'champion' | 'item' | 'rune' | 'shard' | 'player'

/** One dropdown row. `icon` by type: champion id, item id, art path under Data Dragon `cdn/img/`, or a profile icon id. */
export type Row = {
  key: string
  type: RowType
  id: string
  name: string
  meta: string
  icon: string
  href: string
  /** The typed Riot ID row ("Open this Riot ID on EUW"): a player row that isn't a stored profile. */
  typed?: boolean
}

export const TYPE_LABEL: Record<RowType, string> = {
  champion: 'Champion',
  item: 'Item',
  rune: 'Rune',
  shard: 'Shard',
  player: 'Player',
}
/** Ties on match quality go champions > items > runes > shards > players. */
const TYPE_ORDER: Record<RowType, number> = { champion: 0, item: 1, rune: 2, shard: 3, player: 4 }

/** Lower-case, accents and apostrophes/dots dropped, spaces collapsed: "Kai'Sa" and "kaisa" meet, "Rabadon’s" = "rabadons". */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/['’.]/g, '').replace(/\s+/g, ' ').trim()
}

/** 0 = name starts with it, 1 = a later word starts with it, 2 = contains it, null = no match. Both sides folded. */
export function matchScore(name: string, q: string): 0 | 1 | 2 | null {
  if (!q) return null
  if (name.startsWith(q)) return 0
  if (name.includes(` ${q}`)) return 1
  return name.includes(q) ? 2 : null
}

export type Prepared = { entry: SearchIndexEntry; folded: string }
const prepared = new WeakMap<SearchIndexEntry[], Prepared[]>()
/** Folds every name once per index (the index is a shared array, so the cache is per array). */
export function prepare(entries: SearchIndexEntry[]): Prepared[] {
  let p = prepared.get(entries)
  if (!p) {
    p = entries.map((entry) => ({ entry, folded: fold(entry.name) }))
    prepared.set(entries, p)
  }
  return p
}

/** Profile page URL: `/profile/<region slug>/<Name-TAG>` (the tag is everything after the last dash). */
export const profileHref = (platform: PlatformSlug, gameName: string, tagLine: string) =>
  `/profile/${platform}/${encodeURIComponent(`${gameName}-${tagLine}`)}`

export function entryRow(e: SearchIndexEntry): Row {
  const href =
    e.type === 'champion'
      ? `/champions/${e.id.toLowerCase()}`
      : e.type === 'item'
        ? `/items/${e.id}-${e.slug ?? ''}`
        : e.type === 'rune'
          ? `/runes/${e.id}-${e.slug ?? ''}`
          : `/runes/shards/${e.id}`
  return { key: `${e.type}:${e.id}`, type: e.type, id: e.id, name: e.name, meta: e.meta, icon: e.icon, href }
}

const slugByPlatform = Object.fromEntries(Object.entries(platformBySlug).map(([s, p]) => [p, s])) as Record<
  string,
  PlatformSlug
>
export const platformSlugOf = (platform: string): PlatformSlug => slugByPlatform[platform] ?? 'euw'

export function playerRow(p: ProfileSuggestion): Row {
  const region = platformLabel[p.platform] ?? p.platform
  const slug = platformSlugOf(p.platform)
  return {
    key: `player:${slug}/${p.gameName}#${p.tagLine}`.toLowerCase(),
    type: 'player',
    id: `${slug}/${p.gameName}#${p.tagLine}`,
    name: `${p.gameName}#${p.tagLine}`,
    meta: `${region} · Lv ${p.summonerLevel} · ${p.rank ? rankName(p.rank) : 'Unranked'}`,
    icon: String(p.profileIconId),
    href: profileHref(slug, p.gameName, p.tagLine),
  }
}

/** Keeps the Riot ID rules the navbar search always had: name and tag of 3+ chars, and says what's missing. */
export function parseRiotId(text: string): { id: { gameName: string; tagLine: string } } | { error: string } {
  const [gameName = '', tagLine = ''] = text.trim().split('#')
  if (gameName.length < 3 || tagLine.length < 3)
    return { error: gameName ? 'Add the tag, like Name#EUW' : 'Type a Riot ID, like Name#EUW' }
  return { id: { gameName, tagLine } }
}

export function typedRow(id: { gameName: string; tagLine: string }, region: PlatformSlug): Row {
  return {
    key: `typed:${region}/${id.gameName}#${id.tagLine}`.toLowerCase(),
    type: 'player',
    id: `${region}/${id.gameName}#${id.tagLine}`,
    name: `${id.gameName}#${id.tagLine}`,
    meta: `Open this Riot ID on ${region.toUpperCase()}`,
    icon: '',
    href: profileHref(region, id.gameName, id.tagLine),
    typed: true,
  }
}

/** Entity matches for the text (never when it holds `#`: that is a Riot ID), best first. */
export function searchEntries(index: Prepared[], text: string, limit = 7): Row[] {
  const q = fold(text)
  if (!q || text.includes('#')) return []
  const hits: { row: Row; score: number }[] = []
  for (const { entry, folded } of index) {
    const score = matchScore(folded, q)
    if (score !== null) hits.push({ row: entryRow(entry), score })
  }
  return hits
    .sort(compare)
    .slice(0, limit)
    .map((h) => h.row)
}

function compare(a: { row: Row; score: number }, b: { row: Row; score: number }) {
  return (
    a.score - b.score ||
    TYPE_ORDER[a.row.type] - TYPE_ORDER[b.row.type] ||
    a.row.name.length - b.row.name.length ||
    a.row.name.localeCompare(b.row.name)
  )
}

/**
 * The ranked list for typed text. With `#` the typed Riot ID ("Open … on EUW") comes first, then stored profiles.
 * Otherwise entities and stored profiles share one list ordered by match quality, ties by type.
 */
export function rankRows(
  text: string,
  index: Prepared[] | null,
  players: ProfileSuggestion[],
  region: PlatformSlug,
): { rows: Row[]; idError: string | null } {
  const t = text.trim()
  const prefix = t.toLowerCase()
  const platform = platformBySlug[region]
  const stored = players
    // Results can lag the keystrokes: keep only the ones the text still prefixes.
    .filter((p) => p.platform === platform && `${p.gameName}#${p.tagLine}`.toLowerCase().startsWith(prefix))
    .map(playerRow)
  if (t.includes('#')) {
    const parsed = parseRiotId(t)
    if ('error' in parsed) return { rows: stored.slice(0, 5), idError: parsed.error }
    const typed = typedRow(parsed.id, region)
    return {
      rows: [typed, ...stored.filter((r) => r.key !== typed.key.replace('typed:', 'player:'))].slice(0, 6),
      idError: null,
    }
  }
  const entities = index ? searchEntries(index, t) : []
  const scored = [
    ...entities.map((row) => ({ row, score: matchScore(fold(row.name), fold(t)) ?? 3 })),
    ...stored.slice(0, 3).map((row) => ({ row, score: 0 })),
  ]
  return { rows: scored.sort(compare).map((s) => s.row), idError: null }
}
