import { isSummonersRiftQueue, type MatchSummary, type Role } from '@towerdive/shared'
import { pct, record, roleLabel } from './format.ts'
import { LOW_SAMPLE } from './sample.ts'

export type Tone = 'up' | 'down' | 'flat'
export type MatchInsight = { tone: Tone; text: string }

/**
 * What "your usual" means for one game: your other SR games in the same role, or every other SR game when that role
 * has under LOW_SAMPLE (fallback, and the label says so). Null for non-SR / role-less games or under 5 other SR games.
 */
export type Baseline = { games: MatchSummary[]; role: Role; fallback: boolean; roleGames: number }

export function baseline(m: MatchSummary, window: MatchSummary[]): Baseline | null {
  if (!isSummonersRiftQueue(m.queue) || m.role === null) return null
  const others = window.filter((x) => x.id !== m.id && x.result !== 'REMAKE' && isSummonersRiftQueue(x.queue))
  const same = others.filter((x) => x.role === m.role)
  if (same.length >= LOW_SAMPLE) return { games: same, role: m.role, fallback: false, roleGames: same.length }
  if (others.length < 5) return null
  return { games: others, role: m.role, fallback: true, roleGames: same.length }
}

/** "vs your 22 Jungle games" / "vs all your 45 games (only 3 Top)". */
export function baselineLabel(b: Baseline | null): string {
  if (!b) return ''
  const role = roleLabel[b.role]
  return b.fallback
    ? `vs all your ${b.games.length} games (only ${b.roleGames} ${role})`
    : `vs your ${b.games.length} ${role} games`
}

const kda = (m: MatchSummary) => (m.kills + m.assists) / Math.max(1, m.deaths)
const csm = (m: MatchSummary) => m.cs / (m.durationSec / 60)
const avg = (ms: MatchSummary[], f: (m: MatchSummary) => number) => ms.reduce((s, m) => s + f(m), 0) / ms.length
const sum = (ms: MatchSummary[], f: (m: MatchSummary) => number) => ms.reduce((s, m) => s + f(m), 0)
/** Aggregate KDA, (ΣK + ΣA) / ΣD, so one deathless game can't inflate "usual". */
const kdaOf = (ms: MatchSummary[]) =>
  (sum(ms, (m) => m.kills) + sum(ms, (m) => m.assists)) /
  Math.max(
    1,
    sum(ms, (m) => m.deaths),
  )

const csTone = (d: number): Tone => (Math.abs(d) < 0.3 ? 'flat' : d > 0 ? 'up' : 'down')
const deathTone = (d: number): Tone => (Math.abs(d) < 0.5 ? 'flat' : d < 0 ? 'up' : 'down')
const kdaTone = (d: number): Tone => (Math.abs(d) < 0.5 ? 'flat' : d > 0 ? 'up' : 'down')
/** Damage and vision: within 10% of usual is "about usual". */
const relTone = (v: number, usual: number): Tone =>
  usual <= 0 || Math.abs(v - usual) / usual < 0.1 ? 'flat' : v > usual ? 'up' : 'down'
const k = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(Math.round(n)))

export type VsFigure = { label: string; value: string; usual: string; tone: Tone }

/** The end-game "vs your games" strip: this game's figure, your usual one, and better / worse / about usual. */
export function vsFigures(m: MatchSummary, b: Baseline): VsFigure[] {
  const g = b.games
  const usualDeaths = avg(g, (x) => x.deaths)
  const dmg = avg(g, (x) => x.damage)
  const vis = avg(g, (x) => x.visionScore)
  return [
    { label: 'CS/min', value: csm(m).toFixed(1), usual: avg(g, csm).toFixed(1), tone: csTone(csm(m) - avg(g, csm)) },
    {
      label: 'Deaths',
      value: String(m.deaths),
      usual: usualDeaths.toFixed(1),
      tone: deathTone(m.deaths - usualDeaths),
    },
    { label: 'KDA', value: kda(m).toFixed(1), usual: kdaOf(g).toFixed(1), tone: kdaTone(kda(m) - kdaOf(g)) },
    { label: 'Damage', value: k(m.damage), usual: k(dmg), tone: relTone(m.damage, dmg) },
    {
      label: 'Vision',
      value: String(m.visionScore),
      usual: String(Math.round(vis)),
      tone: relTone(m.visionScore, vis),
    },
  ]
}

/**
 * This game measured against the player's own recent games.
 * shortcut: computed client-side from the loaded window; move server-side with the rest of Insights (SPEC §3.1).
 */
export function matchInsights(m: MatchSummary, window: MatchSummary[]): MatchInsight[] {
  if (!isSummonersRiftQueue(m.queue) || m.role === null) return []
  const others = window.filter((x) => x.id !== m.id && isSummonersRiftQueue(x.queue))
  const b = baseline(m, window)
  if (!b) return []
  const out: MatchInsight[] = []
  const dCs = csm(m) - avg(b.games, csm)
  out.push({
    tone: csTone(dCs),
    text: `${csm(m).toFixed(1)} CS/min, ${Math.abs(dCs).toFixed(1)} ${dCs >= 0 ? 'above' : 'below'} your usual`,
  })
  const dDeaths = m.deaths - avg(b.games, (x) => x.deaths)
  out.push({
    tone: deathTone(dDeaths),
    text: `${m.deaths} deaths vs your usual ${avg(b.games, (x) => x.deaths).toFixed(1)}`,
  })
  const usual = kdaOf(b.games)
  const dKda = kda(m) - usual
  out.push({
    tone: kdaTone(dKda),
    text: `${kda(m).toFixed(1)} KDA vs your usual ${usual.toFixed(1)}`,
  })
  if (m.laneOpponentId !== null) {
    const vs = others.filter((x) => x.laneOpponentId === m.laneOpponentId)
    if (vs.length >= 2) {
      const w = vs.filter((x) => x.result === 'WIN').length
      out.push({
        tone: w / vs.length >= 0.5 ? 'up' : 'down',
        text: `You're ${record(w, vs.length - w)} in your other games vs ${m.laneOpponentName}`,
      })
    }
  }
  // Only when this player's own late-session games actually win less, and toned by this game's result.
  const decided = others.filter((x) => x.result !== 'REMAKE')
  const late = decided.filter((x) => x.sessionGame >= 4)
  const early = decided.filter((x) => x.sessionGame < 4)
  const wins = (ms: MatchSummary[]) => ms.filter((x) => x.result === 'WIN').length
  if (
    m.sessionGame >= 4 &&
    m.result !== 'REMAKE' &&
    late.length >= 3 &&
    early.length >= 3 &&
    wins(late) / late.length < wins(early) / early.length
  )
    out.push(
      m.result === 'WIN'
        ? {
            tone: 'up',
            text: `Won game ${m.sessionGame} of a session, where you usually win ${pct(wins(late), late.length)}`,
          }
        : {
            tone: 'down',
            text: `Game ${m.sessionGame} of that session; you win ${pct(wins(late), late.length)} that deep vs ${pct(wins(early), early.length)} earlier`,
          },
    )
  return out
}
