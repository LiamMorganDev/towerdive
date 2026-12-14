import { expect, test } from 'vitest'
import { profileAfterSignIn } from './home-sign-in.ts'

const me = { platform: 'EUW1' as const, riotId: { gameName: 'Nightlane', tagLine: 'EUW' } }

test('a sign-in started on Home with a known "me" goes to My profile', () => {
  expect(profileAfterSignIn({ fromHome: true, me })).toBe('/profile/euw/Nightlane-EUW')
})

test('anywhere else, or nobody known yet, stays put', () => {
  expect(profileAfterSignIn({ fromHome: false, me })).toBeNull()
  expect(profileAfterSignIn({ fromHome: true, me: null })).toBeNull()
})
