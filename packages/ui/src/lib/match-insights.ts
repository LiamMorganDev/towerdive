import type { MatchSummary } from '@towerdive/shared'
import { pct, record } from './format.ts'

export type MatchInsight = { tone: 'up' | 'down' | 'flat'; text: string }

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

/**
 * This game measured against the player's own recent games.
 * shortcut: computed client-side from the loaded window; move server-side with the rest of Insights (SPEC §3.1).
 */
export function matchInsights(m: MatchSummary, window: MatchSummary[]): MatchInsight[] {
  const others = window.filter((x) => x.id !== m.id)
  if (others.length < 5) return []
  const out: MatchInsight[] = []
  const dCs = csm(m) - avg(others, csm)
  out.push({
    tone: Math.abs(dCs) < 0.3 ? 'flat' : dCs > 0 ? 'up' : 'down',
    text: `${csm(m).toFixed(1)} CS/min, ${Math.abs(dCs).toFixed(1)} ${dCs >= 0 ? 'above' : 'below'} your average`,
  })
  const dDeaths = m.deaths - avg(others, (x) => x.deaths)
  out.push({
    tone: Math.abs(dDeaths) < 0.75 ? 'flat' : dDeaths < 0 ? 'up' : 'down',
    text: `${m.deaths} deaths vs your usual ${avg(others, (x) => x.deaths).toFixed(1)}`,
  })
  const usual = kdaOf(others)
  const dKda = kda(m) - usual
  out.push({
    tone: Math.abs(dKda) < 0.5 ? 'flat' : dKda > 0 ? 'up' : 'down',
    text: `${kda(m).toFixed(1)} KDA vs your usual ${usual.toFixed(1)}`,
  })
  const vs = others.filter((x) => x.laneOpponentId === m.laneOpponentId)
  if (vs.length >= 2) {
    const w = vs.filter((x) => x.result === 'WIN').length
    out.push({
      tone: w / vs.length >= 0.5 ? 'up' : 'down',
      text: `You're ${record(w, vs.length - w)} in your other games vs ${m.laneOpponentName}`,
    })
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
