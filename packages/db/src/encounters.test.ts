import { encountersSchema } from '@towerdive/shared'
import { expect, test } from 'vitest'
import { type EncounterRow, encounters } from './encounters.ts'

const ME = 'me'
let n = 0
/** One meeting with `who` in a fresh game: side w = same team as the owner, a = enemy team. */
function meet(
  who: { puuid: string | null; name: string; tag?: string },
  side: 'w' | 'a',
  result: 'W' | 'L' | 'R',
  opts: { at?: string; champ?: string; matchId?: string; icon?: number } = {},
): EncounterRow {
  const matchId = opts.matchId ?? `M${n++}`
  const ownerTeam = 'BLUE' as const
  return {
    matchId,
    startedAt: new Date(opts.at ?? `2026-12-01T${String(n % 24).padStart(2, '0')}:00:00Z`),
    queue: 'RANKED_SOLO',
    remake: result === 'R',
    ownerTeam,
    ownerWin: result === 'W',
    p: {
      puuid: who.puuid,
      gameName: who.name,
      tagLine: who.tag ?? 'EUW',
      profileIconId: opts.icon ?? null,
      championId: opts.champ ?? 'Ahri',
      championName: opts.champ ?? 'Ahri',
      team: side === 'w' ? 'BLUE' : 'RED',
    },
  }
}

test('players need 2+ games; one-off meetings are left out', () => {
  const e = encounters(ME, [
    meet({ puuid: 'a', name: 'A' }, 'w', 'W'),
    meet({ puuid: 'b', name: 'B' }, 'w', 'W'),
    meet({ puuid: 'b', name: 'B' }, 'a', 'L'),
  ])
  expect(e.players.map((p) => p.riotId.gameName)).toEqual(['B'])
  expect(e.total).toBe(1)
  expect(e.games).toBe(3)
  expect(() => encountersSchema.parse(e)).not.toThrow()
})

test('records are from the owner perspective; remakes count as games but not W–L', () => {
  const b = { puuid: 'b', name: 'B' }
  const e = encounters(ME, [
    meet(b, 'w', 'W'),
    meet(b, 'w', 'L'),
    meet(b, 'w', 'R'),
    meet(b, 'a', 'W'),
    meet(b, 'a', 'W'),
    meet(b, 'a', 'L'),
  ])
  const [p] = e.players
  expect(p).toMatchObject({
    games: 6,
    withGames: 3,
    againstGames: 3,
    remakes: 1,
    with: { wins: 1, losses: 1 },
    against: { wins: 2, losses: 1 },
  })
})

test('null-puuid rows merge into the puuid player by name; display name from the newest row', () => {
  const e = encounters(ME, [
    meet({ puuid: 'k', name: 'Kael', tag: 'EUW' }, 'w', 'W', { at: '2026-12-01T10:00:00Z' }),
    meet({ puuid: null, name: 'kael', tag: 'euw' }, 'w', 'W', { at: '2026-12-02T10:00:00Z' }),
    meet({ puuid: null, name: 'Solo', tag: 'EUW' }, 'a', 'L'),
    meet({ puuid: null, name: 'SOLO', tag: 'euw' }, 'a', 'L'),
  ])
  expect(e.players).toHaveLength(2)
  const kael = e.players.find((p) => p.puuid === 'k')
  expect(kael?.games).toBe(2)
  expect(kael?.riotId).toEqual({ gameName: 'kael', tagLine: 'euw' })
  expect(kael?.lastSeen).toBe('2026-12-02T10:00:00.000Z')
  expect(e.players.find((p) => p.puuid === null)?.games).toBe(2)
})

test('the owner is never listed', () => {
  const e = encounters(ME, [meet({ puuid: ME, name: 'Me' }, 'w', 'W'), meet({ puuid: ME, name: 'Me' }, 'w', 'W')])
  expect(e.players).toEqual([])
})

test('sorted by games desc then lastSeen desc; champions by games desc', () => {
  const x = { puuid: 'x', name: 'X' }
  const y = { puuid: 'y', name: 'Y' }
  const z = { puuid: 'z', name: 'Z' }
  const e = encounters(ME, [
    meet(x, 'w', 'W', { at: '2026-12-01T00:00:00Z' }),
    meet(x, 'w', 'W', { at: '2026-12-02T00:00:00Z' }),
    meet(y, 'w', 'W', { at: '2026-12-01T00:00:00Z' }),
    meet(y, 'w', 'W', { at: '2026-12-05T00:00:00Z' }),
    meet(z, 'a', 'W', { champ: 'Zed' }),
    meet(z, 'a', 'W', { champ: 'Yasuo' }),
    meet(z, 'a', 'W', { champ: 'Zed' }),
  ])
  expect(e.players.map((p) => p.puuid)).toEqual(['z', 'y', 'x'])
  expect(e.players[0]?.champions).toEqual([
    { championId: 'Zed', championName: 'Zed', games: 2 },
    { championId: 'Yasuo', championName: 'Yasuo', games: 1 },
  ])
})

test('each list caps at 50; players is the union, total is the uncapped All size', () => {
  const rows: EncounterRow[] = []
  // 60 teammates met 3 times, 10 opponents met twice: All top 50 are all teammates.
  for (let i = 0; i < 60; i++) for (let k = 0; k < 3; k++) rows.push(meet({ puuid: `w${i}`, name: `W${i}` }, 'w', 'W'))
  for (let i = 0; i < 10; i++) for (let k = 0; k < 2; k++) rows.push(meet({ puuid: `a${i}`, name: `A${i}` }, 'a', 'L'))
  const e = encounters(ME, rows)
  expect(e.total).toBe(70)
  expect(e.players.filter((p) => p.withGames >= 2)).toHaveLength(50)
  expect(e.players.filter((p) => p.againstGames >= 2)).toHaveLength(10)
  expect(e.players).toHaveLength(60)
})

test('profile icon comes from the newest row that has one', () => {
  const b = { puuid: 'b', name: 'B' }
  const e = encounters(ME, [
    meet(b, 'w', 'W', { at: '2026-12-01T00:00:00Z', icon: 7 }),
    meet(b, 'w', 'W', { at: '2026-12-03T00:00:00Z', icon: 29 }),
    meet(b, 'w', 'W', { at: '2026-12-05T00:00:00Z' }),
  ])
  expect(e.players[0]?.profileIconId).toBe(29)
  expect(encounters(ME, [meet(b, 'w', 'W'), meet(b, 'w', 'W')]).players[0]?.profileIconId).toBeNull()
})

test('rank comes from their stored profile, without the record', () => {
  const b = { puuid: 'b', name: 'B' }
  const rank = { queue: 'RANKED_SOLO_5x5', tier: 'GOLD', division: 'II', lp: 40, wins: 9, losses: 8 } as const
  const e = encounters(ME, [
    { ...meet(b, 'w', 'W'), rank },
    { ...meet(b, 'a', 'L'), rank },
  ])
  expect(e.players[0]?.rank).toEqual({ tier: 'GOLD', division: 'II', lp: 40 })
})
