import { expect, test } from 'vitest'
import { lcuEndOfGameSchema, lcuStatusSchema } from './lcu.ts'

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
    champSelect: { championId: 0, assignedPosition: null, locked: false, spell1Id: 4, spell2Id: 14, selectedSkinId: 0 },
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

test('lcuEndOfGameSchema matches the Rust EndOfGame contract', () => {
  // Same payload as events.rs end_of_game_keeps_own_numbers_only, as serde serialises it.
  const eog = {
    gameId: 8071948858,
    queueId: 420,
    gameMode: 'CLASSIC',
    gameType: 'MATCHED_GAME',
    durationSec: 1853,
    earlySurrender: false,
    win: true,
    championId: 14,
    skinNum: 0,
    position: 'JUNGLE',
    kills: 12,
    deaths: 4,
    assists: 14,
    cs: 232,
    damage: 44397,
    gold: 17256,
    visionScore: 38,
    teamKills: 40,
    items: [3068, 8020, 3111, 2502, 3065, 4633, 3364],
    placement: null,
    endedAt: 1765400000000,
    rank: { tier: 'PLATINUM', division: 'II', lp: 88, wins: 30, losses: 25 },
    lpDelta: 21,
  }
  expect(lcuEndOfGameSchema.parse(eog)).toEqual(eog)
  expect(lcuEndOfGameSchema.safeParse({ ...eog, rank: undefined }).success).toBe(false)
})
