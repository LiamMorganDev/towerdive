// SYNTHETIC demo data for UI work. Not real players or real games.
import { type Account, EMPTY_CUSTOMISATION, type Favourite, type LinkedAccount } from '../account.ts'
import { computeInsightsPool, computeInsightsSummary, computePlaystyle } from '../playstyle.ts'
import type {
  ChampionPoolEntry,
  DuoPartner,
  Encounter,
  Encounters,
  GameRecord,
  Insights,
  InsightsQueueSlice,
  LpGame,
  LpPoint,
  MatchDetail,
  MatchParticipant,
  MatchSummary,
  PastRank,
  Profile,
  Queue,
  Rank,
  RankSnapshot,
  Role,
  SeasonCard,
  SrQueueSliceKey,
  StatLine,
  Team,
  WinLever,
} from '../profile.ts'
import { isSummonersRiftQueue, queueFilterOf, teamAward, tierSchema } from '../profile.ts'
import { summaryLine } from '../summary.ts'

/** Typical summoner spells + keystone + secondary tree per role (Data Dragon ids); role-less modes run Flash + Mark. */
const KIT: Record<Role | 'NONE', Pick<MatchSummary, 'spells' | 'keystone' | 'subStyle'>> = {
  TOP: { spells: [12, 4], keystone: 8010, subStyle: 8400 },
  JUNGLE: { spells: [11, 4], keystone: 8010, subStyle: 8300 },
  MIDDLE: { spells: [14, 4], keystone: 8112, subStyle: 8200 },
  BOTTOM: { spells: [7, 4], keystone: 8008, subStyle: 8300 },
  UTILITY: { spells: [3, 4], keystone: 8214, subStyle: 8400 },
  NONE: { spells: [32, 4], keystone: 8229, subStyle: 8300 },
}
const kitFor = (role: Role | null) => KIT[role ?? 'NONE']

export type MockProfileVariant = 'ready' | 'thin' | 'empty' | 'long'

const AS_OF = '2026-12-09T10:40:00.000Z'

// Season pool per ranked queue. Solo/Duo: 263 games, 142 wins (matches the rank record below); Flex + Ranked 5s add more.
// Per champion: solo [games, wins], flex, 5s, then per-game averages k/d/a, CS/min, damage, gold and season multikills
// (double, triple, quadra, penta). `stats: false` = a source that gives games and wins only ("—" in the UI).
const MINUTES = 29.5
const NO_STATS = {
  kills: 0,
  deaths: 0,
  assists: 0,
  cs: 0,
  damage: 0,
  gold: 0,
  doubleKills: 0,
  tripleKills: 0,
  quadraKills: 0,
  pentaKills: 0,
  seconds: 0 as number | null,
}
type PoolSeed = [
  string,
  Role,
  [number, number],
  [number, number],
  [number, number],
  number[],
  [number, number, number, number],
  boolean,
]
const SEED: PoolSeed[] = [
  ['Ahri', 'MIDDLE', [84, 47], [9, 5], [4, 3], [6.1, 4.2, 7.0, 7.8, 24100, 11900], [18, 4, 1, 0], true],
  ['Orianna', 'MIDDLE', [41, 23], [6, 3], [0, 0], [4.8, 3.1, 9.2, 8.1, 22800, 11400], [7, 1, 0, 0], true],
  ['Syndra', 'MIDDLE', [22, 11], [3, 1], [2, 1], [7.2, 5.0, 6.1, 7.6, 26300, 12100], [6, 2, 0, 0], true],
  ['Akali', 'MIDDLE', [18, 10], [0, 0], [0, 0], [8.4, 5.6, 4.9, 7.2, 21900, 12300], [9, 3, 1, 1], true],
  ['Viktor', 'MIDDLE', [14, 8], [2, 1], [0, 0], [6.3, 4.0, 6.4, 8.3, 25200, 12000], [4, 1, 0, 0], false],
  ['Sylas', 'MIDDLE', [14, 9], [0, 0], [0, 0], [7.9, 4.8, 7.7, 6.9, 23300, 11800], [5, 1, 0, 0], true],
  ['Hwei', 'MIDDLE', [9, 4], [0, 0], [0, 0], [5.5, 5.1, 8.3, 7.4, 23900, 11100], [2, 0, 0, 0], true],
  ['Taliyah', 'MIDDLE', [6, 2], [0, 0], [0, 0], [4.9, 5.5, 6.0, 7.1, 18800, 10500], [1, 0, 0, 0], true],
  ['Azir', 'MIDDLE', [3, 1], [0, 0], [0, 0], [3.3, 4.7, 5.3, 7.7, 19900, 10800], [0, 0, 0, 0], true],
  ['Lux', 'UTILITY', [12, 7], [5, 3], [3, 2], [3.2, 4.4, 13.1, 1.4, 16200, 8900], [1, 0, 0, 0], true],
  ['Karma', 'UTILITY', [5, 3], [1, 1], [0, 0], [2.1, 3.6, 12.4, 1.1, 12800, 8100], [0, 0, 0, 0], false],
  ['Gragas', 'TOP', [11, 6], [4, 2], [1, 0], [4.1, 3.9, 8.0, 6.8, 19100, 10900], [2, 0, 0, 0], true],
  ['Jayce', 'TOP', [4, 2], [0, 0], [0, 0], [6.7, 6.0, 4.5, 7.0, 22100, 11400], [1, 0, 0, 0], true],
  ['Ezreal', 'BOTTOM', [8, 3], [3, 1], [0, 0], [6.0, 5.2, 6.6, 7.9, 20400, 11600], [3, 0, 0, 0], false],
  ['Jhin', 'BOTTOM', [3, 2], [0, 0], [0, 0], [7.0, 3.7, 7.3, 8.0, 22600, 12200], [2, 1, 0, 0], true],
  ['Lillia', 'JUNGLE', [7, 4], [0, 0], [2, 2], [5.8, 4.3, 8.8, 6.1, 21700, 11000], [2, 1, 0, 0], true],
  ['Nidalee', 'JUNGLE', [2, 0], [0, 0], [0, 0], [3.0, 6.5, 4.0, 5.6, 14100, 8800], [0, 0, 0, 0], false],
]
const POOL: ChampionPoolEntry[] = SEED.flatMap(([id, role, solo, flex, five, [k, d, a, csm, dmg, gold], multi, has]) =>
  (
    [
      ['RANKED_SOLO', solo],
      ['RANKED_FLEX', flex],
      ['RANKED_5S', five],
    ] as const
  ).flatMap(([queue, [games, wins]], q) =>
    games
      ? [
          {
            championId: id,
            championName: id,
            role,
            queue,
            games,
            wins,
            stats: has
              ? {
                  kills: Math.round((k ?? 0) * games),
                  deaths: Math.round((d ?? 0) * games),
                  assists: Math.round((a ?? 0) * games),
                  cs: Math.round((csm ?? 0) * MINUTES * games),
                  damage: (dmg ?? 0) * games,
                  gold: (gold ?? 0) * games,
                  // Season multikills land on Solo/Duo.
                  doubleKills: q ? 0 : multi[0],
                  tripleKills: q ? 0 : multi[1],
                  quadraKills: q ? 0 : multi[2],
                  pentaKills: q ? 0 : multi[3],
                  seconds: Math.round(MINUTES * 60 * games),
                }
              : null,
          },
        ]
      : [],
  ),
)

const MID_OPPONENTS: [string, string, number][] = [
  ['Yasuo', 'Yasuo', 11],
  ['Yone', 'Yone', 10],
  ['Zed', 'Zed', 9],
  ['Sylas', 'Sylas', 9],
  ['Akali', 'Akali', 8],
  ['LeBlanc', 'LeBlanc', 7],
  ['Viktor', 'Viktor', 7],
  ['Orianna', 'Orianna', 6],
  ['Hwei', 'Hwei', 6],
  ['Annie', 'Annie', 5],
  ['Galio', 'Galio', 5],
  ['Vex', 'Vex', 4],
]
const OFFROLE_OPPONENTS: Record<Exclude<Role, 'MIDDLE'>, [string, string]> = {
  TOP: ['Darius', 'Darius'],
  JUNGLE: ['LeeSin', 'Lee Sin'],
  BOTTOM: ['Kaisa', "Kai'Sa"],
  UTILITY: ['Thresh', 'Thresh'],
}

/** mulberry32: small seeded PRNG so the fixture is stable across runs and SSR/CSR. */
function rng(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pickWeighted<T>(rand: () => number, items: T[], weight: (t: T) => number): T {
  const total = items.reduce((s, t) => s + weight(t), 0)
  let r = rand() * total
  for (const t of items) {
    r -= weight(t)
    if (r <= 0) return t
  }
  return items[items.length - 1] as T
}

const WARDLESS_QUEUES: ReadonlySet<Queue> = new Set(['ARAM', 'ARAM_CLASH', 'ARAM_MAYHEM', 'BRAWL'])

function queueFor(i: number, multiQueue: boolean): Queue {
  if (!multiQueue) return i % 6 === 5 ? 'NORMAL_DRAFT' : 'RANKED_SOLO'
  if (i % 13 === 4) return 'URF'
  if (i % 6 === 2) return 'ARAM'
  if (i % 10 === 5) return 'RANKED_FLEX'
  if (i % 12 === 7) return 'NORMAL_DRAFT'
  if (i % 15 === 9) return 'SWIFTPLAY'
  return 'RANKED_SOLO'
}

function buildMatches(count: number, seed: number, multiQueue = false): MatchSummary[] {
  const rand = rng(seed)
  const matches: MatchSummary[] = []
  let t = Date.parse(AS_OF) - 2 * 3600_000
  let sessionLeft = 0
  let sessionGames: MatchSummary[] = []
  const flush = () => {
    // sessionGame counts from the session's first (oldest) game.
    sessionGames.reverse().forEach((m, i) => {
      m.sessionGame = i + 1
    })
    sessionGames = []
  }
  for (let i = 0; i < count; i++) {
    if (sessionLeft === 0) {
      flush()
      sessionLeft = 2 + Math.floor(rand() * 5)
      if (i > 0) t -= (18 + rand() * 30) * 3600_000
    }
    sessionLeft--
    const queue = queueFor(i, multiQueue)
    const sr = isSummonersRiftQueue(queue)
    const wardless = WARDLESS_QUEUES.has(queue)
    const champ = pickWeighted(rand, POOL, (c) => c.games)
    const [opponentId, opponentName] = sr
      ? champ.role === 'MIDDLE'
        ? pickWeighted(rand, MID_OPPONENTS, (o) => o[2])
        : OFFROLE_OPPONENTS[champ.role]
      : [null, '']
    const durationSec = sr ? Math.round((21 + rand() * 16) * 60) : Math.round((14 + rand() * 8) * 60)
    const deaths = sr ? Math.floor(rand() * rand() * 11) : Math.floor(2 + rand() * 9)
    const teamFirstDragon = sr ? rand() < 0.5 : null
    const items = buildFor(champ.role, 'BLUE', durationSec / 60)
    const m: MatchSummary = {
      id: `EUW1_${7_412_000_000 - i * 7919}`,
      queue,
      championId: champ.championId,
      championName: champ.championName,
      role: sr ? champ.role : null,
      result: 'LOSS',
      kills: 0,
      deaths,
      assists: 0,
      cs: Math.round((durationSec / 60) * (sr ? 6 + rand() * 2.6 : wardless ? 1.8 + rand() * 1.8 : 3.5 + rand() * 2.5)),
      damage: Math.round((durationSec / 60) * (sr ? 550 + rand() * 650 : 950 + rand() * 850)),
      visionScore: wardless ? 0 : Math.round((durationSec / 60) * (sr ? 0.7 + rand() * 0.9 : 0.2 + rand() * 0.4)),
      durationSec,
      playedAt: new Date(t).toISOString(),
      laneOpponentId: opponentId,
      laneOpponentName: opponentName,
      teamFirstDragon,
      sessionGame: 1,
      placement: 10,
      items: wardless ? [...items.slice(0, 6), 0] : items,
      ...kitFor(sr ? champ.role : null),
    }
    sessionGames.push(m)
    matches.push(m)
    t -= durationSec * 1000 + (4 + rand() * 10) * 60_000
  }
  flush()
  // Outcomes lean on the levers so the synthetic data shows real-looking patterns.
  for (const m of matches) {
    const sr = isSummonersRiftQueue(m.queue)
    let p = 0.52 + (m.deaths <= 4 ? 0.16 : -0.14) + (m.teamFirstDragon ? 0.08 : -0.06)
    if (m.sessionGame >= 4) p -= 0.18
    if (m.laneOpponentId === 'Yasuo') p -= 0.3
    m.result = rand() < (sr ? Math.min(0.92, Math.max(0.08, p)) : 0.5) ? 'WIN' : 'LOSS'
    const win = m.result === 'WIN'
    m.kills = Math.floor(rand() * (win ? (sr ? 13 : 18) : sr ? 8 : 13)) + (win ? 2 : 0)
    m.assists = Math.floor(rand() * (win ? (sr ? 14 : 24) : sr ? 9 : 18)) + 1
    // Synthetic stand-in for the server's performance score: KDA plus a win bonus.
    m.placement = placementFor(perfScore(m.kills, m.deaths, m.assists, win))
    m.award = mockMatchDetail(m, { gameName: '', tagLine: '' }).participants.find((p) => p.isPlayer)?.award
  }
  return matches
}

/** Synthetic stand-in for the server's performance score: KDA plus a win bonus. */
function perfScore(k: number, d: number, a: number, win: boolean) {
  return (k + a) / Math.max(1, d) + (win ? 3 : 0)
}
function placementFor(score: number) {
  return Math.min(10, 1 + Math.floor(9 * Math.exp(-score / 8)))
}

function lever(
  id: string,
  label: string,
  [lifts, drags]: [string, string],
  matches: MatchSummary[],
  test: (m: MatchSummary) => boolean,
  display: WinLever['display'] = 'rate',
): WinLever {
  const proving = matches.filter(test)
  const wins = proving.filter((m) => m.result === 'WIN').length
  const overall = matches.filter((m) => m.result === 'WIN').length / matches.length
  return {
    id,
    label,
    note: wins / proving.length >= overall ? lifts : drags,
    display,
    games: proving.length,
    wins,
    matchIds: proving.map((m) => m.id),
  }
}

function buildLevers(matches: MatchSummary[]): WinLever[] {
  if (matches.length === 0) return []
  return [
    lever(
      'deaths-le-4',
      'Deaths ≤ 4',
      ['You win when you stay alive', 'Staying alive isn’t enough'],
      matches,
      (m) => m.deaths <= 4,
    ),
    lever(
      'first-dragon',
      'Your team takes first dragon',
      ['Early drakes convert for you', 'Drakes don’t convert yet'],
      matches,
      (m) => m.teamFirstDragon === true,
    ),
    lever(
      'on-ahri',
      'On Ahri',
      ['Your comfort pick carries', 'Comfort pick, not your best one'],
      matches,
      (m) => m.championId === 'Ahri',
    ),
    lever(
      'session-4-plus',
      'Game 4+ in a session',
      ['You warm up late', 'Late in a session you slip'],
      matches,
      (m) => m.sessionGame >= 4,
    ),
    lever(
      'vs-yasuo',
      'vs Yasuo',
      ['You’ve got his number', 'You keep facechecking this one'],
      matches,
      (m) => m.laneOpponentId === 'Yasuo',
      'record',
    ),
  ]
    .filter((l) => l.games > 0)
    .sort((a, b) => b.games - a.games)
}

/** Synthetic side per match; mockMatchDetail seats the player on it. */
const sideOf = (m: MatchSummary): Team => (Number(m.id.slice(-1)) % 2 ? 'RED' : 'BLUE')

const tally = (ms: MatchSummary[]): GameRecord => ({
  games: ms.length,
  wins: ms.filter((m) => m.result === 'WIN').length,
})

const PATCH_MS = 14 * 24 * 3600_000
/** Synthetic patch: two-week windows counting back from 16.24 at AS_OF. */
const patchOf = (m: MatchSummary) => `16.${24 - Math.ceil((Date.parse(AS_OF) - Date.parse(m.playedAt)) / PATCH_MS) + 1}`
const total = (ms: MatchSummary[], f: (m: MatchSummary) => number) => ms.reduce((a, m) => a + f(m), 0)
const kdaOf = (ms: MatchSummary[]) =>
  (total(ms, (m) => m.kills) + total(ms, (m) => m.assists)) /
  Math.max(
    total(ms, (m) => m.deaths),
    1,
  )

function statLine(ms: MatchSummary[]): StatLine {
  const n = ms.length || 1
  const minutes = total(ms, (m) => m.durationSec) / 60
  const known = ms.filter((m) => m.teamFirstDragon !== null)
  return {
    games: ms.length,
    deaths: total(ms, (m) => m.deaths) / n,
    kda: kdaOf(ms),
    csPerMin: minutes ? total(ms, (m) => m.cs) / minutes : 0,
    minutes: minutes / n,
    firstDragon: { known: known.length, taken: known.filter((m) => m.teamFirstDragon).length },
  }
}

/** Same rules as @towerdive/db insights() (can't import it here), over newest-first synthetic matches. */
function buildInsights(matches: MatchSummary[]): Insights {
  const rate = (r: GameRecord) => r.wins / r.games
  const ranked = [...Map.groupBy(matches, (m) => m.laneOpponentId)]
    .filter((e): e is [string, MatchSummary[]] => e[0] !== null && e[1].length >= 3)
    .map(([championId, ms]) => ({
      championId,
      championName: ms[0]?.laneOpponentName ?? championId,
      ...tally(ms),
      matchIds: ms.map((m) => m.id),
    }))
    .sort((a, b) => rate(b) - rate(a) || b.games - a.games)
  const best = ranked.slice(0, Math.min(3, Math.ceil(ranked.length / 2)))
  const worst = ranked
    .slice(best.length)
    .sort((a, b) => rate(a) - rate(b) || b.games - a.games)
    .slice(0, 3)
  const results = matches.map((m): 'WIN' | 'LOSS' => (m.result === 'WIN' ? 'WIN' : 'LOSS'))
  const runs = { WIN: 0, LOSS: 0 }
  let run = 0
  results.forEach((r, i) => {
    run = results[i - 1] === r ? run + 1 : 1
    runs[r] = Math.max(runs[r], run)
  })
  const first = results[0]
  const len = first ? results.findIndex((r) => r !== first) : 0
  const { summary, recent20 } = computeInsightsSummary(matches)
  return {
    games: matches.length,
    summary,
    recent20,
    pool: computeInsightsPool(matches),
    sides: {
      blue: tally(matches.filter((m) => sideOf(m) === 'BLUE')),
      red: tally(matches.filter((m) => sideOf(m) === 'RED')),
    },
    matchups: { best, worst },
    form: {
      recent: results.slice(0, 10),
      streak: first ? { result: first, length: len === -1 ? results.length : len } : null,
      longestWin: runs.WIN,
      longestLoss: runs.LOSS,
      bySessionGame: [1, 2, 3, 4]
        .map((game) => ({ game, ...tally(matches.filter((m) => Math.min(m.sessionGame, 4) === game)) }))
        .filter((b) => b.games > 0),
    },
    winConditions: {
      wins: statLine(matches.filter((m) => m.result === 'WIN')),
      losses: statLine(matches.filter((m) => m.result === 'LOSS')),
    },
    playstyle: computePlaystyle(matches),
    roles: ORDER.flatMap((role) => {
      const ms = matches.filter((m) => m.role === role)
      const champions = [...Map.groupBy(ms, (m) => m.championId)]
        .map(([championId, cs]) => ({
          championId,
          championName: cs[0]?.championName ?? championId,
          ...tally(cs),
          matchIds: cs.map((m) => m.id),
        }))
        .sort((a, b) => b.games - a.games || b.wins - a.wins || a.championName.localeCompare(b.championName))
      return ms.length ? [{ role, ...tally(ms), matchIds: ms.map((m) => m.id), champions }] : []
    }),
    // Patch minors are all two digits here, so a plain string sort is numeric.
    patches: [...Map.groupBy(matches, patchOf)]
      .map(([patch, ms]) => ({ patch, ...tally(ms), kda: kdaOf(ms), matchIds: ms.map((m) => m.id) }))
      .sort((a, b) => b.patch.localeCompare(a.patch)),
  }
}

/** Same ladder maths as @towerdive/db ladderPoints() (can't import it here). */
function ladder(r: PastRank): number {
  const tier = tierSchema.options.indexOf(r.tier)
  const master = tierSchema.options.indexOf('MASTER')
  return tier >= master
    ? master * 400 + r.lp
    : tier * 400 + ['IV', 'III', 'II', 'I'].indexOf(r.division ?? 'IV') * 100 + r.lp
}

/** Same rules as @towerdive/db seasonCard(), over oldest-first synthetic snapshots of one season. */
function buildSeason(rank: Rank | null, rows: RankSnapshot[], lastSeason: PastRank | null): SeasonCard {
  const start = rows[0] ?? null
  const peak = rows.reduce<RankSnapshot | null>((p, r) => (!p || ladder(r) > ladder(p) ? r : p), null)
  return {
    snapshots: rows.length,
    start,
    peak,
    lpChange: rank && start && rows.length >= 2 ? ladder(rank) - ladder(start) : null,
    lastSeason,
  }
}

/** Nightlane's season since towerdive started tracking: Emerald IV in mid-November, a peak at Emerald I, now II. */
const SNAPSHOTS: RankSnapshot[] = [
  { tier: 'EMERALD', division: 'IV', lp: 20, wins: 118, losses: 104, at: '2026-11-14T19:12:00.000Z' },
  { tier: 'EMERALD', division: 'III', lp: 55, wins: 127, losses: 108, at: '2026-11-21T21:40:00.000Z' },
  { tier: 'EMERALD', division: 'I', lp: 31, wins: 138, losses: 113, at: '2026-12-02T20:05:00.000Z' },
  { tier: 'EMERALD', division: 'II', lp: 64, wins: 142, losses: 121, at: '2026-12-09T09:58:00.000Z' },
]

/** Nightlane's Flex: Gold I when tracking started, peak Platinum I, now Platinum I 22 LP. */
const FLEX_SNAPSHOTS: RankSnapshot[] = [
  { tier: 'GOLD', division: 'I', lp: 70, wins: 9, losses: 7, at: '2026-11-15T20:00:00.000Z' },
  { tier: 'PLATINUM', division: 'I', lp: 41, wins: 16, losses: 10, at: '2026-12-01T21:10:00.000Z' },
  { tier: 'PLATINUM', division: 'I', lp: 22, wins: 18, losses: 12, at: '2026-12-08T19:30:00.000Z' },
]
const NO_SEASON = buildSeason(null, [], null)

type RankPos = Pick<Rank, 'tier' | 'division' | 'lp'>
const DIVS = ['IV', 'III', 'II', 'I'] as const
/** Inverse of ladder() (Master+ on one LP scale from Master 0). */
function fromLadder(points: number): RankPos {
  const t = Math.floor(points / 400)
  const master = tierSchema.options.indexOf('MASTER')
  if (t >= master) return { tier: 'MASTER', division: null, lp: points - master * 400 }
  return {
    tier: tierSchema.options[t] ?? 'IRON',
    division: DIVS[Math.floor((points % 400) / 100)] ?? 'IV',
    lp: points % 100,
  }
}

const lpGameOf = (m: MatchSummary): LpGame => ({
  matchId: m.id,
  championId: m.championId,
  championName: m.championName,
  role: m.role,
  result: m.result === 'WIN' ? 'WIN' : 'LOSS',
  kills: m.kills,
  deaths: m.deaths,
  assists: m.assists,
  cs: m.cs,
  damage: m.damage,
  items: m.items,
  durationSec: m.durationSec,
  playedAt: m.playedAt,
})

/** Older synthetic ranked games (before the stored history window), so the demo line covers the season. */
function olderGames(count: number, seed: number, from: number, to: number): LpGame[] {
  const rand = rng(seed)
  return Array.from({ length: count }, (_, i) => {
    const champ = pickWeighted(rand, POOL, (c) => c.games)
    const durationSec = Math.round((21 + rand() * 16) * 60)
    const win = rand() < 0.53
    const deaths = Math.floor(rand() * rand() * 11)
    return {
      matchId: `EUW1_${7_300_000_000 - i * 6131}`,
      championId: champ.championId,
      championName: champ.championName,
      role: champ.role,
      result: win ? 'WIN' : 'LOSS',
      kills: Math.floor(rand() * (win ? 12 : 7)),
      deaths,
      assists: Math.floor(rand() * 12),
      cs: Math.round((durationSec / 60) * (6 + rand() * 2.6)),
      damage: Math.round((durationSec / 60) * (550 + rand() * 650)),
      items: buildFor(champ.role, 'BLUE', durationSec / 60),
      durationSec,
      // Sessions of ~3 games a day or two apart.
      playedAt: new Date(
        from + ((to - from) * Math.floor(i / 3)) / Math.ceil(count / 3) + (i % 3) * 40 * 60_000 + 19 * 3600_000,
      ).toISOString(),
    } satisfies LpGame
  }).sort((a, b) => Date.parse(a.playedAt) - Date.parse(b.playedAt))
}

const endOf = (g: LpGame) => Date.parse(g.playedAt) + g.durationSec * 1000

/**
 * A synthetic LP line ending at `end`: about 1 in 5 points covers several games (played without the app), one LP
 * change has no game. Same point rules as @towerdive/db lpHistory().
 */
function buildLpLine(games: LpGame[], end: RankPos, seed: number): LpPoint[] {
  const first = games[0]
  if (!first) return []
  const rand = rng(seed)
  const delta = games.map((g) => (g.result === 'WIN' ? 18 + Math.floor(rand() * 8) : -(15 + Math.floor(rand() * 7))))
  const nogameAt = Math.floor(games.length / 2)
  let at = ladder(end) - delta.reduce((a, d) => a + d, 0) - 10
  const point = (t: number, kind: LpPoint['kind'], d: number | null, gs: LpGame[]): LpPoint => ({
    at: new Date(Math.min(t, Date.parse(AS_OF) - 600_000)).toISOString(),
    ...fromLadder(at),
    kind,
    delta: d,
    games: gs,
  })
  const out = [point(endOf(first) - 86_400_000, 'start', null, [])]
  for (let i = 0; i < games.length; ) {
    let n = 1
    if (rand() < 0.22)
      while (
        n < 3 &&
        i + n < games.length &&
        endOf(games[i + n] as LpGame) - endOf(games[i] as LpGame) < 0.6 * 86_400_000
      )
        n++
    const gs = games.slice(i, i + n)
    const d = delta.slice(i, i + n).reduce((a, x) => a + x, 0)
    at += d
    out.push(point(endOf(gs[gs.length - 1] as LpGame) + 1_800_000, n > 1 ? 'multi' : 'game', d, gs))
    if (i < nogameAt && i + n >= nogameAt) {
      at += 10
      out.push(point(endOf(gs[gs.length - 1] as LpGame) + 0.8 * 86_400_000, 'nogame', 10, []))
    }
    i += n
  }
  return out
}

/** Synthetic profile fixtures for the profile UI's states. */
/**
 * Players met in 2+ games: [name, tag, meetings newest first, days since last seen, their champions].
 * A meeting is side (w = your team, a = enemy) + your result (W, L, R = remake). Same rules as encounters() in
 * @towerdive/db: remakes count as games, not in W–L; sorted games desc, then most recent.
 */
const MET: [string, string, string, number, [string, string][]][] = [
  [
    'Kaelith',
    'EUW',
    'wW wW wL wW wR wW wL aW',
    0.1,
    [
      ['Thresh', 'Thresh'],
      ['Nautilus', 'Nautilus'],
      ['Rakan', 'Rakan'],
    ],
  ],
  [
    'Borovik',
    '1337',
    'aL aL aW aL aL',
    1,
    [
      ['Darius', 'Darius'],
      ['Garen', 'Garen'],
    ],
  ],
  [
    'lil pengu',
    'EUW',
    'wW wW wW wL wW',
    0.4,
    [
      ['Lulu', 'Lulu'],
      ['Nami', 'Nami'],
    ],
  ],
  [
    'Szymon Z',
    'PL1',
    'aW wL aW aW wW',
    3,
    [
      ['Viego', 'Viego'],
      ['LeeSin', 'Lee Sin'],
      ['Kindred', 'Kindred'],
      ['Graves', 'Graves'],
    ],
  ],
  [
    'DoubleTap Dan',
    'EUW',
    'wL wL aW wL',
    5,
    [
      ['Jinx', 'Jinx'],
      ['Caitlyn', 'Caitlyn'],
    ],
  ],
  ['Méabh', 'IRL', 'aL aW aL aW', 9, [['Ahri', 'Ahri']]],
  [
    'TheRealZed',
    'ZED',
    'aW aW aW',
    2,
    [
      ['Zed', 'Zed'],
      ['Yasuo', 'Yasuo'],
    ],
  ],
  [
    'Night Owl',
    '0300',
    'wW wR wW',
    14,
    [
      ['Sona', 'Sona'],
      ['Seraphine', 'Seraphine'],
    ],
  ],
  ['kappa kappa', '123', 'wL aL aW', 6, [['Teemo', 'Teemo']]],
  [
    'Arkadiusz',
    'EUNE',
    'aL aL aL',
    21,
    [
      ['Nasus', 'Nasus'],
      ['Mordekaiser', 'Mordekaiser'],
    ],
  ],
  ['Fenn', 'EUW', 'wW wW', 1, [['Braum', 'Braum']]],
  ['xX Shaco Xx', 'EUW', 'aW aL', 30, [['Shaco', 'Shaco']]],
  [
    'Sixteen Chars Ok',
    'LONG',
    'wL aW',
    40,
    [
      ['Ezreal', 'Ezreal'],
      ['Varus', 'Varus'],
      ['Smolder', 'Smolder'],
    ],
  ],
  ['Ralu', 'RO1', 'wW aL', 11, [['Leona', 'Leona']]],
  ['Toothless', 'EUW', 'aR aW', 16, [['Malphite', 'Malphite']]],
]

/** Ranks for the players who have a stored profile (most don't: match rows carry no ranks). */
const MET_RANKS: (PastRank | null)[] = [
  { tier: 'EMERALD', division: 'III', lp: 22 },
  { tier: 'DIAMOND', division: 'IV', lp: 61 },
  { tier: 'PLATINUM', division: 'I', lp: 75 },
]

/** Data Dragon 14.24 profile icon ids, one per MET row. */
const MET_ICONS = [5367, 4655, 3478, 6498, 4020, 3505, 29, 3381, 23, 0, 588, 6622, 1, 4884, 18]

/** Demo duo partners: one under 10 games together (dimmed), one without a stored rank (no badge). */
const DUOS: DuoPartner[] = [
  {
    puuid: 'synthetic-met-2',
    riotId: { gameName: 'lil pengu', tagLine: 'EUW' },
    profileIconId: 3478,
    rank: { tier: 'PLATINUM', division: 'I', lp: 75 },
    games: 23,
    remakes: 1,
    wins: 12,
    losses: 10,
    champions: [
      { championId: 'Lulu', championName: 'Lulu', games: 10 },
      { championId: 'Nami', championName: 'Nami', games: 8 },
      { championId: 'Janna', championName: 'Janna', games: 3 },
      { championId: 'Karma', championName: 'Karma', games: 2 },
    ],
  },
  {
    puuid: 'synthetic-met-0',
    riotId: { gameName: 'Kaelith', tagLine: 'EUW' },
    profileIconId: 5367,
    rank: { tier: 'EMERALD', division: 'III', lp: 22 },
    games: 14,
    remakes: 0,
    wins: 9,
    losses: 5,
    champions: [
      { championId: 'Thresh', championName: 'Thresh', games: 7 },
      { championId: 'Nautilus', championName: 'Nautilus', games: 4 },
      { championId: 'Rakan', championName: 'Rakan', games: 3 },
    ],
  },
  {
    puuid: 'synthetic-met-7',
    riotId: { gameName: 'Night Owl', tagLine: '0300' },
    profileIconId: 3381,
    rank: null,
    games: 6,
    remakes: 0,
    wins: 2,
    losses: 4,
    champions: [
      { championId: 'Sona', championName: 'Sona', games: 4 },
      { championId: 'Seraphine', championName: 'Seraphine', games: 2 },
    ],
  },
]

function buildEncounters(games: number): Encounters {
  const players = MET.map(([gameName, tagLine, seq, days, champs], i): Encounter => {
    const e: Encounter = {
      // One u.gg-only player (no puuid), like real scraped rows.
      puuid: i === 9 ? null : `synthetic-met-${i}`,
      riotId: { gameName, tagLine },
      // The u.gg-only player has no icon either: the UI shows its fallback.
      profileIconId: i === 9 ? null : (MET_ICONS[i] ?? null),
      rank: MET_RANKS[i] ?? null,
      games: 0,
      withGames: 0,
      againstGames: 0,
      remakes: 0,
      with: { wins: 0, losses: 0 },
      against: { wins: 0, losses: 0 },
      lastSeen: new Date(Date.parse(AS_OF) - days * 86_400_000).toISOString(),
      champions: [],
    }
    const counts = new Map<string, number>()
    for (const [k, [side, res]] of seq.split(' ').map((t, j) => [j, t] as const)) {
      e.games++
      const same = side === 'w'
      if (same) e.withGames++
      else e.againstGames++
      if (res === 'R') e.remakes++
      else e[same ? 'with' : 'against'][res === 'W' ? 'wins' : 'losses']++
      const [id] = champs[k % champs.length] as [string, string]
      counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    e.champions = champs
      .map(([championId, championName]) => ({ championId, championName, games: counts.get(championId) ?? 0 }))
      .filter((c) => c.games > 0)
      .sort((a, b) => b.games - a.games)
    return e
  }).sort((a, b) => b.games - a.games || b.lastSeen.localeCompare(a.lastSeen))
  return { games, total: players.length, players }
}

function buildInsightsByQueue(
  matches: MatchSummary[],
): Partial<Record<SrQueueSliceKey, InsightsQueueSlice>> | undefined {
  const keys: SrQueueSliceKey[] = ['RANKED_SOLO', 'RANKED_FLEX', 'NORMAL', 'CLASH']
  const groups = new Map<SrQueueSliceKey, MatchSummary[]>()
  for (const m of matches) {
    if (m.result === 'REMAKE' || !isSummonersRiftQueue(m.queue)) continue
    const k = queueFilterOf(m.queue) as SrQueueSliceKey
    if (!keys.includes(k)) continue
    const list = groups.get(k)
    if (list) list.push(m)
    else groups.set(k, [m])
  }
  if (groups.size < 2) return undefined
  const out: Partial<Record<SrQueueSliceKey, InsightsQueueSlice>> = {}
  for (const k of keys) {
    const gs = groups.get(k)
    if (gs && gs.length > 0) out[k] = { insights: buildInsights(gs), levers: buildLevers(gs) }
  }
  return out
}

export function mockProfile(variant: MockProfileVariant = 'ready'): Profile {
  const base = {
    puuid: `synthetic-${variant}`,
    platform: 'EUW1' as const,
    refreshedAt: '2026-12-09T10:28:00.000Z',
    asOf: AS_OF,
    synthetic: true,
  }
  if (variant === 'empty') {
    return {
      ...base,
      riotId: { gameName: 'FreshLaner', tagLine: 'EUW' },
      level: 9,
      profileIconId: 29,
      rank: null,
      flexRank: null,
      championPool: [],
      levers: [],
      insights: buildInsights([]),
      summary: null,
      season: NO_SEASON,
      flexSeason: NO_SEASON,
      lpHistory: { solo: [], flex: [] },
      encounters: { games: 0, total: 0, players: [] },
      duos: [],
      matches: [],
      historyRecord: [],
    }
  }
  if (variant === 'thin') {
    const matches = buildMatches(7, 99)
    const pool = new Map<string, ChampionPoolEntry>()
    for (const m of matches) {
      if (!m.role) continue
      const e = pool.get(m.championId) ?? {
        championId: m.championId,
        championName: m.championName,
        role: m.role,
        queue: 'RANKED_SOLO' as const,
        games: 0,
        wins: 0,
        stats: { ...NO_STATS },
      }
      e.games++
      if (m.result === 'WIN') e.wins++
      if (e.stats) {
        e.stats.kills += m.kills
        e.stats.deaths += m.deaths
        e.stats.assists += m.assists
        e.stats.cs += m.cs
        e.stats.damage += m.damage
        // Synthetic: MatchSummary carries no gold, so ~420 gold/min.
        e.stats.gold += Math.round(m.durationSec * 7)
        e.stats.seconds = (e.stats.seconds ?? 0) + m.durationSec
      }
      pool.set(m.championId, e)
    }
    const championPool = [...pool.values()].sort((a, b) => b.games - a.games)
    const srMatches = matches.filter((m) => isSummonersRiftQueue(m.queue))
    const insights = buildInsights(srMatches)
    const insightsByQueue = buildInsightsByQueue(srMatches)
    // Placements just done: one snapshot, so the season card has no peak or movement yet.
    const rank: Rank = { queue: 'RANKED_SOLO_5x5', tier: 'SILVER', division: 'I', lp: 12, wins: 4, losses: 3 }
    return {
      ...base,
      riotId: { gameName: 'SecondAccount', tagLine: 'EUW' },
      level: 31,
      profileIconId: 588,
      rank,
      flexRank: null,
      championPool,
      levers: buildLevers(srMatches),
      insights,
      ...(insightsByQueue && { insightsByQueue }),
      summary: summaryLine(insights, championPool),
      season: buildSeason(rank, [{ ...rank, at: '2026-12-08T18:30:00.000Z' }], null),
      flexSeason: NO_SEASON,
      lpHistory: {
        solo: [
          {
            at: '2026-12-08T18:30:00.000Z',
            tier: 'SILVER',
            division: 'I',
            lp: 12,
            kind: 'start',
            delta: null,
            games: [],
          },
        ],
        flex: [],
      },
      // Placement games only: nobody met twice yet.
      encounters: { games: matches.length, total: 0, players: [] },
      duos: [],
      matches,
      historyRecord: [],
    }
  }
  const matches = buildMatches(80, 412, true)
  const srMatches = matches.filter((m) => isSummonersRiftQueue(m.queue))
  const insights = buildInsights(srMatches)
  const insightsByQueue = buildInsightsByQueue(srMatches)
  const rank: Rank = { queue: 'RANKED_SOLO_5x5', tier: 'EMERALD', division: 'II', lp: 64, wins: 142, losses: 121 }
  const flexRank: Rank = { queue: 'RANKED_FLEX_SR', tier: 'PLATINUM', division: 'I', lp: 22, wins: 18, losses: 12 }
  return {
    ...base,
    riotId:
      variant === 'long'
        ? { gameName: 'WWWWWWWWWWWWWWWW', tagLine: 'WWWWW' }
        : { gameName: 'Nightlane', tagLine: 'EUW' },
    level: 412,
    profileIconId: 4568,
    rank,
    flexRank,
    championPool: POOL,
    levers: buildLevers(srMatches),
    insights,
    ...(insightsByQueue && { insightsByQueue }),
    summary: summaryLine(insights, POOL),
    season: buildSeason(rank, SNAPSHOTS, { tier: 'PLATINUM', division: 'I', lp: 48 }),
    flexSeason: buildSeason(flexRank, FLEX_SNAPSHOTS, { tier: 'GOLD', division: 'I', lp: 12 }),
    lpHistory: lpHistoryOf(matches, rank, flexRank),
    encounters: buildEncounters(matches.length),
    duos: DUOS,
    matches,
    historyRecord: [],
  }
}

function lpHistoryOf(matches: MatchSummary[], rank: Rank, flexRank: Rank) {
  const ranked = (q: Queue) =>
    matches
      .filter((m) => m.queue === q && m.result !== 'REMAKE')
      .map(lpGameOf)
      .sort((a, b) => Date.parse(a.playedAt) - Date.parse(b.playedAt))
  const solo = ranked('RANKED_SOLO')
  const flex = ranked('RANKED_FLEX')
  const before = (g: LpGame | undefined) => (g ? Date.parse(g.playedAt) - 86_400_000 : Date.parse(AS_OF))
  return {
    solo: buildLpLine([...olderGames(44, 77, Date.parse('2026-09-07T00:00:00Z'), before(solo[0])), ...solo], rank, 7),
    flex: buildLpLine(
      [...olderGames(10, 78, Date.parse('2026-10-02T00:00:00Z'), before(flex[0])), ...flex],
      flexRank,
      21,
    ),
  }
}

const NAMES = [
  ['Duskward', 'EUW'],
  ['tiltproof', '0001'],
  ['Lanternjaw', 'EUW'],
  ['quietcarry', 'WEST'],
  ['NoFlashNoProb', 'EUW'],
  ['Mossbank', '2210'],
  ['paperplanes', 'EUW'],
  ['WardHoarder', 'EUW'],
  ['saltflats', 'GG1'],
  ['Brightmoor', 'EUW'],
  ['halfstack', 'EUW'],
  ['Kettleblack', '777'],
] as const

const ROSTER: Record<Role, [string, string][]> = {
  TOP: [
    ['Darius', 'Darius'],
    ['Ornn', 'Ornn'],
    ['Jax', 'Jax'],
    ['Fiora', 'Fiora'],
  ],
  JUNGLE: [
    ['LeeSin', 'Lee Sin'],
    ['Viego', 'Viego'],
    ['Vi', 'Vi'],
    ['Graves', 'Graves'],
  ],
  MIDDLE: [
    ['Yone', 'Yone'],
    ['Zed', 'Zed'],
    ['Vex', 'Vex'],
    ['Galio', 'Galio'],
  ],
  BOTTOM: [
    ['Kaisa', "Kai'Sa"],
    ['Jinx', 'Jinx'],
    ['Caitlyn', 'Caitlyn'],
    ['Ezreal', 'Ezreal'],
  ],
  UTILITY: [
    ['Thresh', 'Thresh'],
    ['Nautilus', 'Nautilus'],
    ['Lulu', 'Lulu'],
    ['Braum', 'Braum'],
  ],
}
// Data Dragon 14.24 item ids per role and side: six slots then trinket.
const RED_BUILDS: Record<Role, number[]> = {
  TOP: [3078, 3047, 6610, 3065, 3742, 0, 3340],
  JUNGLE: [6676, 3142, 3111, 6694, 3033, 0, 3364],
  MIDDLE: [6653, 3020, 3165, 3102, 3100, 0, 3340],
  BOTTOM: [6672, 3006, 3046, 3031, 3033, 0, 3363],
  UTILITY: [3504, 3222, 3109, 2065, 0, 0, 3364],
}
const BUILDS: Record<Role, number[]> = {
  TOP: [3071, 3053, 3047, 3075, 6333, 3742, 3340],
  JUNGLE: [6692, 3071, 3111, 3156, 6694, 3814, 3364],
  MIDDLE: [6655, 3020, 4645, 3089, 3157, 3135, 3340],
  BOTTOM: [3031, 3006, 3094, 3036, 3072, 3026, 3363],
  UTILITY: [3190, 3117, 3107, 3050, 0, 0, 3364],
}
const ORDER: Role[] = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']

/** Finished items by game length: about one per 6.5 minutes. */
function buildFor(role: Role, team: 'BLUE' | 'RED', min: number): number[] {
  const done = Math.min(6, Math.floor(min / 6.5))
  return (team === 'BLUE' ? BUILDS : RED_BUILDS)[role].map((id, i) => (i < 6 && i >= done ? 0 : id))
}

/** Synthetic post-game detail for a summary from mockProfile; deterministic per match id. */
export function mockAccount(): Account {
  const me: LinkedAccount = {
    puuid: 'mock-puuid-nightlane',
    riotId: { gameName: 'Nightlane', tagLine: 'EUW' },
    platform: 'EUW1',
    profileIconId: 4568,
    rank: { tier: 'EMERALD', division: 'II', lp: 58 },
    primary: true,
    linkedAt: '2026-11-02T18:00:00.000Z',
    lastSeenAt: '2026-12-11T09:00:00.000Z',
    showLook: true,
    customisation: { ...EMPTY_CUSTOMISATION, savedAt: null },
    listAsAlt: true,
    streak: { result: 'WIN', count: 3 },
    lastGame: {
      matchId: 'EUW1_7412000000',
      queue: 'RANKED_SOLO',
      championName: 'Orianna',
      championId: 'Orianna',
      result: 'WIN',
      endedAt: '2026-12-11T08:48:00.000Z',
    },
    shareStatus: true,
  }
  const fav = (gameName: string, tagLine: string, profileIconId: number, i: number): Favourite => ({
    riotId: { gameName, tagLine },
    platform: 'EUW1',
    profileIconId,
    rank: { tier: 'DIAMOND', division: 'IV', lp: 12 },
    streak: { result: i % 2 ? 'LOSS' : 'WIN', count: 2 + i },
    addedAt: new Date(Date.parse('2026-12-10T12:00:00.000Z') - i * 7 * 86_400_000).toISOString(),
    towerdive: i === 0,
  })
  return {
    displayName: 'Nightlane',
    avatarUrl: null,
    providers: ['discord'],
    signIns: [{ provider: 'discord', handle: 'nightlane@example.com', connectedAt: '2026-11-02T18:00:00.000Z' }],
    linked: [me],
    primary: me,
    favourites: [
      fav('Duskward', 'EUW', 5367, 0),
      fav('paperplanes', 'EUW', 4655, 1),
      fav('quietcarry', 'WEST', 3478, 2),
    ],
    isAdmin: false,
    id: 'mock-user',
  }
}

export function mockMatchDetail(m: MatchSummary, playerName: { gameName: string; tagLine: string }): MatchDetail {
  const rand = rng(Number(m.id.replace(/\D/g, '').slice(-6)))
  const playerWon = m.result === 'WIN'
  const side = sideOf(m)
  const min = m.durationSec / 60
  const players: MatchParticipant[] = []
  // Nine distinct names per game: shuffle once, take in order.
  const names = NAMES.map((n) => ({ n, r: rand() }))
    .sort((a, b) => a.r - b.r)
    .map((x) => x.n)
  const sr = m.role !== null
  const wardless = WARDLESS_QUEUES.has(m.queue)
  const playerSlot = Math.floor(rand() * 5)
  let nameIdx = 0
  for (const team of ['BLUE', 'RED'] as const) {
    for (let idx = 0; idx < ORDER.length; idx++) {
      const slotRole = ORDER[idx] as Role
      const isPlayer = team === side && (sr ? slotRole === m.role : idx === playerSlot)
      const won = (team === side) === playerWon
      const [championId, championName] = isPlayer
        ? [m.championId, m.championName]
        : sr && team !== side && slotRole === m.role && m.laneOpponentId !== null
          ? [m.laneOpponentId, m.laneOpponentName]
          : (ROSTER[slotRole][Math.floor(rand() * 4)] as [string, string])
      const [gameName, tagLine] = isPlayer
        ? [playerName.gameName, playerName.tagLine]
        : (names[nameIdx++] as readonly [string, string])
      const support = sr && slotRole === 'UTILITY'
      const kills = isPlayer ? m.kills : Math.floor(rand() * (won ? 11 : 7) * (support ? 0.3 : 1))
      const deaths = isPlayer ? m.deaths : Math.floor(rand() * (won ? 6 : 9))
      const assists = isPlayer ? m.assists : Math.floor(rand() * (support ? 18 : 11)) + 1
      const items = isPlayer
        ? m.items
        : wardless
          ? [...buildFor(slotRole, team, min).slice(0, 6), 0]
          : buildFor(slotRole, team, min)
      players.push({
        gameName,
        tagLine,
        championId,
        championName,
        team,
        role: sr ? slotRole : null,
        kills,
        deaths,
        assists,
        cs: isPlayer
          ? m.cs
          : Math.round(
              min * (wardless ? 2 + rand() * 1.5 : support ? 1.2 : slotRole === 'JUNGLE' ? 5.8 : 6.5 + rand() * 2),
            ),
        damage: Math.round((support ? 7000 : 14000 + kills * 1500 + rand() * 9000) * (min / 28)),
        gold: Math.round(min * (support ? 270 : 390 + kills * 12)),
        visionScore: wardless
          ? 0
          : isPlayer
            ? m.visionScore
            : Math.round(min * (support ? 2.4 : slotRole === 'JUNGLE' ? 1.3 : 0.8) + rand() * 6),
        items,
        ...(isPlayer ? { spells: m.spells, keystone: m.keystone, subStyle: m.subStyle } : kitFor(sr ? slotRole : null)),
        placement: m.placement,
        isPlayer,
      })
    }
  }
  // The player's kills + assists can't exceed their team's kills: top up a teammate's kills if needed.
  const me = players.find((p) => p.isPlayer)
  const mates = players.filter((p) => p.team === side && !p.isPlayer)
  if (me && mates[0]) {
    const teamKills = me.kills + mates.reduce((s, p) => s + p.kills, 0)
    const short = me.kills + me.assists - teamKills
    if (short > 0) mates[0].kills += short
  }
  // Rank everyone but the player by score, then fit them around the player's known placement.
  const winner = playerWon === (side === 'BLUE') ? 'BLUE' : 'RED'
  const others = players
    .filter((p) => !p.isPlayer)
    .sort(
      (a, b) =>
        perfScore(b.kills, b.deaths, b.assists, b.team === winner) -
        perfScore(a.kills, a.deaths, a.assists, a.team === winner),
    )
  const slots = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter((n) => n !== m.placement)
  others.forEach((p, i) => {
    p.placement = slots[i] as number
  })
  for (const p of players) p.award = teamAward(p, players, winner, m.result === 'REMAKE')
  return { id: m.id, winningTeam: winner, durationSec: m.durationSec, participants: players }
}
