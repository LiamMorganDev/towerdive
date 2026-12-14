import type { MatchSummary, Queue } from '@towerdive/shared'
import { expect, test } from 'vitest'
import { dayOfWeek, timeOfDay } from './time-of-day.ts'

const m = (hour: number, result: MatchSummary['result'], queue: Queue = 'RANKED_SOLO') =>
  ({ playedAt: `2026-12-09T${String(hour).padStart(2, '0')}:00:00.000Z`, result, queue }) as MatchSummary
const utcHour = (iso: string) => new Date(iso).getUTCHours()

test('buckets SR games into 6-hour blocks, skips remakes, non-SR modes and empty blocks', () => {
  const out = timeOfDay(
    [
      m(0, 'WIN'),
      m(5, 'LOSS'),
      m(6, 'WIN'),
      m(23, 'WIN'),
      m(18, 'LOSS'),
      m(13, 'REMAKE'),
      m(14, 'WIN', 'ARAM'),
      m(15, 'LOSS', 'URF'),
    ],
    utcHour,
  )
  expect(out.map(({ id, games, wins }) => ({ id, games, wins }))).toEqual([
    { id: 'night', games: 2, wins: 1 },
    { id: 'morning', games: 1, wins: 1 },
    { id: 'evening', games: 2, wins: 1 },
  ])
})

test('dayOfWeek buckets Mon–Sun, keeps empty days, skips remakes and non-SR', () => {
  const on = (iso: string, result: MatchSummary['result'], queue: Queue = 'RANKED_SOLO') =>
    ({ playedAt: iso, result, queue }) as MatchSummary
  const utcDay = (iso: string) => new Date(iso).getUTCDay()
  // 2026-12-07 is Mon, 2026-12-09 is Wed, 2026-12-13 is Sun
  const out = dayOfWeek(
    [
      on('2026-12-07T12:00:00.000Z', 'WIN'),
      on('2026-12-07T14:00:00.000Z', 'LOSS'),
      on('2026-12-09T18:00:00.000Z', 'WIN'),
      on('2026-12-09T19:00:00.000Z', 'REMAKE'),
      on('2026-12-13T20:00:00.000Z', 'WIN', 'ARAM'),
    ],
    utcDay,
  )
  expect(out).toHaveLength(7)
  expect(out[0]).toEqual({ id: 'mon', label: 'Mon', games: 2, wins: 1 })
  expect(out[2]).toEqual({ id: 'wed', label: 'Wed', games: 1, wins: 1 })
  expect(out[6]).toEqual({ id: 'sun', label: 'Sun', games: 0, wins: 0 })
})
