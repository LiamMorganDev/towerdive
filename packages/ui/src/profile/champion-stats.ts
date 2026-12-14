import type { ChampionPoolEntry, RankedQueue, Role } from '@towerdive/shared'

export type QueuePick = 'ALL' | RankedQueue
export type RolePick = 'ALL' | Role
export type SortKey = 'games' | 'wr' | 'kda' | 'cs' | 'csm' | 'damage' | 'gold'
export type SortDir = 'desc' | 'asc'

/** One champion under the current filter: summed totals across queues (and roles under ALL). */
export type ChampionRow = {
  championId: string
  championName: string
  /** Most-played role among the summed entries. */
  role: Role
  games: number
  wins: number
  /** Games whose source gave totals; 0 = every stat is "—". */
  statGames: number
  kills: number
  deaths: number
  assists: number
  cs: number
  damage: number
  gold: number
  doubleKills: number
  tripleKills: number
  quadraKills: number
  pentaKills: number
  /** CS and seconds of the games that also carry game time (CS/min). */
  timedCs: number
  seconds: number
}

/** Per-game values the table shows; null = the source didn't give it ("—"). */
export type ChampionView = ChampionRow & {
  wr: number
  kda: number | null
  avgKills: number | null
  avgDeaths: number | null
  avgAssists: number | null
  avgCs: number | null
  csm: number | null
  avgDamage: number | null
  avgGold: number | null
}

const sumBy = (entries: ChampionPoolEntry[], pick: (e: ChampionPoolEntry) => number) =>
  entries.reduce((a, e) => a + pick(e), 0)

/** Sums entries into one row. shortcut: a champion whose queues mix stat/no-stat sources averages over the stat games only. */
function sumRow(entries: ChampionPoolEntry[]): ChampionRow {
  const first = entries[0] as ChampionPoolEntry
  const byRole = Map.groupBy(entries, (e) => e.role)
  const role = [...byRole].sort((a, b) => sumBy(b[1], (e) => e.games) - sumBy(a[1], (e) => e.games))[0]?.[0]
  const st = entries.filter((e) => e.stats)
  const s = (k: keyof NonNullable<ChampionPoolEntry['stats']>) => sumBy(st, (e) => e.stats?.[k] ?? 0)
  const timed = st.filter((e) => e.stats?.seconds)
  return {
    championId: first.championId,
    championName: first.championName,
    role: role ?? first.role,
    games: sumBy(entries, (e) => e.games),
    wins: sumBy(entries, (e) => e.wins),
    statGames: sumBy(st, (e) => e.games),
    kills: s('kills'),
    deaths: s('deaths'),
    assists: s('assists'),
    cs: s('cs'),
    damage: s('damage'),
    gold: s('gold'),
    doubleKills: s('doubleKills'),
    tripleKills: s('tripleKills'),
    quadraKills: s('quadraKills'),
    pentaKills: s('pentaKills'),
    timedCs: sumBy(timed, (e) => e.stats?.cs ?? 0),
    seconds: sumBy(timed, (e) => e.stats?.seconds ?? 0),
  }
}

export function view(r: ChampionRow): ChampionView {
  const per = (n: number) => (r.statGames ? n / r.statGames : null)
  return {
    ...r,
    wr: r.games ? r.wins / r.games : 0,
    kda: r.statGames ? (r.kills + r.assists) / Math.max(1, r.deaths) : null,
    avgKills: per(r.kills),
    avgDeaths: per(r.deaths),
    avgAssists: per(r.assists),
    avgCs: per(r.cs),
    csm: r.seconds ? r.timedCs / (r.seconds / 60) : null,
    avgDamage: per(r.damage),
    avgGold: per(r.gold),
  }
}

/** Champions tab rows: one per champion, summed over the picked queue(s) and role(s). */
export function championRows(pool: ChampionPoolEntry[], queue: QueuePick, role: RolePick): ChampionView[] {
  const picked = pool.filter((e) => (queue === 'ALL' || e.queue === queue) && (role === 'ALL' || e.role === role))
  return [...Map.groupBy(picked, (e) => e.championId).values()].map((es) => view(sumRow(es)))
}

/** Overview side panel: one row per champion + role across all ranked queues, most games first. */
export function poolByChampionRole(pool: ChampionPoolEntry[]): ChampionView[] {
  return [...Map.groupBy(pool, (e) => `${e.championId}|${e.role}`).values()]
    .map((es) => view(sumRow(es)))
    .sort((a, b) => b.games - a.games)
}

const SORT_VALUE: Record<SortKey, (v: ChampionView) => number | null> = {
  games: (v) => v.games,
  wr: (v) => v.wr,
  kda: (v) => v.kda,
  cs: (v) => v.avgCs,
  csm: (v) => v.csm,
  damage: (v) => v.avgDamage,
  gold: (v) => v.avgGold,
}

/** Sorted copy; "—" (null) rows go last in both directions, ties by games then name. */
export function sortRows(rows: ChampionView[], key: SortKey, dir: SortDir): ChampionView[] {
  const val = SORT_VALUE[key]
  const sign = dir === 'desc' ? -1 : 1
  return [...rows].sort((a, b) => {
    const x = val(a)
    const y = val(b)
    if (x === null || y === null) return x === y ? b.games - a.games : x === null ? 1 : -1
    return (x - y) * sign || b.games - a.games || a.championName.localeCompare(b.championName)
  })
}

/** The table's Total row: games, overall win rate and KDA (over the games with stats). */
export function totals(rows: ChampionView[]) {
  const sum = (k: 'games' | 'wins' | 'kills' | 'deaths' | 'assists' | 'statGames') => rows.reduce((a, r) => a + r[k], 0)
  return {
    games: sum('games'),
    wr: sum('games') ? sum('wins') / sum('games') : 0,
    kda: sum('statGames') ? (sum('kills') + sum('assists')) / Math.max(1, sum('deaths')) : null,
  }
}

/** Games per ranked queue, for the empty-queue jump ("See Solo/Duo (142 games)"). */
export function gamesByQueue(pool: ChampionPoolEntry[]): Record<RankedQueue, number> {
  const out: Record<RankedQueue, number> = { RANKED_SOLO: 0, RANKED_FLEX: 0, RANKED_5S: 0 }
  for (const e of pool) out[e.queue] += e.games
  return out
}
