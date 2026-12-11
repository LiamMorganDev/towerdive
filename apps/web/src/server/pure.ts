import type { ItemCategory } from '@towerdive/ui'

/** Data Dragon item.json entry (only what we read). */
export type DdItem = { name: string; tags?: string[]; gold?: { total: number } }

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
