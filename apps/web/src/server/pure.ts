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
