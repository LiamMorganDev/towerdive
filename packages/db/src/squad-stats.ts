import {
  type Queue,
  queueFilterOf,
  queueFilterSchema,
  ROLE_ORDER,
  type Role,
  SQUAD_BEST_MIN_GAMES,
  SQUAD_ENEMY_MIN_GAMES,
  type SquadCombo,
  type SquadEnemy,
  type SquadFilters,
  type SquadLineup,
  type SquadMember,
  type SquadMemberRef,
  type SquadMemberStats,
  type SquadMode,
  type SquadPair,
  type SquadQueueGroup,
  type SquadRecentGame,
  type SquadRecentMember,
  type SquadTotals,
  squadRiotIdKey,
  type Team,
} from '@towerdive/shared'
import type { matchParticipants } from './schema.ts'

type ParticipantRow = typeof matchParticipants.$inferSelect

export type SquadMatchParticipant = Pick<
  ParticipantRow,
  | 'puuid'
  | 'gameName'
  | 'tagLine'
  | 'profileIconId'
  | 'championId'
  | 'championName'
  | 'team'
  | 'role'
  | 'win'
  | 'kills'
  | 'deaths'
  | 'assists'
  | 'damage'
>

/** One stored match with all its participants, fed to `squadStats`. */
export type SquadMatchRow = {
  matchId: string
  queue: Queue
  season: number
  startedAt: Date
  durationSec: number
  remake: boolean
  participants: SquadMatchParticipant[]
}

export type SquadStatsResult = {
  availableQueues: SquadQueueGroup[]
  availableSeasons: number[]
  totals: SquadTotals
  members: SquadMemberStats[]
  pairs: SquadPair[]
  lineups: SquadLineup[]
  modes: SquadMode[]
  combos: SquadCombo[]
  enemies: SquadEnemy[]
  recent: SquadRecentGame[]
}

const ROLE_RANK = new Map<Role, number>(ROLE_ORDER.map((r, i) => [r, i]))
const QUEUE_ORDER = new Map<string, number>(queueFilterSchema.options.map((q, i) => [q, i]))

const roleRank = (r: Role | null) => (r ? (ROLE_RANK.get(r) ?? 99) : 99)
const round1 = (n: number) => Math.round(n * 10) / 10
const round2 = (n: number) => Math.round(n * 100) / 100
const pct = (wins: number, games: number) => (games > 0 ? round1((wins / games) * 100) : 0)

const toRef = (m: SquadMember): SquadMemberRef => ({
  riotIdKey: m.riotIdKey,
  slug: m.slug,
  gameName: m.gameName,
  tagLine: m.tagLine,
  profileIconId: m.profileIconId,
})

type ResolvedGame = {
  row: SquadMatchRow
  queueGroup: SquadQueueGroup
  squadTeam: Team
  win: boolean
  teamDamage: number
  squadPlayers: { memberIndex: number; member: SquadMember; p: SquadMatchParticipant }[]
  enemies: SquadMatchParticipant[]
}

/**
 * Pure squad analytics over stored matches (SPEC §3.1).
 * A squad game is any match where 2+ squad members (matched by puuid, or lowercased Riot ID fallback for null-puuid
 * u.gg rows) played on the same team. Remakes are excluded from win rates and W/L, counted in `totals.remakes`, and
 * kept in `recent`.
 */
export function squadStats(
  members: readonly SquadMember[],
  rows: readonly SquadMatchRow[],
  filters: SquadFilters,
): SquadStatsResult {
  const byPuuid = new Map<string, number>()
  const byKey = new Map<string, number>()
  const byRiotIdKey = new Map<string, string>()
  const bySlug = new Map<string, string[]>()
  members.forEach((m, i) => {
    if (m.puuid) byPuuid.set(m.puuid, i)
    const lowerKey = m.riotIdKey.toLowerCase()
    byKey.set(lowerKey, i)
    byRiotIdKey.set(lowerKey, m.riotIdKey)
    const lowerSlug = m.slug.toLowerCase()
    const list = bySlug.get(lowerSlug) ?? []
    list.push(m.riotIdKey)
    bySlug.set(lowerSlug, list)
  })

  // 1. Find all squad games (2+ members on the same team)
  const allGames: ResolvedGame[] = []
  const seasonSet = new Set<number>()

  for (const row of rows) {
    const blue: ResolvedGame['squadPlayers'] = []
    const red: ResolvedGame['squadPlayers'] = []
    const seenBlue = new Set<number>()
    const seenRed = new Set<number>()

    for (const p of row.participants) {
      const idx = (p.puuid ? byPuuid.get(p.puuid) : undefined) ?? byKey.get(squadRiotIdKey(p.gameName, p.tagLine))
      if (idx === undefined) continue
      const member = members[idx]
      if (!member) continue
      if (p.team === 'BLUE' && !seenBlue.has(idx)) {
        seenBlue.add(idx)
        blue.push({ memberIndex: idx, member, p })
      } else if (p.team === 'RED' && !seenRed.has(idx)) {
        seenRed.add(idx)
        red.push({ memberIndex: idx, member, p })
      }
    }

    let squadTeam: Team | null = null
    let squadPlayers: ResolvedGame['squadPlayers'] = []
    if (blue.length >= 2 && blue.length >= red.length) {
      squadTeam = 'BLUE'
      squadPlayers = blue
    } else if (red.length >= 2) {
      squadTeam = 'RED'
      squadPlayers = red
    }
    if (!squadTeam) continue

    squadPlayers.sort((a, b) => a.memberIndex - b.memberIndex)
    const teamDamage = row.participants
      .filter((p) => p.team === squadTeam)
      .reduce((acc, p) => acc + Math.max(0, p.damage), 0)
    const enemies = row.participants.filter((p) => p.team !== squadTeam)
    seasonSet.add(row.season)
    allGames.push({
      row,
      queueGroup: queueFilterOf(row.queue),
      squadTeam,
      win: squadPlayers[0]?.p.win ?? false,
      teamDamage,
      squadPlayers,
      enemies,
    })
  }

  const availableSeasons = [...seasonSet].sort((a, b) => b - a)

  // 2. Season filter
  const targetSeason =
    filters.season === 'this' ? availableSeasons[0] : filters.season === 'last' ? availableSeasons[1] : undefined
  const seasonGames =
    filters.season === 'all'
      ? allGames
      : targetSeason === undefined
        ? []
        : allGames.filter((g) => g.row.season === targetSeason)

  const queueSet = new Set<SquadQueueGroup>()
  for (const g of seasonGames) queueSet.add(g.queueGroup)
  const availableQueues = [...queueSet].sort((a, b) => (QUEUE_ORDER.get(a) ?? 99) - (QUEUE_ORDER.get(b) ?? 99))

  // 3. Queue + lineup filter
  const requiredMatchers: Set<string>[] = []
  for (const raw of filters.with) {
    const lower = raw.toLowerCase()
    const exactKey = byRiotIdKey.get(lower)
    if (exactKey) {
      requiredMatchers.push(new Set([exactKey]))
      continue
    }
    const slugMatches = bySlug.get(lower)
    if (slugMatches && slugMatches.length > 0) requiredMatchers.push(new Set(slugMatches))
  }

  const filtered = seasonGames.filter((g) => {
    if (filters.q !== 'ALL' && g.queueGroup !== filters.q) return false
    if (filters.min !== undefined && g.squadPlayers.length < filters.min) return false
    if (requiredMatchers.length > 0) {
      const present = new Set(g.squadPlayers.map((sp) => sp.member.riotIdKey))
      for (const candidates of requiredMatchers) {
        let matched = false
        for (const k of candidates) {
          if (present.has(k)) {
            matched = true
            break
          }
        }
        if (!matched) return false
      }
      if (filters.exact) {
        if (present.size !== requiredMatchers.length) return false
        for (const k of present) {
          if (!requiredMatchers.some((c) => c.has(k))) return false
        }
      }
    }
    return true
  })

  // 4. Totals
  let remakes = 0
  let decidedGames = 0
  let wins = 0
  const decided: ResolvedGame[] = []
  for (const g of filtered) {
    if (g.row.remake) {
      remakes++
    } else {
      decidedGames++
      if (g.win) wins++
      decided.push(g)
    }
  }
  const totals: SquadTotals = {
    games: decidedGames,
    wins,
    losses: decidedGames - wins,
    remakes,
    winRate: decidedGames > 0 ? pct(wins, decidedGames) : null,
  }

  // 5. Per-member stats
  type MemberAcc = {
    games: number
    wins: number
    kills: number
    deaths: number
    assists: number
    dmgShareSum: number
    dmgShareCount: number
    roles: Map<Role, number>
    champs: Map<string, { championId: string; championName: string; games: number; wins: number }>
  }
  const memberAccs: MemberAcc[] = members.map(() => ({
    games: 0,
    wins: 0,
    kills: 0,
    deaths: 0,
    assists: 0,
    dmgShareSum: 0,
    dmgShareCount: 0,
    roles: new Map(),
    champs: new Map(),
  }))

  for (const g of decided) {
    for (const sp of g.squadPlayers) {
      const acc = memberAccs[sp.memberIndex]
      if (!acc) continue
      acc.games++
      if (g.win) acc.wins++
      acc.kills += sp.p.kills
      acc.deaths += sp.p.deaths
      acc.assists += sp.p.assists
      if (g.teamDamage > 0) {
        acc.dmgShareSum += (sp.p.damage / g.teamDamage) * 100
        acc.dmgShareCount++
      }
      if (sp.p.role) acc.roles.set(sp.p.role, (acc.roles.get(sp.p.role) ?? 0) + 1)
      const c = acc.champs.get(sp.p.championId) ?? {
        championId: sp.p.championId,
        championName: sp.p.championName,
        games: 0,
        wins: 0,
      }
      c.games++
      if (g.win) c.wins++
      acc.champs.set(sp.p.championId, c)
    }
  }

  const memberStats: SquadMemberStats[] = members.map((m, i) => {
    const acc = memberAccs[i]
    if (!acc) {
      return {
        ...toRef(m),
        puuid: m.puuid,
        setRole: m.role,
        autoRole: null,
        games: 0,
        wins: 0,
        losses: 0,
        winRate: null,
        kills: 0,
        deaths: 0,
        assists: 0,
        kda: 0,
        damageShare: null,
        topChamps: [],
      }
    }
    let autoRole: Role | null = null
    let bestRoleCount = 0
    for (const r of ROLE_ORDER) {
      const c = acc.roles.get(r) ?? 0
      if (c > bestRoleCount) {
        bestRoleCount = c
        autoRole = r
      }
    }
    const topChamps = [...acc.champs.values()]
      .sort((a, b) => b.games - a.games || b.wins - a.wins || a.championName.localeCompare(b.championName))
      .slice(0, 3)

    return {
      ...toRef(m),
      puuid: m.puuid,
      setRole: m.role,
      autoRole,
      games: acc.games,
      wins: acc.wins,
      losses: acc.games - acc.wins,
      winRate: acc.games > 0 ? pct(acc.wins, acc.games) : null,
      kills: acc.games > 0 ? round1(acc.kills / acc.games) : 0,
      deaths: acc.games > 0 ? round1(acc.deaths / acc.games) : 0,
      assists: acc.games > 0 ? round1(acc.assists / acc.games) : 0,
      kda: acc.games > 0 ? round2((acc.kills + acc.assists) / Math.max(acc.deaths, 1)) : 0,
      damageShare: acc.dmgShareCount > 0 ? round1(acc.dmgShareSum / acc.dmgShareCount) : null,
      topChamps,
    }
  })

  // 6. Pairs
  const pairMap = new Map<string, { a: SquadMember; b: SquadMember; games: number; wins: number }>()
  for (const g of decided) {
    const ps = g.squadPlayers
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        const a = ps[i]?.member
        const b = ps[j]?.member
        if (!a || !b) continue
        const key = `${a.riotIdKey}|${b.riotIdKey}`
        const cur = pairMap.get(key) ?? { a, b, games: 0, wins: 0 }
        cur.games++
        if (g.win) cur.wins++
        pairMap.set(key, cur)
      }
    }
  }
  const pairs: SquadPair[] = [...pairMap.values()]
    .map((p) => ({
      members: [toRef(p.a), toRef(p.b)] as [SquadMemberRef, SquadMemberRef],
      games: p.games,
      wins: p.wins,
      losses: p.games - p.wins,
      winRate: pct(p.wins, p.games),
      best: false,
    }))
    .sort(
      (a, b) =>
        b.winRate - a.winRate ||
        b.games - a.games ||
        a.members[0].gameName.localeCompare(b.members[0].gameName) ||
        a.members[1].gameName.localeCompare(b.members[1].gameName),
    )
  if (pairs.length > 1) {
    const bestPair = pairs.find((p) => p.games >= SQUAD_BEST_MIN_GAMES)
    if (bestPair) bestPair.best = true
  }

  // 7. Lineups
  const lineupMap = new Map<string, { members: SquadMember[]; games: number; wins: number }>()
  for (const g of decided) {
    const ms = g.squadPlayers.map((sp) => sp.member)
    const key = ms.map((m) => m.riotIdKey).join('|')
    const cur = lineupMap.get(key) ?? { members: ms, games: 0, wins: 0 }
    cur.games++
    if (g.win) cur.wins++
    lineupMap.set(key, cur)
  }
  const lineups: SquadLineup[] = [...lineupMap.values()]
    .map((l) => ({
      members: l.members.map(toRef),
      isEveryone: l.members.length === members.length,
      games: l.games,
      wins: l.wins,
      losses: l.games - l.wins,
      winRate: pct(l.wins, l.games),
      best: false,
    }))
    .sort((a, b) => b.games - a.games || b.winRate - a.winRate)
  if (lineups.length > 1) {
    let bestLineup: SquadLineup | null = null
    for (const l of lineups) {
      if (l.games < SQUAD_BEST_MIN_GAMES) continue
      if (
        !bestLineup ||
        l.winRate > bestLineup.winRate ||
        (l.winRate === bestLineup.winRate && l.games > bestLineup.games)
      ) {
        bestLineup = l
      }
    }
    if (bestLineup) bestLineup.best = true
  }

  // 8. Modes
  const modeMap = new Map<SquadQueueGroup, { games: number; wins: number }>()
  for (const g of decided) {
    const cur = modeMap.get(g.queueGroup) ?? { games: 0, wins: 0 }
    cur.games++
    if (g.win) cur.wins++
    modeMap.set(g.queueGroup, cur)
  }
  const modes: SquadMode[] = [...modeMap.entries()]
    .map(([queue, m]) => ({
      queue,
      games: m.games,
      wins: m.wins,
      losses: m.games - m.wins,
      winRate: pct(m.wins, m.games),
    }))
    .sort((a, b) => b.games - a.games || b.winRate - a.winRate)

  // 9. Combos (pairs of champions played by 2 squad members in the same game)
  const comboMap = new Map<
    string,
    {
      a: { championId: string; championName: string }
      b: { championId: string; championName: string }
      games: number
      wins: number
    }
  >()
  for (const g of decided) {
    const seenInMatch = new Set<string>()
    const ps = g.squadPlayers
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        const p1 = ps[i]?.p
        const p2 = ps[j]?.p
        if (!p1 || !p2) continue
        const [first, second] =
          p1.championId.localeCompare(p2.championId) <= 0
            ? [
                { championId: p1.championId, championName: p1.championName },
                { championId: p2.championId, championName: p2.championName },
              ]
            : [
                { championId: p2.championId, championName: p2.championName },
                { championId: p1.championId, championName: p1.championName },
              ]
        const key = `${first.championId}|${second.championId}`
        if (seenInMatch.has(key)) continue
        seenInMatch.add(key)
        const cur = comboMap.get(key) ?? { a: first, b: second, games: 0, wins: 0 }
        cur.games++
        if (g.win) cur.wins++
        comboMap.set(key, cur)
      }
    }
  }
  const combos: SquadCombo[] = [...comboMap.values()]
    .map((c) => ({
      champions: [c.a, c.b] as [SquadCombo['champions'][0], SquadCombo['champions'][1]],
      games: c.games,
      wins: c.wins,
      losses: c.games - c.wins,
      winRate: pct(c.wins, c.games),
    }))
    .sort(
      (a, b) =>
        (b.games >= 2 ? 1 : 0) - (a.games >= 2 ? 1 : 0) ||
        b.winRate - a.winRate ||
        b.games - a.games ||
        a.champions[0].championName.localeCompare(b.champions[0].championName),
    )
    .slice(0, 20)

  // 10. Enemies (faced >= 3 times, sorted lowest squad win rate first)
  const enemyMap = new Map<string, { championId: string; championName: string; games: number; wins: number }>()
  for (const g of decided) {
    const seenInMatch = new Set<string>()
    for (const e of g.enemies) {
      if (seenInMatch.has(e.championId)) continue
      seenInMatch.add(e.championId)
      const cur = enemyMap.get(e.championId) ?? {
        championId: e.championId,
        championName: e.championName,
        games: 0,
        wins: 0,
      }
      cur.games++
      if (g.win) cur.wins++
      enemyMap.set(e.championId, cur)
    }
  }
  const enemies: SquadEnemy[] = [...enemyMap.values()]
    .filter((e) => e.games >= SQUAD_ENEMY_MIN_GAMES)
    .map((e) => ({
      championId: e.championId,
      championName: e.championName,
      games: e.games,
      wins: e.wins,
      losses: e.games - e.wins,
      winRate: pct(e.wins, e.games),
    }))
    .sort((a, b) => a.winRate - b.winRate || b.games - a.games || a.championName.localeCompare(b.championName))

  // 11. Recent games (newest first, members in Role Order)
  const recent: SquadRecentGame[] = [...filtered]
    .sort((a, b) => b.row.startedAt.getTime() - a.row.startedAt.getTime())
    .map((g) => {
      const sortedMembers: SquadRecentMember[] = [...g.squadPlayers]
        .sort(
          (a, b) =>
            roleRank(a.p.role ?? a.member.role) - roleRank(b.p.role ?? b.member.role) ||
            a.member.gameName.localeCompare(b.member.gameName),
        )
        .map((sp) => ({
          ...toRef(sp.member),
          role: sp.p.role,
          championId: sp.p.championId,
          championName: sp.p.championName,
          kills: sp.p.kills,
          deaths: sp.p.deaths,
          assists: sp.p.assists,
        }))
      const first = sortedMembers[0]
      return {
        matchId: g.row.matchId,
        queue: g.row.queue,
        queueGroup: g.queueGroup,
        startedAt: g.row.startedAt.toISOString(),
        durationSec: g.row.durationSec,
        win: g.win,
        remake: g.row.remake,
        members: sortedMembers,
        firstMemberRiotId: {
          gameName: first?.gameName ?? '',
          tagLine: first?.tagLine ?? '',
        },
      }
    })

  return {
    availableQueues,
    availableSeasons,
    totals,
    members: memberStats,
    pairs,
    lineups,
    modes,
    combos,
    enemies,
    recent,
  }
}
