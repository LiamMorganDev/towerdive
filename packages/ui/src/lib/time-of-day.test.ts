import type { MatchSummary, Queue } from '@towerdive/shared'
import { expect, test } from 'vitest'
import { timeOfDay } from './time-of-day.ts'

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
