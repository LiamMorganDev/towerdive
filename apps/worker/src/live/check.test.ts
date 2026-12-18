import type { RiotClient, RiotLiveGame } from '@towerdive/riot'
import type { Role } from '@towerdive/shared'
import { expect, test } from 'vitest'
import { PlayerNotFound } from '../profiles/refresh.ts'
import { checkLive, type LiveDeps } from './check.ts'
import game from './fixtures/active-game.json' with { type: 'json' }
import { guessRoles } from './roles.ts'

const NAMES: Record<number, string> = {
  516: 'Ornn',
  234: 'Viego',
  103: 'Ahri',
  222: 'Jinx',
  201: 'Braum',
  122: 'Darius',
  64: 'LeeSin',
  134: 'Syndra',
  145: 'Kaisa',
  412: 'Thresh',
}
const ROLE_GAMES: Record<number, Role> = {
  516: 'TOP',
  234: 'JUNGLE',
  103: 'MIDDLE',
  222: 'BOTTOM',
  201: 'UTILITY',
  122: 'TOP',
  64: 'JUNGLE',
  134: 'MIDDLE',
  145: 'BOTTOM',
  412: 'UTILITY',
}
const riotId = { gameName: 'Player Me', tagLine: 'ANON' }
const job = { platform: 'EUW1' as const, riotId, full: true }

function deps(over: Partial<RiotClient> = {}, calls: string[] = []): LiveDeps {
  const riot = {
    accountByRiotId: async () => ({ puuid: 'puuid-me', gameName: 'Player Me', tagLine: 'ANON' }),
    activeGame: async () => game as RiotLiveGame,
    leagueEntriesByPuuid: async (_p: string, puuid: string) => {
      calls.push(`rank ${puuid}`)
      return puuid === 'puuid-5'
        ? []
        : [{ queueType: 'RANKED_SOLO_5x5', tier: 'EMERALD', rank: 'II', leaguePoints: 45, wins: 60, losses: 56 }]
    },
    mastery: async (_p: string, puuid: string) => {
      calls.push(`mastery ${puuid}`)
      return { championLevel: 5, championPoints: 41_000 }
    },
    ...over,
  } as unknown as RiotClient
  return {
    riot,
    champions: async () => (key) => ({ id: NAMES[key] ?? String(key), name: NAMES[key] ?? 'Unknown champion' }),
    findPuuid: async () => null,
    // puuid-4 has no towerdive profile; puuid-6 has one but no games on Darius.
    records: async (ps) =>
      new Map(
        ps.map((p) => [
          p.puuid,
          p.puuid === 'puuid-4' ? null : { games: p.puuid === 'puuid-6' ? 0 : 20, wins: 12, roles: {} },
        ]),
      ),
    roleGames: async (keys) => new Map(keys.map((k) => [k, { [ROLE_GAMES[k] ?? 'TOP']: 100 }])),
    now: () => new Date('2026-12-11T20:00:00Z'),
  }
}

test('not in a game', async () => {
  const s = await checkLive(job, deps({ activeGame: async () => null }))
  expect(s).toEqual({ inGame: false, checkedAt: '2026-12-11T20:00:00.000Z' })
})

test('unknown Riot ID throws PlayerNotFound', async () => {
  await expect(checkLive(job, deps({ accountByRiotId: async () => null }))).rejects.toBeInstanceOf(PlayerNotFound)
})

test('status check: one spectator call, no game details', async () => {
  const calls: string[] = []
  const s = await checkLive({ ...job, full: false }, deps({}, calls))
  expect(s).toMatchObject({ inGame: true, championKey: 103, championName: 'Ahri', queueId: 420, game: null })
  expect(calls).toEqual([])
})

/** In-memory stand-in for the Redis puuid cache; counts account-v1 and spectator calls. */
function cached(over: Partial<RiotClient> = {}) {
  const store = new Map<string, string>()
  const calls: string[] = []
  const d = deps({
    accountByRiotId: async () => {
      calls.push('account')
      return { puuid: 'puuid-me', gameName: 'Player Me', tagLine: 'ANON' }
    },
    ...over,
  })
  d.puuids = {
    get: async (pl, id) => store.get(`${pl} ${id.gameName}#${id.tagLine}`) ?? null,
    set: async (pl, id, puuid) => store.set(`${pl} ${id.gameName}#${id.tagLine}`, puuid),
  }
  return { d, store, calls }
}

test('puuid cache: a second check for the same Riot ID makes no account-v1 call', async () => {
  const { d, calls } = cached()
  await checkLive({ ...job, full: false }, d)
  const s = await checkLive({ ...job, full: false }, d)
  expect(s).toMatchObject({ inGame: true, championKey: 103 })
  expect(calls).toEqual(['account'])
})

test('puuid cache: a cached puuid spectator rejects falls back to a fresh lookup and re-caches it', async () => {
  const { d, store, calls } = cached({
    activeGame: async (_p: string, puuid: string) => {
      if (puuid !== 'puuid-me') throw new Error('Riot 400: Exception decrypting')
      return game as RiotLiveGame
    },
  })
  store.set('EUW1 Player Me#ANON', 'other-key-puuid')
  const s = await checkLive({ ...job, full: false }, d)
  expect(s).toMatchObject({ inGame: true, championKey: 103 })
  expect(calls).toEqual(['account'])
  expect(store.get('EUW1 Player Me#ANON')).toBe('puuid-me')
})

test('full check: roles, ranks, records, mastery only where no record, hidden player, bans', async () => {
  const calls: string[] = []
  const s = await checkLive(job, deps({}, calls))
  if (!s.inGame || !s.game) throw new Error('expected a game')
  const g = s.game
  expect(g.bans.map((b) => b.championKey)).toEqual([238, 157, 233, 901])
  expect(g.startedAt).toBe('2026-12-11T17:26:40.000Z')
  expect(g.participants.map((p) => `${p.team} ${p.role} ${p.championId}`)).toEqual([
    'BLUE TOP Ornn',
    'BLUE JUNGLE Viego',
    'BLUE MIDDLE Ahri',
    'BLUE BOTTOM Jinx',
    'BLUE UTILITY Braum',
    'RED TOP Darius',
    'RED JUNGLE LeeSin',
    'RED MIDDLE Syndra',
    'RED BOTTOM Kaisa',
    'RED UTILITY Thresh',
  ])
  const by = (c: string) => g.participants.find((p) => p.championId === c)
  expect(by('Ahri')).toMatchObject({ subject: true, riotId, keystone: 8112, subStyle: 8200 })
  expect(by('Braum')?.rank).toBeNull()
  expect(by('Ornn')?.rank).toMatchObject({ tier: 'EMERALD', division: 'II', lp: 45 })
  expect(by('Thresh')).toMatchObject({ hidden: true, riotId: null, rank: null, record: null, mastery: null })
  expect(by('Jinx')).toMatchObject({ record: null, mastery: { level: 5, points: 41_000 } })
  expect(by('Darius')).toMatchObject({ record: { games: 0, wins: 12 }, mastery: { level: 5 } })
  expect(by('Ornn')?.mastery).toBeNull()
  expect(calls.filter((c) => c.startsWith('mastery')).sort()).toEqual(['mastery puuid-4', 'mastery puuid-6'])
  expect(calls.filter((c) => c.startsWith('rank'))).toHaveLength(9)
})

test('guessRoles: Smite is jungle, the rest by role share', () => {
  const games = new Map<number, Partial<Record<Role, number>>>([
    [1, { MIDDLE: 80, TOP: 20 }],
    [2, { MIDDLE: 60, BOTTOM: 40 }],
    [3, { UTILITY: 100 }],
    [4, { TOP: 50, MIDDLE: 50 }],
  ])
  const t = [1, 2, 3, 4, 5].map((k) => ({ championKey: k, spells: [4, k === 5 ? 11 : 14] as [number, number] }))
  expect(guessRoles(t, games)).toEqual(['MIDDLE', 'BOTTOM', 'UTILITY', 'TOP', 'JUNGLE'])
  expect(guessRoles(t.slice(0, 4), games)).toEqual([null, null, null, null])
})

test("spectator uses our key's puuid; records are looked up by each player's stored (scraped) puuid", async () => {
  const seen: string[] = []
  const d = deps({
    activeGame: async (_p: string, puuid: string) => {
      seen.push(puuid)
      return game as RiotLiveGame
    },
  })
  d.findPuuid = async (_p, id) => (id.gameName === 'Player Me' ? 'puuid-opgg' : `opgg-${id.gameName}`)
  const asked: string[] = []
  const records = d.records
  d.records = async (ps) => {
    asked.push(...ps.map((p) => p.puuid))
    return records(ps)
  }
  const s = await checkLive(job, d)
  expect(seen).toEqual(['puuid-me'])
  expect(asked).toContain('puuid-opgg')
  expect(asked).not.toContain('puuid-me')
  expect(asked.filter((a) => a.startsWith('puuid-'))).toEqual(['puuid-opgg'])
  expect(s.inGame && s.game?.participants.find((p) => p.subject)?.record).toEqual({ games: 20, wins: 12 })
})

test('ranked history on the current champion resolves flex picks without exposing history', async () => {
  const d = deps()
  d.records = async () =>
    new Map([
      ['puuid-me', { games: 20, wins: 12, roles: { TOP: 20 } }],
      ['puuid-1', { games: 20, wins: 12, roles: { MIDDLE: 20 } }],
    ])
  const s = await checkLive(job, d)
  if (!s.inGame || !s.game) throw new Error('expected a game')
  const me = s.game.participants.find((p) => p.subject)
  expect(me?.role).toBe('TOP')
  expect(me?.record).toEqual({ games: 20, wins: 12 })
})

test('no role data leaves tied lanes unknown while keeping a unique Smite', () => {
  const team = [1, 2, 3, 4, 5].map((championKey) => ({
    championKey,
    spells: [4, championKey === 5 ? 11 : 14] as [number, number],
  }))
  expect(guessRoles(team, new Map())).toEqual([null, null, null, null, 'JUNGLE'])
})

test('missing lane data keeps both junglers in the same row', async () => {
  const d = deps()
  d.roleGames = async () => new Map()
  const s = await checkLive(job, d)
  if (!s.inGame || !s.game) throw new Error('expected a game')
  expect(s.game.participants.map((p) => p.role)).toEqual([
    null,
    'JUNGLE',
    null,
    null,
    null,
    null,
    'JUNGLE',
    null,
    null,
    null,
  ])
})
