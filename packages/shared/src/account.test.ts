import { expect, test } from 'vitest'
import { favouriteKey, linkVisibilitySchema, presenceOfPhase, presencePuuid } from './account.ts'

test('presenceOfPhase maps the LCU gameflow phase', () => {
  expect(presenceOfPhase(null, false)).toBe('online')
  expect(presenceOfPhase('InProgress', false)).toBe('online')
  expect(presenceOfPhase(null, true)).toBe('idle')
  expect(presenceOfPhase('None', true)).toBe('idle')
  expect(presenceOfPhase('SomethingNew', true)).toBe('idle')
  expect(presenceOfPhase('Lobby', true)).toBe('lobby')
  for (const p of ['Matchmaking', 'ReadyCheck']) expect(presenceOfPhase(p, true)).toBe('queue')
  expect(presenceOfPhase('ChampSelect', true)).toBe('champSelect')
  for (const p of ['GameStart', 'InProgress', 'Reconnect']) expect(presenceOfPhase(p, true)).toBe('inGame')
  for (const p of ['WaitingForStats', 'PreEndOfGame', 'EndOfGame']) expect(presenceOfPhase(p, true)).toBe('postGame')
})

test('favouriteKey is lower case platform + Riot ID', () => {
  expect(favouriteKey({ platform: 'EUW1', riotId: { gameName: 'Nyx', tagLine: 'ARAM' } })).toBe('euw1:nyx#aram')
})

test('linkVisibilitySchema takes shareStatus alone, refuses empty', () => {
  expect(linkVisibilitySchema.safeParse({ shareStatus: false }).success).toBe(true)
  expect(linkVisibilitySchema.safeParse({}).success).toBe(false)
})

test('presencePuuid: client account once linked, else last client account if linked, else primary; Status off = none', () => {
  const linked = [
    { puuid: 'main', primary: true, shareStatus: true },
    { puuid: 'alt', primary: false, shareStatus: true },
    { puuid: 'hidden', primary: false, shareStatus: false },
  ]
  expect(presencePuuid('alt', null, linked)).toBe('alt')
  expect(presencePuuid('new', 'alt', linked)).toBeNull() // client open on a not-yet-linked account
  expect(presencePuuid(null, 'alt', linked)).toBe('alt')
  expect(presencePuuid(null, 'unknown', linked)).toBe('main')
  expect(presencePuuid(null, null, linked)).toBe('main')
  expect(presencePuuid('hidden', null, linked)).toBeNull()
  expect(presencePuuid(null, null, [])).toBeNull()
})
