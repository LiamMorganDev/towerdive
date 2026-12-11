import { expect, test } from 'vitest'
import { lcuStatusSchema } from './lcu.ts'

const account = {
  gameName: 'Velvetfang',
  tagLine: 'EUW',
  puuid: 'p-1',
  platform: 'EUW1',
  summonerId: 42,
  summonerLevel: 312,
  profileIconId: 29,
}

test('lcuStatusSchema accepts a bare state with optional fields omitted or null', () => {
  expect(lcuStatusSchema.parse({ state: 'notRunning' })).toEqual({ state: 'notRunning' })
  expect(
    lcuStatusSchema.safeParse({ state: 'connecting', account: null, phase: null, champSelect: null }).success,
  ).toBe(true)
})

test('lcuStatusSchema accepts a connected champ-select payload', () => {
  const s = {
    state: 'connected',
    account,
    phase: 'ChampSelect',
    champSelect: { championId: 0, assignedPosition: null, locked: false, spell1Id: 4, spell2Id: 14 },
  }
  expect(lcuStatusSchema.parse(s)).toEqual(s)
})

test('lcuStatusSchema rejects unknown states and bad platforms', () => {
  expect(lcuStatusSchema.safeParse({ state: 'running' }).success).toBe(false)
  expect(lcuStatusSchema.safeParse({ state: 'connected', account: { ...account, platform: 'EUW' } }).success).toBe(
    false,
  )
  expect(lcuStatusSchema.safeParse({ state: 'connected', account: { ...account, platform: null } }).success).toBe(true)
})
