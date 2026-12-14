import type { ChampionPoolEntry, Insights, Role, Summary, SummaryPart } from './profile.ts'

/** Under this many games there's no role or champion-pool claim (the Low sample rule). */
const MIN_GAMES = 10
const MIN_STREAK = 3
/** "best on" needs this many games on the champion, and this share of the player's games in that source. */
const BEST_MIN_GAMES = 10
const BEST_MIN_SHARE = 0.15
const LABEL: Record<Role, string> = {
  TOP: 'Top',
  JUNGLE: 'Jungle',
  MIDDLE: 'Mid',
  BOTTOM: 'Bottom',
  UTILITY: 'Support',
}

type Champ = { championId: string; championName: string; games: number; wins: number }

/** Both sources are per champion + role; a champion played in two roles counts once. Most played first. */
const perChampion = (rows: Champ[]): Champ[] =>
  [...Map.groupBy(rows, (c) => c.championId).values()]
    .map((cs) => ({
      championId: cs[0]?.championId ?? '',
      championName: cs[0]?.championName ?? '',
      games: cs.reduce((a, c) => a + c.games, 0),
      wins: cs.reduce((a, c) => a + c.wins, 0),
    }))
    .sort((a, b) => b.games - a.games || b.wins - a.wins || a.championName.localeCompare(b.championName))

/** Highest win rate among champions the player actually plays (10+ games, 15%+ of their games); ties go to the more-played one. */
function best(cs: Champ[]): Champ | undefined {
  const total = cs.reduce((a, c) => a + c.games, 0)
  return cs
    .filter((c) => c.games >= BEST_MIN_GAMES && c.games >= total * BEST_MIN_SHARE)
    .sort((a, b) => b.wins / b.games - a.wins / a.games || b.games - a.games)[0]
}

/** A champion with no games before the newest patch that took 25%+ of it (5+ games, 10+ older games to compare). */
function pickedUp(insights: Insights, stored: Champ[]): Champ | undefined {
  const [newest] = insights.patches
  if (!newest || insights.games - newest.games < MIN_GAMES) return undefined
  const inNewest = new Set(newest.matchIds)
  const byId = new Map(insights.pool.topChampions.map((c) => [c.championId, c]))
  return stored.find((c) => {
    const ids = byId.get(c.championId)?.matchIds ?? []
    return c.games >= 5 && c.games >= newest.games * 0.25 && ids.every((id) => inNewest.has(id))
  })
}

const champ = (c: Champ) => ({ championId: c.championId, championName: c.championName, games: c.games, wins: c.wins })

/**
 * Header summary line (SPEC §3.1) from the player's own post-game facts. Pure.
 * Clauses in order: role identity, current streak (3+), champion pool (OTP / two-trick / picked up this patch /
 * best on / wide pool). Facts only: no rank, placement or comparison with other players (SPEC §5).
 */
export function summaryLine(insights: Insights, championPool: ChampionPoolEntry[]): Summary {
  // insights.roles is in Role Order; a stable sort keeps that order on ties.
  const roles = [...insights.roles].sort((a, b) => b.games - a.games)
  const [top, second] = roles
  if (!top) return null
  const of = insights.games
  const share = top.games / of
  const wide = (min: number) => roles.filter((r) => r.games / of >= min).length
  const style =
    of < MIN_GAMES
      ? 'thin'
      : share >= 0.9 || !second
        ? 'only'
        : share >= 0.6
          ? 'main'
          : share >= 0.4
            ? 'mostly'
            : wide(0.25) >= 3 || wide(0.15) >= 4
              ? 'fluid'
              : 'flex'
  const roleIds = style === 'flex' && second ? [top.role, second.role] : [top.role]
  const [r1, r2] = roleIds.map((r) => LABEL[r])
  const text = {
    thin: `${r1} in ${top.games} of ${of} recent games`,
    only: `${r1} or nothing`,
    main: `${r1} main`,
    mostly: `Mostly ${r1}`,
    flex: `Flex: ${r1} & ${r2}`,
    fluid: 'Role fluid',
  }[style]
  const parts: SummaryPart[] = [{ kind: 'role', style, roles: roleIds, games: top.games, of, text }]

  const streak = insights.form.streak
  if (streak && streak.length >= MIN_STREAK)
    parts.push({
      kind: 'streak',
      ...streak,
      text: streak.result === 'WIN' ? `on a ${streak.length}-win streak` : `${streak.length} losses in a row`,
    })

  const stored = perChampion(insights.roles.flatMap((r) => r.champions))
  const [c1, c2] = stored
  const season = best(perChampion(championPool))
  const pool: SummaryPart | null =
    of < MIN_GAMES || !c1
      ? null
      : c1.games >= of * 0.5
        ? { kind: 'champion', style: 'otp', ...champ(c1), source: 'recent', text: `${c1.championName} OTP` }
        : c2 && c1.games + c2.games >= of * 0.6 && c2.games >= of * 0.25
          ? {
              kind: 'champion',
              style: 'duo',
              ...champ(c1),
              partner: { championId: c2.championId, championName: c2.championName },
              source: 'recent',
              text: `${c1.championName} & ${c2.championName} two-trick`,
            }
          : null
  const fresh = pool ? undefined : pickedUp(insights, stored)
  const fallback = season ?? (of >= MIN_GAMES ? best(stored) : undefined)
  if (pool) parts.push(pool)
  else if (fresh)
    parts.push({
      kind: 'champion',
      style: 'new',
      ...champ(fresh),
      source: 'recent',
      text: `picked up ${fresh.championName} this patch`,
    })
  else if (fallback)
    parts.push({
      kind: 'champion',
      style: 'best',
      ...champ(fallback),
      source: season ? 'season' : 'recent',
      text: `best on ${fallback.championName}`,
    })
  else if (of >= MIN_GAMES && stored.length >= 12)
    parts.push({ kind: 'pool', champions: stored.length, text: `${stored.length}-champion pool` })

  // A win streak reads on from the role ("Jungle main on a 5-win streak"); every other clause takes a comma.
  const line = parts
    .map((p, i) => (i === 0 ? p.text : p.kind === 'streak' && p.result === 'WIN' ? ` ${p.text}` : `, ${p.text}`))
    .join('')
  return { parts, text: line }
}
