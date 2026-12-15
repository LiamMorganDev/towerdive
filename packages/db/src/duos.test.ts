import { duoPartnerSchema, type Queue } from '@towerdive/shared'
import { expect, test } from 'vitest'
import { duoPartners } from './duos.ts'
import type { EncounterRow } from './encounters.ts'

const ME = 'me'
let n = 0
type Who = { puuid: string | null; name: string }
/** Enemy filler, so a game with no mates still has rows. */
const Z = { puuid: 'z', name: 'Z' }
/** One owner game at `hour`: `mates` on the owner's team, `foes` (default Z) on the enemy team. */
function game(
  hour: number,
  mates: (Who & { champ?: string })[],
  opts: { result?: 'W' | 'L' | 'R'; queue?: Queue; foes?: Who[] } = {},
): EncounterRow[] {
  const matchId = `M${n++}`
  const result = opts.result ?? 'W'
  const base = {
    matchId,
    startedAt: new Date(Date.UTC(2026, 11, 1, hour)),
    queue: opts.queue ?? 'RANKED_SOLO',
    remake: result === 'R',
    ownerTeam: 'BLUE' as const,
    ownerWin: result === 'W',
  }
  const p = (w: Who & { champ?: string }, team: 'BLUE' | 'RED') => ({
    ...base,
    p: {
      puuid: w.puuid,
      gameName: w.name,
      tagLine: 'EUW',
      profileIconId: null,
      championId: w.champ ?? 'Thresh',
      championName: w.champ ?? 'Thresh',
      team,
    },
  })
  return [...mates.map((w) => p(w, 'BLUE')), ...(opts.foes ?? [Z]).map((w) => p(w, 'RED'))]
}
const A = { puuid: 'a', name: 'A' }
const B = { puuid: 'b', name: 'B' }
/** `count` ranked games with `who`, at hours start, start-1, … */
const times = (count: number, start: number, mates: Who[], opts: Parameters<typeof game>[2] = {}) =>
  Array.from({ length: count }, (_, i) => game(start - i, mates, opts)).flat()

test('5 games together in the newest 20 ranked qualifies; 4 does not', () => {
  const rows = [...times(5, 100, [A]), ...times(4, 90, [B]), ...times(11, 80, [])]
  const d = duoPartners(ME, rows)
  expect(d.map((x) => x.riotId.gameName)).toEqual(['A'])
  expect(() => duoPartnerSchema.array().parse(d)).not.toThrow()
})

test('only the newest 20 ranked non-remake games count for qualifying', () => {
  const rows = [
    ...times(20, 100, []), // newest 20 ranked, without A
    ...times(6, 50, [A]), // older ranked games with A: outside the window
    ...times(6, 120, [B], { queue: 'ARAM' }), // newer but unranked
    ...times(6, 130, [B], { result: 'R' }), // newer ranked remakes
  ]
  expect(duoPartners(ME, rows)).toEqual([])
})

test('stats cover every stored game together; remakes count as games, not W–L', () => {
  const rows = [
    ...times(5, 100, [A], { result: 'W' }),
    ...times(2, 50, [A], { result: 'L', queue: 'ARAM' }),
    ...times(1, 40, [A], { result: 'R' }),
    ...game(30, [], { foes: [A], result: 'L' }), // enemy-team game: not "together"
  ]
  const [a] = duoPartners(ME, rows)
  expect(a).toMatchObject({ games: 8, remakes: 1, wins: 5, losses: 2 })
})

test('a null-puuid row joins the puuid player with the same name', () => {
  const rows = [...times(3, 100, [A]), ...times(2, 90, [{ puuid: null, name: 'a' }])]
  const d = duoPartners(ME, rows)
  expect(d).toHaveLength(1)
  expect(d[0]).toMatchObject({ puuid: 'a', games: 5 })
})

test('champions sorted by games together', () => {
  const rows = [
    ...game(100, [{ ...A, champ: 'Lulu' }]),
    ...game(99, [{ ...A, champ: 'Nami' }]),
    ...game(98, [{ ...A, champ: 'Nami' }]),
    ...game(97, [{ ...A, champ: 'Nami' }]),
    ...game(96, [{ ...A, champ: 'Lulu' }]),
    ...game(95, [{ ...A, champ: 'Janna' }]),
  ]
  const [a] = duoPartners(ME, rows)
  expect(a?.champions.map((c) => [c.championId, c.games])).toEqual([
    ['Nami', 3],
    ['Lulu', 2],
    ['Janna', 1],
  ])
})

test('sorted by games together, then win rate', () => {
  const C = { puuid: 'c', name: 'C' }
  const rows = [
    ...times(5, 100, [A, B], { result: 'L' }),
    ...times(5, 90, [C], { result: 'W' }),
    ...times(1, 80, [B], { result: 'W' }),
    ...times(1, 70, [C], { result: 'L' }),
  ]
  // B 6 games (1W), C 6 games (5W), A 5 games.
  expect(duoPartners(ME, rows).map((x) => x.riotId.gameName)).toEqual(['C', 'B', 'A'])
})

test('the owner never partners with themselves', () => {
  expect(duoPartners(ME, times(6, 100, [{ puuid: ME, name: 'Me' }]))).toEqual([])
})
