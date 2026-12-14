import { isSummonersRiftQueue, type MatchSummary } from '@towerdive/shared'

export type TimeBucket = { id: string; label: string; hours: string; games: number; wins: number }

const BUCKETS = [
  { id: 'night', label: 'Night', hours: '0–6' },
  { id: 'morning', label: 'Morning', hours: '6–12' },
  { id: 'afternoon', label: 'Afternoon', hours: '12–18' },
  { id: 'evening', label: 'Evening', hours: '18–24' },
]

/**
 * Win rate by the start hour of each Summoner's Rift game in the viewer's local time, in 6-hour blocks. Remakes and
 * non-SR modes don't count; empty blocks are dropped. `hourOf` defaults to the browser's local hour.
 */
export function timeOfDay(matches: MatchSummary[], hourOf = (iso: string) => new Date(iso).getHours()): TimeBucket[] {
  const played = matches.filter((m) => m.result !== 'REMAKE' && isSummonersRiftQueue(m.queue))
  return BUCKETS.map((b, i) => {
    const inBlock = played.filter((m) => Math.floor(hourOf(m.playedAt) / 6) === i)
    return { ...b, games: inBlock.length, wins: inBlock.filter((m) => m.result === 'WIN').length }
  }).filter((b) => b.games > 0)
}

export type DayBucket = { id: string; label: string; games: number; wins: number }

const DAYS = [
  { id: 'mon', label: 'Mon', dow: 1 },
  { id: 'tue', label: 'Tue', dow: 2 },
  { id: 'wed', label: 'Wed', dow: 3 },
  { id: 'thu', label: 'Thu', dow: 4 },
  { id: 'fri', label: 'Fri', dow: 5 },
  { id: 'sat', label: 'Sat', dow: 6 },
  { id: 'sun', label: 'Sun', dow: 0 },
] as const

/**
 * Games and wins by local day of week (Mon–Sun) across Summoner's Rift matches. Keeps all 7 days so the chart axis
 * stays aligned even when a day has 0 games.
 */
export function dayOfWeek(matches: MatchSummary[], dayOf = (iso: string) => new Date(iso).getDay()): DayBucket[] {
  const played = matches.filter((m) => m.result !== 'REMAKE' && isSummonersRiftQueue(m.queue))
  return DAYS.map((d) => {
    const inDay = played.filter((m) => dayOf(m.playedAt) === d.dow)
    return { id: d.id, label: d.label, games: inDay.length, wins: inDay.filter((m) => m.result === 'WIN').length }
  })
}
