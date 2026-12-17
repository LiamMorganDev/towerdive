import type { ProfileWrite } from '@towerdive/db'
import { riotIdKey } from '@towerdive/db'
import {
  type ChampionPoolEntry,
  isSummonersRiftQueue,
  type MatchCandidate,
  type ParticipantCandidate,
  type Platform,
  type ProfileCandidate,
  type ProfileSourceId,
  queueById,
  RANKED_QUEUES,
  type Role,
} from '@towerdive/shared'

/**
 * Field winner: Riot (primary: our own key's data), then op.gg (has puuids + all 10 players in its list), u.gg, the other scrapers.
 * Only op.gg's and Riot's puuids are ever stored: every other site's is its own (Riot encrypts them per key), so it never reaches `puuid` or a match row.
 * op.gg's is not ours: Riot's puuid is the account's whenever known (riot.ts looks ours up via account-v1), op.gg's is its alias.
 */
const PRIORITY: ProfileSourceId[] = ['riot', 'opgg', 'ugg', 'blitz', 'deeplol', 'xdx']
/** Season pool, per ranked queue: Blitz first (role split + totals + game time, so CS/min), then u.gg (no game time). */
const POOL_PRIORITY: ProfileSourceId[] = ['blitz', 'ugg']
/** Sources' start times for one game differ by < 1 s; anything within a minute is the same game. */
const SAME_GAME_MS = 60_000
const ROLES: Role[] = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']

export type ChampionLookup = (key: number) => { id: string; name: string }
/** `kit` false = stored without spells/runes, `tl` false = a Summoner's Rift game stored without its timeline fields (Riot backfills both, see refresh.ts). `riot` = the owner's row came from Riot: a scraper copy never overwrites it. */
export type StoredMatchRef = {
  id: string
  startedAt: string
  kit?: boolean
  tl?: boolean
  riot?: boolean
  /** puuid of the stored account these games belong to. */
  owner?: string
}

type Scored = Pick<ParticipantCandidate, 'team' | 'win' | 'kills' | 'deaths' | 'assists' | 'damage' | 'visionScore'>

/**
 * towerdive's own post-game score → placement 1–10. Never op.gg's / u.gg's scores (SPEC §5).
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
export function withRoles(ps: ParticipantCandidate[]): (ParticipantCandidate & { role: Role })[] {
  return ps.map((p) => {
    if (p.role) return { ...p, role: p.role }
    const mates = ps.filter((x) => x.team === p.team)
    const free = ROLES.filter((r) => !mates.some((x) => x.role === r))
    // shortcut: with 2+ unknown roles on a team, Riot's participant order (top→support) is the best guess.
    return { ...p, role: (free.length === 1 ? free[0] : ROLES[mates.indexOf(p)]) ?? 'MIDDLE' }
  })
}

/** Stored slot order: BLUE first, then top→support (no role = Riot's order); the crawler uses it too so a profile write lands on the same slots. */
export function bySlot(a: { team: string; role: Role | null }, b: { team: string; role: Role | null }): number {
  if (a.team !== b.team) return a.team === 'BLUE' ? -1 : 1
  if (a.role && b.role) return ROLES.indexOf(a.role) - ROLES.indexOf(b.role)
  return 0
}

/** One stored participant row from a candidate; `copies` = every source's copy of the same player (spells/runes, icon and name gaps are filled from the first that has them). */
export function participantRow(
  p: ParticipantCandidate & { role: Role | null },
  slot: number,
  placement: number,
  champ: { id: string; name: string },
  copies: ParticipantCandidate[] = [p],
) {
  const runes = copies.find((x) => x.keystone !== undefined && x.subStyle !== undefined)
  return {
    slot,
    puuid: p.puuid,
    gameName: p.gameName || (copies.find((x) => x.gameName)?.gameName ?? ''),
    tagLine: p.tagLine || (copies.find((x) => x.tagLine)?.tagLine ?? ''),
    profileIconId: p.profileIconId ?? copies.find((x) => x.profileIconId !== null)?.profileIconId ?? null,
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
    spells: copies.find((x) => x.spells)?.spells ?? null,
    keystone: runes?.keystone ?? null,
    subStyle: runes?.subStyle ?? null,
    placement,
    ...p.detail,
  }
}

const sameId = (p: ParticipantCandidate, a: { gameName: string; tagLine: string }) =>
  p.gameName.toLowerCase() === a.gameName.toLowerCase() && p.tagLine.toLowerCase() === a.tagLine.toLowerCase()

/**
 * Merge every source's candidate for one player into what gets stored. Field-by-field rules: docs/PROFILE_SOURCES.md#merge-field-by-field.
 * `candidates` may include Riot's gap-fill candidate: it wins every field it has a value for, the scrapers fill what it lacks.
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
  const riotPuuid = cs.find((c) => c.source === 'riot')?.puuid
  const scrapedPuuid = cs.find((c) => c.source !== 'riot' && c.puuid)?.puuid
  // Riot down: op.gg's puuid, as before Riot-primary; the next Riot refresh moves the rows back (aliases).
  const puuid = riotPuuid ?? scrapedPuuid
  if (!puuid) throw new Error('no source returned a puuid (needs op.gg or a Riot key)')
  const level = first((c) => c.level)
  if (!level) throw new Error('no source returned a summoner level')
  const riotId = lead.riotId

  // Rank: Riot's answer (unranked = null is an answer too) beats every scraper. Else the snapshot with the most games is the most recent one. Stable sort keeps PRIORITY on ties.
  // xdx's can be a whole split old (it only refreshes when its page is viewed), so it only counts when nobody else has an opinion.
  // Same rule per queue (Solo/Duo, Flex).
  const pickRank = (key: 'rank' | 'flexRank') => {
    const riot = cs.find((c) => c.source === 'riot' && c[key] !== undefined)
    if (riot) return riot[key] ?? null
    const games = (c: ProfileCandidate) => {
      const r = c[key]
      return r ? r.wins + r.losses : 0
    }
    const ranked = cs.filter((c) => c[key] !== undefined)
    // Nobody asked (Riot-only, its league call failed): undefined keeps the stored rank instead of wiping it.
    if (!ranked.length) return undefined
    return (
      (ranked.some((c) => c.source !== 'xdx') ? ranked.filter((c) => c.source !== 'xdx') : ranked).sort(
        (a, b) => games(b) - games(a),
      )[0]?.[key] ?? null
    )
  }
  const rank = pickRank('rank')
  const flexRank = pickRank('flexRank')

  // Matches: cluster every source's copy of a game by start time, newest first. `cs` is priority-ordered, so `rank` is too.
  const all = cs
    .flatMap((c, rank) => c.matches.map((m) => ({ m, rank, riot: c.source === 'riot' })))
    .sort((a, b) => Date.parse(b.m.startedAt) - Date.parse(a.m.startedAt))
  const clusters: { m: MatchCandidate; rank: number; riot: boolean }[][] = []
  for (const x of all) {
    const near = clusters.find(
      (g) => Math.abs(Date.parse(g[0]?.m.startedAt ?? '') - Date.parse(x.m.startedAt)) <= SAME_GAME_MS,
    )
    if (near) near.push(x)
    else clusters.push([x])
  }
  // Ids without detail (Blitz, xdx) never make a match; a timed one only names a game another source detailed.
  const refs = cs.flatMap((c) => c.matchRefs ?? []).filter((r) => r.startedAt)
  const out: ProfileWrite['matches'] = []
  const skippedRoles: { championId: string; role: Role }[] = []
  for (const cluster of clusters) {
    // Base = the highest-priority copy (Riot's when there is one); one with puuids (Riot, op.gg) beats the rest.
    const g = cluster.sort((a, b) => a.rank - b.rank).map((x) => x.m)
    const base = g.find((m) => m.participants.some((p) => p.puuid)) ?? (g[0] as MatchCandidate)
    const start = Date.parse(base.startedAt)
    const riotMatchId =
      g.find((m) => m.riotMatchId)?.riotMatchId ??
      refs.find((r) => Math.abs(Date.parse(r.startedAt ?? '') - start) <= SAME_GAME_MS)?.riotMatchId ??
      null
    const firstDragon = g.map((m) => m.firstDragon).find((d) => d !== undefined)
    const storedHere = args.stored.filter((s) => Math.abs(Date.parse(s.startedAt) - start) <= SAME_GAME_MS)
    const storedIds = storedHere.map((s) => s.id)
    const id = riotMatchId ?? storedIds[0] ?? `opgg:${base.sourceMatchId}`
    const queue = queueById[base.queueId as keyof typeof queueById]
    if (!queue) continue
    const sr = isSummonersRiftQueue(queue)
    const ps: (ParticipantCandidate & { role: Role | null })[] = sr
      ? withRoles(base.participants)
      : base.participants.map((p) => ({ ...p, role: null }))
    // op.gg's copy of a game under an earlier Riot ID matches by its puuid, not by name.
    const me =
      ps.find((p) => p.puuid === puuid) ??
      (scrapedPuuid ? ps.find((p) => p.puuid === scrapedPuuid) : undefined) ??
      ps.find((p) => sameId(p, riotId))
    if (!me) {
      console.warn(`merge: ${id} has no row for ${riotId.gameName}#${riotId.tagLine}; skipped`)
      continue
    }
    me.puuid = puuid
    // Stored with Riot's detail and no Riot copy this refresh: a scraper copy must not overwrite it (its role still feeds the pool).
    if (!cluster.some((x) => x.riot) && storedHere.some((s) => s.riot)) {
      if (me.role) skippedRoles.push({ championId: args.champion(me.championKey).id, role: me.role })
      continue
    }
    const ordered = [...ps].sort(bySlot)
    const place = placements(ordered)
    out.push({
      row: {
        id,
        platform: args.platform,
        queue,
        patch: base.patch,
        season: Number(base.patch.split('.')[0]),
        startedAt: new Date(start),
        durationSec: base.durationSec,
        remake: base.remake,
        winningTeam: ordered.find((p) => p.win)?.team ?? 'BLUE',
        firstDragon: sr ? (firstDragon === undefined ? null : (firstDragon ?? 'NONE')) : null,
      },
      replaces: storedIds.filter((s) => s !== id),
      participants: ordered.map((p, slot) =>
        participantRow(
          p,
          slot,
          place[slot] as number,
          args.champion(p.championKey),
          // The base copy may be a source without spells/runes: look at every source's copy of the same player.
          [p, ...g.flatMap((m) => m.participants.filter((x) => x.team === p.team && x.championKey === p.championKey))],
        ),
      ),
    })
  }

  // Champion pool, per ranked queue: the first role-split source (POOL_PRIORITY); op.gg doesn't split by role, so its
  // champions take their most-played SR role in our matches. Stats come with the winning source's rows (null = "—").
  const myRoles = [
    ...out.flatMap((m) =>
      m.participants.filter((p): p is typeof p & { role: Role } => p.puuid === puuid && p.role !== null),
    ),
    ...skippedRoles,
  ]
  const roleFor = (key: number): Role | undefined => {
    const id = args.champion(key).id
    const rs = myRoles.filter((p) => p.championId === id).map((p) => p.role)
    return [...Map.groupBy(rs.length ? rs : myRoles.map((p) => p.role), (r) => r)].sort(
      (a, b) => b[1].length - a[1].length,
    )[0]?.[0]
  }
  const poolRank = (c: ProfileCandidate) => {
    const i = POOL_PRIORITY.indexOf(c.source)
    return i < 0 ? POOL_PRIORITY.length : i
  }
  const byPool = [...cs].sort((a, b) => poolRank(a) - poolRank(b))
  const championPool: ChampionPoolEntry[] = RANKED_QUEUES.flatMap((queue) => {
    const rows = (c: ProfileCandidate) => c.championPool?.filter((x) => x.queue === queue) ?? []
    const pool = byPool.find((c) => rows(c).some((x) => x.role)) ?? byPool.find((c) => rows(c).length)
    return (pool ? rows(pool) : []).flatMap((c) => {
      const role = c.role ?? roleFor(c.championKey)
      const champ = args.champion(c.championKey)
      return role
        ? [
            {
              championId: champ.id,
              championName: champ.name,
              role,
              queue,
              games: c.games,
              wins: c.wins,
              stats: c.stats,
            },
          ]
        : []
    })
  }).sort((a, b) => b.games - a.games)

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
      flexRank,
      lastSeasonFlexRank: cs.find((c) => c.lastSeasonFlexRank !== undefined)?.lastSeasonFlexRank,
      championPool,
      sources: cs.map((c) => c.source),
      refreshedAt: args.now,
    },
    matches: out,
    // No source supplied a season pool (scrapers off): saveProfile derives it from the stored ranked games.
    derivePool: !cs.some((c) => c.championPool),
    // op.gg's puuid when Riot's is the account's: saveProfile moves rows stored under it (op.gg confirmed it for this Riot ID now).
    aliases: riotPuuid && scrapedPuuid && scrapedPuuid !== riotPuuid ? [scrapedPuuid] : [],
  }
}
