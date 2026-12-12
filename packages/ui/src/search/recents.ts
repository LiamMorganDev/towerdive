import { LOCAL_KEYS, pushSetting } from '../settings/sync.ts'
import type { Row, RowType } from './search-index.ts'

const KEY = LOCAL_KEYS.searchRecents
const MAX = 5
const TYPES: RowType[] = ['champion', 'item', 'rune', 'shard', 'player']

const isRow = (v: unknown): v is Row => {
  const r = v as Partial<Row> | null
  return (
    !!r &&
    TYPES.includes(r.type as RowType) &&
    typeof r.key === 'string' &&
    typeof r.id === 'string' &&
    typeof r.name === 'string' &&
    typeof r.meta === 'string' &&
    typeof r.icon === 'string' &&
    typeof r.href === 'string' &&
    /^\/(?!\/)/.test(r.href)
  )
}

/** Last searches, newest first. Every storage touch is guarded: blocked storage (private window) means no recents. */
export function readRecents(): Row[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(v) ? v.filter(isRow).slice(0, MAX) : []
  } catch {
    return []
  }
}

function write(rows: Row[]): Row[] {
  try {
    localStorage.setItem(KEY, JSON.stringify(rows))
  } catch {}
  pushSetting({ searchRecents: rows.map(({ typed: _t, ...r }) => r) })
  return rows
}

/** A typed Riot ID is stored as a normal player (its key loses the `typed:` prefix) so it de-duplicates with stored profiles. */
export function addRecent(row: Row): Row[] {
  const { typed: _typed, ...rest } = row
  const entry: Row = { ...rest, key: row.key.replace(/^typed:/, 'player:') }
  return write([entry, ...readRecents().filter((r) => r.key !== entry.key)].slice(0, MAX))
}

export function removeRecent(key: string): Row[] {
  return write(readRecents().filter((r) => r.key !== key))
}
