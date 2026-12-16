import {
  type Encounter,
  isSummonersRiftQueue,
  type LcuEndOfGame,
  type LpReport,
  lpReportSchema,
  type MatchDetail,
  type MatchParticipant,
  type MatchSummary,
  type Platform,
  type Profile,
  queueById,
  type WinLever,
} from '@towerdive/shared'
import { duration, roleLabel } from '../lib/format.ts'

/** The last game's summary as the desktop keeps it (`towerdive:lastGameSummary`): LCU numbers + who played. */
export type GameSummaryRecord = {
  eog: LcuEndOfGame
  account: { gameName: string; tagLine: string; platform: Platform | null; profileIconId: number }
}
export const LAST_GAME_KEY = 'towerdive:lastGameSummary'

/** Shorter than this is a remake even without the LCU's early-surrender flag. */
const REMAKE_SEC = 5 * 60
const NO_SUMMARY_TYPES = new Set(['CUSTOM_GAME', 'PRACTICE_GAME', 'TUTORIAL_GAME'])

/**
 * skip = no summary at all (remakes, custom / practice / tutorial games); rift = card + debrief (a Summoner's Rift queue
 * the server stores); card = card only (ARAM, Arena, URF / rotating modes).
 */
export function summaryKind(eog: LcuEndOfGame): 'skip' | 'rift' | 'card' {
  if (eog.earlySurrender || eog.durationSec < REMAKE_SEC || NO_SUMMARY_TYPES.has(eog.gameType)) return 'skip'
  if (eog.gameMode !== 'CLASSIC') return 'card'
  if (eog.queueId === null) return 'rift'
  const queue = queueById[eog.queueId as keyof typeof queueById]
  return queue !== undefined && isSummonersRiftQueue(queue) ? 'rift' : 'card'
}

/** Riot match id of the game (`EUW1_8071948858`), or null while the client's region is unknown. */
export const matchIdOf = (r: GameSummaryRecord) => (r.account.platform ? `${r.account.platform}_${r.eog.gameId}` : null)

const LP_QUEUES: Record<number, LpReport['queue']> = { 420: 'RANKED_SOLO_5x5', 440: 'RANKED_FLEX_SR' }

/**
 * The desktop's `POST /lp-reports` body for a ranked Solo/Flex game once the client has counted its LP; null otherwise
 * (other queues, LP not in yet, region unknown, remake).
 */
export function lpReportOf(r: GameSummaryRecord): LpReport | null {
  const { eog, account } = r
  const queue = eog.queueId === null ? undefined : LP_QUEUES[eog.queueId]
  if (!queue || eog.lpDelta === null || !eog.rank || !account.platform || summaryKind(eog) === 'skip') return null
  const parsed = lpReportSchema.safeParse({
    platform: account.platform,
    gameName: account.gameName,
    tagLine: account.tagLine,
    gameId: eog.gameId,
    queue,
    lpDelta: eog.lpDelta,
    tier: eog.rank.tier.toUpperCase(),
    division: eog.rank.division,
    lp: eog.rank.lp,
    endedAt: eog.endedAt,
  })
  return parsed.success ? parsed.data : null
}

const QUEUE_NAMES: Record<number, string> = {
  400: 'Normal Draft',
  420: 'Ranked Solo/Duo',
  430: 'Normal Blind',
  440: 'Ranked Flex',
  450: 'ARAM',
  480: 'Swiftplay',
  490: 'Quickplay',
  700: 'Clash',
  720: 'ARAM Clash',
  900: 'ARURF',
  1020: 'One for All',
  1400: 'Ultimate Spellbook',
  1700: 'Arena',
  1710: 'Arena',
  1900: 'URF',
  2300: 'Brawl',
  2400: 'ARAM Mayhem',
}
const MODE_NAMES: Record<string, string> = { CLASSIC: 'Summoner’s Rift', ARAM: 'ARAM', CHERRY: 'Arena' }

export function queueName(eog: Pick<LcuEndOfGame, 'queueId' | 'gameMode'>): string {
  return (
    (eog.queueId !== null && QUEUE_NAMES[eog.queueId]) ||
    MODE_NAMES[eog.gameMode] ||
    eog.gameMode.charAt(0) + eog.gameMode.slice(1).toLowerCase()
  )
}

export const isArena = (eog: LcuEndOfGame) => eog.gameMode === 'CHERRY' || eog.placement !== null

/** (K + A) / D, deaths floored at 1. */
export const kdaRatio = (e: Pick<LcuEndOfGame, 'kills' | 'deaths' | 'assists'>) =>
  (e.kills + e.assists) / Math.max(1, e.deaths)

export const killPart = (e: LcuEndOfGame) =>
  e.teamKills ? `${Math.round(((e.kills + e.assists) / e.teamKills) * 100)}%` : '–'

/** The card's multikill chip: triple and up only; null for records saved before the field existed. */
export const multiKillName = (n: number | undefined) =>
  n === undefined || n < 3 ? null : n === 3 ? 'Triple kill' : n === 4 ? 'Quadra kill' : 'Pentakill'

export const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n))

/** "10 Dec 2026" in the viewer's own zone (it's their game, on their machine). */
export const cardDate = (ms: number) =>
  new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** "+21 LP" / "−18 LP" (a real minus sign); null hides it. */
export const lpText = (d: number | null) => (d === null ? null : `${d >= 0 ? '+' : '−'}${Math.abs(d)} LP`)

const TIERS = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND']
const DIVISIONS = ['IV', 'III', 'II', 'I']

/**
 * "Promoted" / "Demoted" when the LP change crossed a division or tier, else null. Inverts the desktop's ladder (Rust
 * `ladder` in lcu/events.rs: 400 per tier, 100 per division, Master and above one pool), so moves within Master+ never show.
 */
export function rankMove(rank: LcuEndOfGame['rank'], lpDelta: number | null): 'Promoted' | 'Demoted' | null {
  if (!rank || !lpDelta) return null
  const apex = ['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(rank.tier)
  const t = TIERS.indexOf(rank.tier)
  const d = DIVISIONS.indexOf(rank.division ?? '')
  if (!apex && (t < 0 || d < 0)) return null
  const after = apex ? TIERS.length * 400 + rank.lp : t * 400 + d * 100 + rank.lp
  const band = (p: number) => Math.min(Math.floor(p / 100), TIERS.length * 4)
  if (band(after - lpDelta) === band(after)) return null
  return lpDelta > 0 ? 'Promoted' : 'Demoted'
}

// ─── Win levers against this game ───

export type LeverRow = {
  id: string
  /** What happened this game: "Stayed at 4 deaths". */
  happened: string
  /** The subset of your games this one falls in: "Deaths ≤ 4", "Without first dragon". */
  label: string
  games: number
  wins: number
  /** This game landed on the better side of the lever. */
  held: boolean
  /** Duo-voice fragments for the lead line. */
  phrase: string
  /** "stay at 4 deaths or fewer" → "You win 68% of games where you …". */
  clause: string
  /** Subject for "… was the one lever you held": "Your 4 deaths were". */
  subject: string
}

const NUM = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten']
const word = (n: number) => NUM[n] ?? String(n)

type Ctx = { m: MatchSummary; side: 'BLUE' | 'RED' | null }

/** Wording per lever id, for the side of it this game is on. Unknown ids get a plain reading. */
type Words = Omit<LeverRow, 'id' | 'games' | 'wins' | 'held' | 'subject'> & { subject?: string }

function words(l: WinLever, inside: boolean, c: Ctx): Words {
  const { m } = c
  const name = l.label.replace(/^(On|vs) /, '')
  if (l.id === 'deaths-le-4')
    return inside
      ? {
          happened: `Stayed at ${m.deaths} ${m.deaths === 1 ? 'death' : 'deaths'}`,
          label: 'Deaths ≤ 4',
          phrase: `${word(m.deaths)} ${m.deaths === 1 ? 'death' : 'deaths'}`,
          clause: 'stay at 4 deaths or fewer',
          subject: `Your ${m.deaths} ${m.deaths === 1 ? 'death was' : 'deaths were'}`,
        }
      : { happened: `Died ${m.deaths} times`, label: 'Deaths 5+', phrase: `${m.deaths} deaths`, clause: 'die 5+ times' }
  if (l.id === 'first-dragon')
    return inside
      ? {
          happened: 'Your team took first dragon',
          label: 'First dragon',
          phrase: 'first drake',
          clause: 'your team takes first dragon',
        }
      : {
          happened: m.teamFirstDragon === false ? 'Enemy took first dragon' : 'First dragon unknown',
          label: 'Without first dragon',
          phrase: 'no first drake',
          clause: 'you don’t get first dragon',
        }
  if (l.id === 'blue-side')
    return inside
      ? { happened: 'Blue side', label: 'Blue side', phrase: 'blue side', clause: 'play on blue side' }
      : { happened: 'Red side', label: 'On red side', phrase: 'red side', clause: 'play on red side' }
  if (l.id === 'off-role') {
    const roleName = m.role ? ` (${roleLabel[m.role]})` : ''
    return inside
      ? {
          happened: `Off your main role${roleName}`,
          label: 'Off-role',
          phrase: 'off-role',
          clause: 'play off-role',
        }
      : {
          happened: `Played your main role${roleName}`,
          label: 'On your main role',
          phrase: 'your main role',
          clause: 'play your main role',
        }
  }
  if (l.id === 'session-4-plus')
    return inside
      ? {
          happened: `Game ${m.sessionGame} of your session`,
          label: 'Game 4+ in a session',
          phrase: `game ${m.sessionGame} of the session`,
          clause: 'play 4+ games in a session',
        }
      : {
          happened: `Game ${m.sessionGame} of your session`,
          label: 'Games 1–3 in a session',
          phrase: 'a fresh session',
          clause: 'play one of your first 3 games of a session',
        }
  if (l.id === 'long-games')
    return inside
      ? {
          happened: `Went past 30 min (${duration(m.durationSec)})`,
          label: 'Games over 30 min',
          phrase: 'a long game',
          clause: 'go past 30 minutes',
        }
      : {
          happened: `Done in ${duration(m.durationSec)}`,
          label: 'Games under 30 min',
          phrase: 'a quick game',
          clause: 'finish inside 30 minutes',
        }
  if (l.id.startsWith('on-'))
    return inside
      ? { happened: `On ${name}`, label: `On ${name}`, phrase: name, clause: `play ${name}` }
      : {
          happened: `On ${m.championName}`,
          label: `Not on ${name}`,
          phrase: `off ${name}`,
          clause: `play anything but ${name}`,
        }
  if (l.id.startsWith('vs-'))
    return inside
      ? { happened: `Faced ${name}`, label: `vs ${name}`, phrase: name, clause: `face ${name}` }
      : {
          happened: m.laneOpponentName ? `Faced ${m.laneOpponentName}` : `Didn't face ${name}`,
          label: `Not vs ${name}`,
          phrase: 'no nemesis',
          clause: `dodge ${name}`,
        }
  return { happened: inside ? l.label : `Not ${l.label}`, label: l.label, phrase: l.label, clause: l.label }
}

/**
 * Your top `limit` levers checked against this game: each row is the side of the lever the game fell on (its own win
 * rate, or the complement over your other decided SR games) and whether that side wins more for you.
 */
export function leverRows(profile: Profile, m: MatchSummary, side: Ctx['side'], limit = 5): LeverRow[] {
  const totalGames = profile.insights.games
  const totalWins = profile.insights.sides.blue.wins + profile.insights.sides.red.wins
  const ctx: Ctx = { m, side }
  return profile.levers
    .slice(0, limit)
    .map((l) => {
      const ids = new Set(l.matchIds)
      const inside = l.id === 'blue-side' && side ? side === 'BLUE' : ids.has(m.id)
      const restGames = Math.max(0, totalGames - l.games)
      const restWins = Math.max(0, Math.min(restGames, totalWins - l.wins))
      const g = inside ? l.games : restGames
      const w = inside ? l.wins : restWins
      const other = inside ? { g: restGames, w: restWins } : { g: l.games, w: l.wins }
      const rate = g ? w / g : 0
      const otherRate = other.g ? other.w / other.g : 0
      const w_ = words(l, inside, ctx)
      return {
        id: l.id,
        games: g,
        wins: w,
        held: rate >= otherRate,
        ...w_,
        subject: w_.subject ?? `${cap(w_.phrase)} was`,
      }
    })
    .sort((a, b) => order(a.id) - order(b.id))
}

/** Rows read in this order (the approved mock), whatever the server's games-desc order. */
const ORDER = ['deaths-le-4', 'first-dragon', 'off-role', 'blue-side', 'long-games', 'session-4-plus']
const order = (id: string) => {
  const i = ORDER.indexOf(id)
  return i < 0 ? ORDER.length + (id.startsWith('on-') ? 0 : 1) : i
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const pctOf = (r: Pick<LeverRow, 'wins' | 'games'>) => Math.round((r.wins / Math.max(1, r.games)) * 100)

/**
 * The lead takeaway in the duo partner's voice (PRODUCT.md: cheeky, never mocking) and the sub-line with the exact
 * stat and its sample size. Null without levers.
 */
export function leadLine(rows: LeverRow[], m: MatchSummary): { lead: string; sub: string } | null {
  if (rows.length === 0) return null
  const held = rows.filter((r) => r.held)
  const missed = rows.filter((r) => !r.held)
  const n = rows.length
  const worst = [...missed].sort((a, b) => pctOf(a) - pctOf(b))[0]
  if (m.result === 'WIN') {
    const [a, b] = held
    if (a && b && held.length >= 3)
      return {
        lead: `${cap(a.phrase)} and ${b.phrase}: that’s your winning script.`,
        sub: `You win ${pctOf(a)}% of games where you ${a.clause} (${a.games} games).`,
      }
    return {
      lead: `Off-script and still a win: only ${held.length} of your ${n} levers went your way.`,
      sub: worst
        ? `Games where you ${worst.clause} usually go ${pctOf(worst)}% your way (${worst.games} games). Not this one.`
        : `Your levers cover ${rows[0]?.games ?? 0} games.`,
    }
  }
  const hook = m.kills >= 10 ? `${m.kills} kills` : m.deaths <= 4 ? `${word(m.deaths)} deaths` : `A ${kdaOf(m)} KDA`
  if (held.length <= 2 && worst)
    return {
      lead: `${hook} and still a loss: ${[...missed]
        .sort((x, y) => leadOrder(x.id) - leadOrder(y.id))
        .slice(0, 3)
        .map((r) => r.phrase)
        .join(', ')}.`,
      sub: `${held.length === 1 ? `${held[0]?.subject} the one lever you held.` : held.length ? `You held ${held.length} of ${n} levers.` : 'None of your levers held this time.'} ${worst.label} you win ${pctOf(worst)}% (${worst.games} games).`,
    }
  return {
    lead: `${held.length} of ${n} levers held and it still slipped. Some games just go like that.`,
    sub: worst
      ? `The one that got away: ${worst.label.toLowerCase()}, where you win ${pctOf(worst)}% (${worst.games} games).`
      : `You held all ${n} of your levers. That one’s on the game, not you.`,
  }
}
// A loss lead names what you chose before what the game did (mock copy): role, side, then objectives.
const LEAD_ORDER = ['off-role', 'blue-side', 'first-dragon', 'deaths-le-4', 'long-games', 'session-4-plus']
const leadOrder = (id: string) => (LEAD_ORDER.indexOf(id) + LEAD_ORDER.length + 1) % (LEAD_ORDER.length + 1)
const kdaOf = (m: MatchSummary) => ((m.kills + m.assists) / Math.max(1, m.deaths)).toFixed(1)

// ─── Players met before ───

export type MetRow = { player: MatchParticipant; encounter: Encounter; teammate: boolean; text: string }

/** Players from this game you'd met in 2+ stored games (this one included), teammates first. */
export function metBefore(profile: Profile, detail: MatchDetail): MetRow[] {
  const me = detail.participants.find((p) => p.isPlayer)
  const key = (g: string, t: string) => `${g}#${t}`.toLowerCase()
  const byId = new Map(profile.encounters.players.map((e) => [key(e.riotId.gameName, e.riotId.tagLine), e]))
  return detail.participants
    .filter((p) => !p.isPlayer)
    .flatMap((p) => {
      const e = byId.get(key(p.gameName, p.tagLine))
      if (!e || e.games < 2) return []
      const teammate = p.team === me?.team
      const r = teammate ? e.with : e.against
      const n = teammate ? e.withGames : e.againstGames
      return [
        {
          player: p,
          encounter: e,
          teammate,
          text: `${teammate ? 'With' : 'Against'} ${r.wins}W ${r.losses}L · ${n} ${n === 1 ? 'game' : 'games'}`,
        },
      ]
    })
    .sort((a, b) => Number(b.teammate) - Number(a.teammate) || b.encounter.games - a.encounter.games)
}
