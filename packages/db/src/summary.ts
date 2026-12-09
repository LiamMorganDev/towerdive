import type { ChampionPoolEntry, Insights, Role, Summary, SummaryPart } from '@towerdive/shared'

/** Under this many games there's no "main" claim and no "best on" champion (the Low sample rule). */
const MIN_GAMES = 10
const MIN_STREAK = 3
const LABEL: Record<Role, string> = {
  TOP: 'Top',
  JUNGLE: 'Jungle',
  MIDDLE: 'Mid',
  BOTTOM: 'Bottom',
  UTILITY: 'Support',
}

type Champ = { championId: string; championName: string; games: number; wins: number }

/** Both sources are per champion + role; a champion played in two roles counts once. */
const perChampion = (rows: Champ[]): Champ[] =>
  [...Map.groupBy(rows, (c) => c.championId).values()].map((cs) => ({
    championId: cs[0]?.championId ?? '',
    championName: cs[0]?.championName ?? '',
    games: cs.reduce((a, c) => a + c.games, 0),
    wins: cs.reduce((a, c) => a + c.wins, 0),
  }))

/** Highest win rate with MIN_GAMES+ games; ties go to the more-played one. */
const best = (cs: Champ[]) =>
  cs.filter((c) => c.games >= MIN_GAMES).sort((a, b) => b.wins / b.games - a.wins / a.games || b.games - a.games)[0]

/**
 * Header summary line (SPEC §3.1) from the player's own post-game facts. Pure.
 * Clauses in order: role identity, current streak (3+), best champion (10+ games; season pool, else stored games).
 * Facts only: no rank, placement or comparison with other players (SPEC §5).
 */
export function summaryLine(insights: Insights, championPool: ChampionPoolEntry[]): Summary {
  // insights.roles is in Role Order; a stable sort keeps that order on ties.
  const roles = [...insights.roles].sort((a, b) => b.games - a.games)
  const [top, second] = roles
  if (!top) return null
  const of = insights.games
  const share = top.games / of
  const role: SummaryPart =
    of < MIN_GAMES
      ? { kind: 'role', style: 'thin', roles: [top.role], games: top.games, of, text: '' }
      : share >= 0.6 || !second
        ? { kind: 'role', style: 'main', roles: [top.role], games: top.games, of, text: '' }
        : share >= 0.4
          ? { kind: 'role', style: 'mostly', roles: [top.role], games: top.games, of, text: '' }
          : { kind: 'role', style: 'flex', roles: [top.role, second.role], games: top.games, of, text: '' }
  const [r1, r2] = role.roles.map((r) => LABEL[r])
  role.text = {
    thin: `${r1} in ${top.games} of ${of} recent games`,
    main: `${r1} main`,
    mostly: `Mostly ${r1}`,
    flex: `Flex: ${r1} & ${r2}`,
  }[role.style]
  const parts: SummaryPart[] = [role]

  const streak = insights.form.streak
  if (streak && streak.length >= MIN_STREAK)
    parts.push({
      kind: 'streak',
      ...streak,
      text: streak.result === 'WIN' ? `on a ${streak.length}-win streak` : `${streak.length} losses in a row`,
    })

  const fromSeason = best(perChampion(championPool))
  const champ = fromSeason ?? best(perChampion(insights.roles.flatMap((r) => r.champions)))
  if (champ)
    parts.push({
      kind: 'champion',
      ...champ,
      source: fromSeason ? 'season' : 'recent',
      text: `best on ${champ.championName}`,
    })

  // A win streak reads on from the role ("Jungle main on a 5-win streak"); every other clause takes a comma.
  const text = parts
    .map((p, i) => (i === 0 ? p.text : p.kind === 'streak' && p.result === 'WIN' ? ` ${p.text}` : `, ${p.text}`))
    .join('')
  return { parts, text }
}
