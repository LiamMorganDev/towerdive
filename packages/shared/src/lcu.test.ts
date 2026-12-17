import { expect, test } from 'vitest'
import { lcuChampSelectDetailSchema, lcuEndOfGameSchema, lcuStatusSchema } from './lcu.ts'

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
    largestMultiKill: 4,
    items: [3068, 8020, 3111, 2502, 3065, 4633, 3364],
    placement: null,
    endedAt: 1765400000000,
    rank: { tier: 'PLATINUM', division: 'II', lp: 88, wins: 30, losses: 25 },
    lpDelta: 21,
  }
  expect(lcuEndOfGameSchema.parse(eog)).toEqual(eog)
  expect(lcuEndOfGameSchema.parse({ ...eog, largestMultiKill: undefined }).largestMultiKill).toBe(0)
  expect(lcuEndOfGameSchema.safeParse({ ...eog, rank: undefined }).success).toBe(false)
})

test('lcuChampSelectDetailSchema accepts the Rust ChampSelect payload (nulls included)', () => {
  const d = {
    localPlayerCellId: 2,
    assignedPosition: null,
    pickIntentChampionId: null,
    championId: null,
    locked: false,
    timerPhase: 'PLANNING',
    spell1Id: null,
    spell2Id: null,
    selectedSkinId: null,
    queueId: 420,
    isCustomGame: false,
    allies: [{ cellId: 2, championId: null, pickIntentChampionId: 103, assignedPosition: 'middle', locked: false }],
    enemies: [{ cellId: 6, championId: null }],
    bans: [238],
    allyBans: [238],
    pickAction: { id: 10, championId: 0, isInProgress: false, completed: false },
    banAction: null,
  }
  expect(lcuChampSelectDetailSchema.parse(d)).toEqual(d)
  expect(lcuChampSelectDetailSchema.safeParse({ ...d, bans: undefined }).success).toBe(false)
})
