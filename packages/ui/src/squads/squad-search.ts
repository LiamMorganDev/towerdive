// Squad page filters ⇄ URL search params (web + desktop routes). The owner's default queue/season/lineup size apply when
// the URL omits `q` / `season` / `min` (`with` replaces the size); a param equal to the default is left out, one that
// differs (even "ALL" / "all" / `min=2`) is written.
import {
  type QueueFilter,
  queueFilterSchema,
  SQUAD_MEMBERS_MAX,
  SQUAD_MEMBERS_MIN,
  type SquadFilters,
  type SquadSeasonFilter,
  squadSeasonFilterSchema,
} from '@towerdive/shared'

export type SquadSearch = {
  with?: string | undefined
  exact?: 1 | undefined
  min?: number | undefined
  q?: QueueFilter | undefined
  season?: SquadSeasonFilter | undefined
}

const sizeOf = (min: number | undefined) => (min && min > SQUAD_MEMBERS_MIN ? min : undefined)

/** `min` undefined = 2+. */
export type SquadFilterDefaults = { q: QueueFilter; season: SquadSeasonFilter; min: number | undefined }
export const NO_SQUAD_DEFAULTS: SquadFilterDefaults = { q: 'ALL', season: 'all', min: undefined }

/** The squad's preset (owner's Edit look); unset parts fall back to every queue / this + last season / 2+. */
export const squadDefaults = (
  squad:
    | {
        defaultQueue: QueueFilter | null
        defaultSeason: SquadSeasonFilter | null
        defaultMin: number | null
        members: readonly unknown[]
      }
    | null
    | undefined,
): SquadFilterDefaults => ({
  q: squad?.defaultQueue ?? 'ALL',
  season: squad?.defaultSeason ?? 'all',
  // Capped at the squad size, so "All 5" still means everyone after a member leaves.
  min: sizeOf(squad?.defaultMin ? Math.min(squad.defaultMin, squad.members.length) : undefined),
})

/** True when a default fills in a part the URL left out (the loaders refetch with it). */
export const usesSquadDefaults = (s: SquadSearch, d: SquadFilterDefaults): boolean =>
  (!s.q && d.q !== 'ALL') || (!s.season && d.season !== 'all') || (!s.min && !s.with && d.min !== undefined)

export function parseSquadSearch(search: Record<string, unknown>): SquadSearch {
  const out: SquadSearch = {}
  if (typeof search.with === 'string' && search.with.trim()) {
    out.with = search.with
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .join(',')
  }
  if (search.exact === '1' || search.exact === 1 || search.exact === true) out.exact = 1
  const minNum = Number(search.min)
  if (Number.isInteger(minNum) && minNum >= SQUAD_MEMBERS_MIN && minNum <= SQUAD_MEMBERS_MAX) out.min = minNum
  const q = queueFilterSchema.safeParse(search.q)
  if (q.success) out.q = q.data
  const season = squadSeasonFilterSchema.safeParse(search.season)
  if (season.success) out.season = season.data
  return out
}

export function toSquadFilters(s: SquadSearch, defaults: SquadFilterDefaults = NO_SQUAD_DEFAULTS): SquadFilters {
  return {
    with: s.with ? s.with.split(',').filter(Boolean) : [],
    exact: s.exact === 1,
    min: sizeOf(s.min ?? (s.with ? undefined : defaults.min)),
    q: s.q ?? defaults.q,
    season: s.season ?? defaults.season,
  }
}

export function toSquadSearch(f: SquadFilters, defaults: SquadFilterDefaults = NO_SQUAD_DEFAULTS): SquadSearch {
  return {
    with: f.with.length > 0 ? f.with.join(',') : undefined,
    exact: f.exact && f.with.length >= 2 ? 1 : undefined,
    min: f.with.length > 0 || sizeOf(f.min) === defaults.min ? undefined : (sizeOf(f.min) ?? SQUAD_MEMBERS_MIN),
    q: f.q !== defaults.q ? f.q : undefined,
    season: f.season !== defaults.season ? f.season : undefined,
  }
}
