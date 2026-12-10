import type { ProfileWrite } from '@towerdive/db'
import { riotIdKey } from '@towerdive/db'
import {
  type ChampionPoolEntry,
  type MatchCandidate,
  type ParticipantCandidate,
  type Platform,
  type ProfileCandidate,
  type ProfileSourceId,
  queueById,
  type Role,
} from '@towerdive/shared'

/** Field winner on ties: op.gg (has puuids + all 10 players in its list), then u.gg, then Riot (gap-fill only). */
const PRIORITY: ProfileSourceId[] = ['opgg', 'ugg', 'riot']
/** Sources' start times for one game differ by < 1 s; anything within a minute is the same game. */
const SAME_GAME_MS = 60_000
const ROLES: Role[] = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']

export type ChampionLookup = (key: number) => { id: string; name: string }
export type StoredMatchRef = { id: string; startedAt: string }

type Scored = Pick<ParticipantCandidate, 'team' | 'win' | 'kills' | 'deaths' | 'assists' | 'damage' | 'visionScore'>

/**
 * towerdive's own post-game score → placement 1–10 (1 = MVP). Never op.gg's / u.gg's scores (SPEC §5).
 * KDA (capped) + share of team damage + kill participation + share of team vision + a win bonus.
 */
export function placements(ps: Scored[]): number[] {
  const team = (t: string, f: (p: Scored) => number) =>
    Math.max(
      1,
      ps.filter((p) => p.team === t).reduce((s, p) => s + f(p), 0),
    )
  const score = (p: Scored) =>
    Math.min(10, (p.kills + p.assists) / Math.max(1, p.deaths)) +
    (10 * p.damage) / team(p.team, (x) => x.damage) +
    (5 * (p.kills + p.assists)) / team(p.team, (x) => x.kills) +
    (2 * p.visionScore) / team(p.team, (x) => x.visionScore) +
    (p.win ? 2 : 0)
  const order = ps.map((p, i) => ({ i, s: score(p), d: p.damage })).sort((a, b) => b.s - a.s || b.d - a.d)
  const out = new Array<number>(ps.length)
  order.forEach((o, rank) => {
    out[o.i] = rank + 1
  })
  return out
}

/** Fill a missing role from the one role nobody on that team holds. Else fall back to the slot's usual role. */
function withRoles(ps: ParticipantCandidate[]): (ParticipantCandidate & { role: Role })[] {
  return ps.map((p) => {
    if (p.role) return { ...p, role: p.role }
    const mates = ps.filter((x) => x.team === p.team)
    const free = ROLES.filter((r) => !mates.some((x) => x.role === r))
    // shortcut: with 2+ unknown roles on a team, Riot's participant order (top→support) is the best guess.
    return { ...p, role: (free.length === 1 ? free[0] : ROLES[mates.indexOf(p)]) ?? 'MIDDLE' }
  })
}

const sameId = (p: ParticipantCandidate, a: { gameName: string; tagLine: string }) =>
  p.gameName.toLowerCase() === a.gameName.toLowerCase() && p.tagLine.toLowerCase() === a.tagLine.toLowerCase()

/**
 * Merge every source's candidate for one player into what gets stored. Field-by-field rules: docs/PROFILE_SOURCES.md#merge.
 * `candidates` may include Riot's gap-fill candidate; it only wins where no scraper had a value.
 */
export function mergeProfile(args: {
  platform: Platform
  candidates: ProfileCandidate[]
  stored: StoredMatchRef[]
  champion: ChampionLookup
  now: Date
}): ProfileWrite {
  const cs = [...args.candidates].sort((a, b) => PRIORITY.indexOf(a.source) - PRIORITY.indexOf(b.source))
  const [lead] = cs
  if (!lead) throw new Error('mergeProfile: no candidates')
  const first = <T>(f: (c: ProfileCandidate) => T | null | undefined) =>
    cs.map(f).find((v): v is T => v !== null && v !== undefined)
  const puuid = first((c) => c.puuid)
  if (!puuid) throw new Error('no source returned a puuid (needs op.gg or a Riot key)')
  const level = first((c) => c.level)
  if (!level) throw new Error('no source returned a summoner level')
  const riotId = lead.riotId

  // Rank: the snapshot with the most games is the most recent one. Stable sort keeps PRIORITY on ties.
  const games = (c: ProfileCandidate) => (c.rank ? c.rank.wins + c.rank.losses : 0)
  const rank = cs.filter((c) => c.rank !== undefined).sort((a, b) => games(b) - games(a))[0]?.rank ?? null

  // Matches: cluster every source's copy of a game by start time, newest first.
  const all = cs.flatMap((c) => c.matches).sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
  const clusters: MatchCandidate[][] = []
  for (const m of all) {
    const near = clusters.find(
      (g) => Math.abs(Date.parse(g[0]?.startedAt ?? '') - Date.parse(m.startedAt)) <= SAME_GAME_MS,
    )
    if (near) near.push(m)
    else clusters.push([m])
  }
  const out: ProfileWrite['matches'] = []
  for (const g of clusters) {
    // all is priority-ordered within equal times only by chance; pick the base explicitly.
    const base = g.find((m) => m.participants.some((p) => p.puuid)) ?? (g[0] as MatchCandidate)
    const riotMatchId = g.find((m) => m.riotMatchId)?.riotMatchId ?? null
    const firstDragon = g.map((m) => m.firstDragon).find((d) => d !== undefined)
    const start = Date.parse(base.startedAt)
    const storedIds = args.stored
      .filter((s) => Math.abs(Date.parse(s.startedAt) - start) <= SAME_GAME_MS)
      .map((s) => s.id)
    const id = riotMatchId ?? storedIds[0] ?? `opgg:${base.sourceMatchId}`
    const ps = withRoles(base.participants)
    const me = ps.find((p) => p.puuid === puuid) ?? ps.find((p) => sameId(p, riotId))
    if (!me) {
      console.warn(`merge: ${id} has no row for ${riotId.gameName}#${riotId.tagLine}; skipped`)
      continue
    }
    me.puuid = puuid
    const ordered = [...ps].sort((a, b) =>
      a.team === b.team ? ROLES.indexOf(a.role) - ROLES.indexOf(b.role) : a.team === 'BLUE' ? -1 : 1,
    )
    const place = placements(ordered)
    out.push({
      row: {
        id,
        platform: args.platform,
        queue: queueById[base.queueId as keyof typeof queueById],
        patch: base.patch,
        season: Number(base.patch.split('.')[0]),
        startedAt: new Date(start),
        durationSec: base.durationSec,
        remake: base.remake,
        winningTeam: ordered.find((p) => p.win)?.team ?? 'BLUE',
        firstDragon: firstDragon === undefined ? null : (firstDragon ?? 'NONE'),
      },
      replaces: storedIds.filter((s) => s !== id),
      participants: ordered.map((p, slot) => {
        const champ = args.champion(p.championKey)
        return {
          slot,
          puuid: p.puuid,
          gameName: p.gameName,
          tagLine: p.tagLine,
          profileIconId: p.profileIconId,
          championId: champ.id,
          championName: champ.name,
          team: p.team,
          role: p.role,
          win: p.win,
          kills: p.kills,
          deaths: p.deaths,
          assists: p.assists,
          cs: p.cs,
          damage: p.damage,
          gold: p.gold,
          visionScore: p.visionScore,
          items: p.items,
          placement: place[slot] as number,
        }
      }),
    })
  }

  // Champion pool: u.gg splits by role; op.gg doesn't, so its champions take their most-played role in our matches.
  const pool = cs.find((c) => c.championPool?.some((x) => x.role)) ?? cs.find((c) => c.championPool?.length)
  const myRoles = out.flatMap((m) => m.participants.filter((p) => p.puuid === puuid))
  const roleFor = (key: number): Role | undefined => {
    const id = args.champion(key).id
    const rs = myRoles.filter((p) => p.championId === id).map((p) => p.role)
    return [...Map.groupBy(rs.length ? rs : myRoles.map((p) => p.role), (r) => r)].sort(
      (a, b) => b[1].length - a[1].length,
    )[0]?.[0]
  }
  const championPool: ChampionPoolEntry[] = (pool?.championPool ?? [])
    .flatMap((c) => {
      const role = c.role ?? roleFor(c.championKey)
      const champ = args.champion(c.championKey)
      return role ? [{ championId: champ.id, championName: champ.name, role, games: c.games, wins: c.wins }] : []
    })
    .sort((a, b) => b.games - a.games)

  return {
    account: {
      puuid,
      platform: args.platform,
      gameName: riotId.gameName,
      tagLine: riotId.tagLine,
      riotIdKey: riotIdKey(riotId),
      level,
      profileIconId: first((c) => c.profileIconId) ?? 0,
      rank,
      // undefined (no source asked) leaves the stored value alone on update.
      lastSeasonRank: cs.find((c) => c.lastSeasonRank !== undefined)?.lastSeasonRank,
      championPool,
      sources: cs.map((c) => c.source),
      refreshedAt: args.now,
    },
    matches: out,
  }
}
