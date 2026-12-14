import type { LcuAccount } from '@towerdive/shared'
import { describe, expect, test } from 'vitest'
import { isLcuInGame, lcuView, regionLabel } from './lcu-view.ts'

const account: LcuAccount = {
  gameName: 'Velvetfang',
  tagLine: 'EUW',
  puuid: 'p-1',
  platform: 'EUW1',
  summonerId: 42,
  summonerLevel: 312,
  profileIconId: 29,
}

describe('lcuView', () => {
  test('not running: off without a last account, offline (name kept) with one', () => {
    expect(lcuView({ state: 'notRunning' }, null)).toEqual({
      kind: 'off',
      phaseText: 'Not running',
      dot: 'off',
      account: null,
    })
    expect(lcuView({ state: 'notRunning' }, account)).toEqual({
      kind: 'offline',
      phaseText: 'Offline',
      dot: 'off',
      account,
    })
  })

  test('connecting and error never show an account, even a last known one', () => {
    expect(lcuView({ state: 'connecting' }, account)).toMatchObject({
      phaseText: 'Connecting…',
      dot: 'conn',
      account: null,
    })
    expect(lcuView({ state: 'error' }, account)).toMatchObject({
      phaseText: "Can't read client",
      dot: 'err',
      account: null,
    })
  })

  test('in-game phases get the green dot', () => {
    for (const phase of ['GameStart', 'InProgress', 'Reconnect']) {
      expect(lcuView({ state: 'connected', account, phase }, null)).toMatchObject({ phaseText: 'In game', dot: 'live' })
      expect(isLcuInGame({ state: 'connected', account, phase })).toBe(true)
    }
    expect(isLcuInGame({ state: 'connected', account, phase: 'Lobby' })).toBe(false)
    expect(isLcuInGame({ state: 'connected', account, phase: 'ChampSelect' })).toBe(false)
    expect(isLcuInGame({ state: 'notRunning' })).toBe(false)
  })

  test.each([
    ['None', 'In client'],
    ['Lobby', 'In lobby'],
    ['Matchmaking', 'In queue'],
    ['ReadyCheck', 'Match found'],
    ['WaitingForStats', 'Post-game'],
    ['PreEndOfGame', 'Post-game'],
    ['EndOfGame', 'Post-game'],
    ['TerminatedInError', 'Connected'],
    [null, 'Connected'],
  ])('connected phase %s → %s', (phase, text) => {
    expect(lcuView({ state: 'connected', account, phase }, null)).toEqual({
      kind: 'connected',
      phaseText: text,
      dot: 'on',
      account,
    })
  })

  test('champ select gets its own dot', () => {
    expect(lcuView({ state: 'connected', account, phase: 'ChampSelect' }, null)).toMatchObject({
      kind: 'champ',
      phaseText: 'Champ select',
      dot: 'cs',
    })
  })

  test('connected without an account does not borrow the last known one', () => {
    expect(lcuView({ state: 'connected', phase: 'Lobby' }, account).account).toBeNull()
  })
})

test('regionLabel shortens platform ids', () => {
  expect(regionLabel('EUW1')).toBe('EUW')
  expect(regionLabel('EUN1')).toBe('EUNE')
  expect(regionLabel('LA1')).toBe('LAN')
  expect(regionLabel('KR')).toBe('KR')
  expect(regionLabel(null)).toBeNull()
})
