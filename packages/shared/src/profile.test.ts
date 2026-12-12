import { expect, test } from 'vitest'
import { accountSchema } from './account.ts'
import { mockAccount, mockMatchDetail, mockProfile } from './mock/profile.ts'
import { matchDetailSchema, profileSchema } from './profile.ts'

test.each(['ready', 'thin', 'empty', 'long'] as const)('mock profile %s matches the schema', (variant) => {
  expect(() => profileSchema.parse(mockProfile(variant))).not.toThrow()
})

test('lever counts agree with their proving games', () => {
  const p = mockProfile('ready')
  const byId = new Map(p.matches.map((m) => [m.id, m]))
  for (const l of p.levers) {
    expect(l.matchIds).toHaveLength(l.games)
    expect(l.matchIds.filter((id) => byId.get(id)?.result === 'WIN')).toHaveLength(l.wins)
  }
})

test('season pool adds up to the rank record', () => {
  const p = mockProfile('ready')
  expect(p.championPool.reduce((s, c) => s + c.games, 0)).toBe((p.rank?.wins ?? 0) + (p.rank?.losses ?? 0))
  expect(p.championPool.reduce((s, c) => s + c.wins, 0)).toBe(p.rank?.wins)
})

test('mock match detail matches the schema and keeps the player at their placement', () => {
  const p = mockProfile('ready')
  for (const m of p.matches.slice(0, 10)) {
    const d = matchDetailSchema.parse(mockMatchDetail(m, p.riotId))
    expect(d.participants.find((x) => x.isPlayer)?.placement).toBe(m.placement)
    expect(new Set(d.participants.map((x) => x.placement)).size).toBe(10)
    expect(new Set(d.participants.map((x) => x.gameName)).size).toBe(10)
    const me = d.participants.find((x) => x.isPlayer)
    const teamKills = d.participants.filter((x) => x.team === me?.team).reduce((s, x) => s + x.kills, 0)
    expect((me?.kills ?? 0) + (me?.assists ?? 0)).toBeLessThanOrEqual(teamKills)
  }
})

test('mock account matches the schema', () => {
  expect(() => accountSchema.parse(mockAccount())).not.toThrow()
})
