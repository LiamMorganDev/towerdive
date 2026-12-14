import { type Queue, type Role, type SquadFilters, type SquadMember, squadMemberSlug } from '@towerdive/shared'
import { describe, expect, test } from 'vitest'
import { type SquadMatchRow, squadStats } from './squad-stats.ts'

const mkMember = (
  gameName: string,
  tagLine = 'EUW',
  opts: { puuid?: string | null; role?: Role | null; icon?: number | null } = {},
): SquadMember => ({
  riotIdKey: `${gameName}#${tagLine}`.toLowerCase(),
  slug: squadMemberSlug(gameName, tagLine),
  gameName,
  tagLine,
  puuid: opts.puuid === undefined ? `puuid-${gameName.toLowerCase()}` : opts.puuid,
  role: opts.role ?? null,
  profileIconId: opts.icon ?? 100,
  addedAt: '2026-12-01T00:00:00.000Z',
})

const defaultFilters: SquadFilters = { with: [], exact: false, q: 'ALL', season: 'all' }

let seq = 0
function mkMatch(opts: {
  id?: string
  queue?: Queue
  season?: number
  at?: string
  durationSec?: number
  remake?: boolean
  blueWin?: boolean
  blue: {
    puuid: string | null
    name: string
    tag?: string
    champ?: string
    role?: Role | null
    k?: number
    d?: number
    a?: number
    dmg?: number
  }[]
  red?: {
    puuid: string | null
    name: string
    tag?: string
    champ?: string
    role?: Role | null
    k?: number
    d?: number
    a?: number
    dmg?: number
  }[]
}): SquadMatchRow {
  const id = opts.id ?? `EUW1_${++seq}`
  const blueWin = opts.blueWin ?? true
  const toP = (list: typeof opts.blue, team: 'BLUE' | 'RED', win: boolean): SquadMatchRow['participants'] =>
    list.map((x) => ({
      puuid: x.puuid,
      gameName: x.name,
      tagLine: x.tag ?? 'EUW',
      profileIconId: 100,
      championId: x.champ ?? 'Ahri',
      championName: x.champ ?? 'Ahri',
      team,
      role: x.role === undefined ? 'MIDDLE' : x.role,
      win,
      kills: x.k ?? 5,
      deaths: x.d ?? 2,
      assists: x.a ?? 5,
      damage: x.dmg ?? 10000,
    }))
  const red = opts.red ?? [
    { puuid: 'e1', name: 'Enemy1', champ: 'Zed', role: 'MIDDLE' },
    { puuid: 'e2', name: 'Enemy2', champ: 'LeeSin', role: 'JUNGLE' },
  ]
  return {
    matchId: id,
    queue: opts.queue ?? 'RANKED_FLEX',
    season: opts.season ?? 16,
    startedAt: new Date(opts.at ?? `2026-12-${String(10 + (seq % 15)).padStart(2, '0')}T12:00:00Z`),
    durationSec: opts.durationSec ?? 1800,
    remake: opts.remake ?? false,
    participants: [...toP(opts.blue, 'BLUE', blueWin), ...toP(red, 'RED', !blueWin)],
  }
}

describe('squadStats', () => {
  const alice = mkMember('Alice', 'EUW', { role: 'TOP' })
  const bob = mkMember('Bob', 'EUW', { role: 'JUNGLE' })
  const cara = mkMember('Cara', 'EUW', { role: null })
  const squad = [alice, bob, cara]

  test('requires 2+ squad members on the same team; opposite-team meetings do not count', () => {
    const rows = [
      // Alice & Bob on BLUE → counts
      mkMatch({
        blue: [
          { puuid: alice.puuid, name: 'Alice', role: 'TOP', champ: 'Aatrox' },
          { puuid: bob.puuid, name: 'Bob', role: 'JUNGLE', champ: 'Vi' },
        ],
      }),
      // Alice on BLUE, Bob on RED → does NOT count
      mkMatch({
        blue: [{ puuid: alice.puuid, name: 'Alice', role: 'TOP' }],
        red: [{ puuid: bob.puuid, name: 'Bob', role: 'JUNGLE' }],
      }),
      // Only Alice on BLUE → does NOT count
      mkMatch({
        blue: [{ puuid: alice.puuid, name: 'Alice', role: 'TOP' }],
      }),
    ]
    const res = squadStats(squad, rows, defaultFilters)
    expect(res.totals).toEqual({ games: 1, wins: 1, losses: 0, remakes: 0, winRate: 100 })
    expect(res.recent).toHaveLength(1)
  })

  test('matches null-puuid u.gg rows by lowercased Riot ID fallback', () => {
    const unstored = mkMember('Dusk', 'EUW', { puuid: null })
    const rows = [
      mkMatch({
        blue: [
          { puuid: alice.puuid, name: 'Alice', role: 'TOP' },
          { puuid: null, name: 'dusk', tag: 'euw', role: 'BOTTOM' },
        ],
      }),
    ]
    const res = squadStats([alice, unstored], rows, defaultFilters)
    expect(res.totals.games).toBe(1)
    expect(res.members.find((m) => m.riotIdKey === 'dusk#euw')?.games).toBe(1)
  })

  test('excludes remakes from win rates and W/L, counts them in totals.remakes and keeps in recent', () => {
    const rows = [
      mkMatch({
        blueWin: true,
        blue: [
          { puuid: alice.puuid, name: 'Alice' },
          { puuid: bob.puuid, name: 'Bob' },
        ],
      }),
      mkMatch({
        blueWin: false,
        remake: true,
        blue: [
          { puuid: alice.puuid, name: 'Alice' },
          { puuid: bob.puuid, name: 'Bob' },
        ],
      }),
    ]
    const res = squadStats([alice, bob], rows, defaultFilters)
    expect(res.totals).toEqual({ games: 1, wins: 1, losses: 0, remakes: 1, winRate: 100 })
    expect(res.recent).toHaveLength(2)
  })

  test('lineup filter: Includes vs Exactly and minSize', () => {
    const rows = [
      // Alice + Bob (2)
      mkMatch({
        id: 'AB',
        blueWin: true,
        blue: [
          { puuid: alice.puuid, name: 'Alice' },
          { puuid: bob.puuid, name: 'Bob' },
        ],
      }),
      // Alice + Bob + Cara (3)
      mkMatch({
        id: 'ABC',
        blueWin: false,
        blue: [
          { puuid: alice.puuid, name: 'Alice' },
          { puuid: bob.puuid, name: 'Bob' },
          { puuid: cara.puuid, name: 'Cara' },
        ],
      }),
      // Bob + Cara (2)
      mkMatch({
        id: 'BC',
        blueWin: true,
        blue: [
          { puuid: bob.puuid, name: 'Bob' },
          { puuid: cara.puuid, name: 'Cara' },
        ],
      }),
    ]

    // Includes Alice + Bob → AB and ABC
    const inc = squadStats(squad, rows, { ...defaultFilters, with: [alice.slug, bob.slug], exact: false })
    expect(inc.recent.map((g) => g.matchId).sort()).toEqual(['AB', 'ABC'])

    // Exact Alice + Bob → AB only
    const ex = squadStats(squad, rows, { ...defaultFilters, with: [alice.slug, bob.slug], exact: true })
    expect(ex.recent.map((g) => g.matchId)).toEqual(['AB'])

    // min: 3 → ABC only
    const min3 = squadStats(squad, rows, { ...defaultFilters, min: 3 })
    expect(min3.recent.map((g) => g.matchId)).toEqual(['ABC'])
  })

  test('queue and season filters', () => {
    const rows = [
      mkMatch({
        id: 'S16_FLEX',
        season: 16,
        queue: 'RANKED_FLEX',
        blue: [
          { puuid: alice.puuid, name: 'Alice' },
          { puuid: bob.puuid, name: 'Bob' },
        ],
      }),
      mkMatch({
        id: 'S16_NORM',
        season: 16,
        queue: 'NORMAL_DRAFT',
        blue: [
          { puuid: alice.puuid, name: 'Alice' },
          { puuid: bob.puuid, name: 'Bob' },
        ],
      }),
      mkMatch({
        id: 'S15_ARAM',
        season: 15,
        queue: 'ARAM',
        blue: [
          { puuid: alice.puuid, name: 'Alice', role: null },
          { puuid: bob.puuid, name: 'Bob', role: null },
        ],
      }),
    ]

    const all = squadStats([alice, bob], rows, defaultFilters)
    expect(all.availableSeasons).toEqual([16, 15])
    expect(all.availableQueues).toEqual(['RANKED_FLEX', 'NORMAL', 'ARAM'])

    const thisSeason = squadStats([alice, bob], rows, { ...defaultFilters, season: 'this' })
    expect(thisSeason.recent.map((g) => g.matchId).sort()).toEqual(['S16_FLEX', 'S16_NORM'])
    expect(thisSeason.availableQueues).toEqual(['RANKED_FLEX', 'NORMAL'])

    const lastSeason = squadStats([alice, bob], rows, { ...defaultFilters, season: 'last' })
    expect(lastSeason.recent.map((g) => g.matchId)).toEqual(['S15_ARAM'])

    const normalOnly = squadStats([alice, bob], rows, { ...defaultFilters, q: 'NORMAL' })
    expect(normalOnly.recent.map((g) => g.matchId)).toEqual(['S16_NORM'])
  })

  test('pairs: best flag requires 3+ decided games and >1 pair (no best on duo)', () => {
    const duoRows = Array.from({ length: 4 }, () =>
      mkMatch({
        blueWin: true,
        blue: [
          { puuid: alice.puuid, name: 'Alice' },
          { puuid: bob.puuid, name: 'Bob' },
        ],
      }),
    )
    const duo = squadStats([alice, bob], duoRows, defaultFilters)
    expect(duo.pairs).toHaveLength(1)
    expect(duo.pairs[0]?.best).toBe(false)

    // 3-member squad: Alice+Bob 3W/0L (100%, 3 games → best), Bob+Cara 1W/0L (100%, 1 game → not eligible), Alice+Cara 1W/2L (33.3%)
    const trioRows = [
      ...Array.from({ length: 3 }, () =>
        mkMatch({
          blueWin: true,
          blue: [
            { puuid: alice.puuid, name: 'Alice' },
            { puuid: bob.puuid, name: 'Bob' },
          ],
        }),
      ),
      mkMatch({
        blueWin: true,
        blue: [
          { puuid: bob.puuid, name: 'Bob' },
          { puuid: cara.puuid, name: 'Cara' },
        ],
      }),
      mkMatch({
        blueWin: false,
        blue: [
          { puuid: alice.puuid, name: 'Alice' },
          { puuid: cara.puuid, name: 'Cara' },
        ],
      }),
    ]
    const trio = squadStats(squad, trioRows, defaultFilters)
    const ab = trio.pairs.find((p) => p.members.map((m) => m.gameName).join('+') === 'Alice+Bob')
    const bc = trio.pairs.find((p) => p.members.map((m) => m.gameName).join('+') === 'Bob+Cara')
    expect(ab?.best).toBe(true)
    expect(bc?.best).toBe(false)
  })

  test('autoRole ignores null roles and tie-breaks in Role Order; enemies require 3+ games sorted toughest first', () => {
    const rows = [
      mkMatch({
        blueWin: false,
        blue: [
          { puuid: alice.puuid, name: 'Alice', role: 'MIDDLE', champ: 'Ahri', dmg: 20000 },
          { puuid: bob.puuid, name: 'Bob', role: 'JUNGLE', champ: 'Vi', dmg: 10000 },
        ],
        red: [
          { puuid: 'e1', name: 'E1', champ: 'Yasuo' },
          { puuid: 'e2', name: 'E2', champ: 'Lux' },
        ],
      }),
      mkMatch({
        blueWin: false,
        blue: [
          { puuid: alice.puuid, name: 'Alice', role: 'TOP', champ: 'Aatrox', dmg: 15000 },
          { puuid: bob.puuid, name: 'Bob', role: null, champ: 'Vi', dmg: 15000 },
        ],
        red: [
          { puuid: 'e1', name: 'E1', champ: 'Yasuo' },
          { puuid: 'e2', name: 'E2', champ: 'Lux' },
        ],
      }),
      mkMatch({
        blueWin: true,
        blue: [
          { puuid: alice.puuid, name: 'Alice', role: null, champ: 'Ahri', dmg: 10000 },
          { puuid: bob.puuid, name: 'Bob', role: 'JUNGLE', champ: 'Vi', dmg: 10000 },
        ],
        red: [
          { puuid: 'e1', name: 'E1', champ: 'Yasuo' },
          { puuid: 'e2', name: 'E2', champ: 'Darius' },
        ],
      }),
    ]
    const res = squadStats([alice, bob], rows, defaultFilters)
    // Alice played MIDDLE once and TOP once → tie-break in Role Order gives TOP
    const a = res.members.find((m) => m.gameName === 'Alice')
    expect(a?.autoRole).toBe('TOP')
    expect(a?.topChamps[0]?.championId).toBe('Ahri')
    expect(a?.damageShare).toBeGreaterThan(50)

    // Yasuo faced 3 times (1W 2L = 33.3%), Lux only 2 times (excluded), Darius 1 time (excluded)
    expect(res.enemies).toEqual([
      { championId: 'Yasuo', championName: 'Yasuo', games: 3, wins: 1, losses: 2, winRate: 33.3 },
    ])
  })

  test('lineup filter disambiguates colliding slugs via riotIdKey and never drops either member', () => {
    const spaceMember = mkMember('Foo Bar', 'EUW')
    const dashMember = mkMember('Foo-Bar', 'EUW')
    expect(spaceMember.slug).toBe(dashMember.slug)
    const rows = [
      mkMatch({
        id: 'SPACE',
        blue: [
          { puuid: alice.puuid, name: 'Alice' },
          { puuid: spaceMember.puuid, name: 'Foo Bar' },
        ],
      }),
      mkMatch({
        id: 'DASH',
        blue: [
          { puuid: alice.puuid, name: 'Alice' },
          { puuid: dashMember.puuid, name: 'Foo-Bar' },
        ],
      }),
    ]
    // Filtering by exact riotIdKey picks only that member
    const byKey = squadStats([alice, spaceMember, dashMember], rows, {
      ...defaultFilters,
      with: [spaceMember.riotIdKey],
    })
    expect(byKey.recent.map((g) => g.matchId)).toEqual(['SPACE'])

    // Filtering by shared slug matches games with either colliding member
    const bySlug = squadStats([alice, spaceMember, dashMember], rows, {
      ...defaultFilters,
      with: [spaceMember.slug],
    })
    expect(bySlug.recent.map((g) => g.matchId).sort()).toEqual(['DASH', 'SPACE'])
  })
})
