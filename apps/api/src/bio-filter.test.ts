import { expect, test } from 'vitest'
import { checkBio, normaliseWord } from './bio-filter.ts'

test('links are refused', () => {
  for (const b of ['see https://x.y', 'www.mysite', 'my stream twitch.tv/me', 'join discord.gg/abc', 'shop.com'])
    expect(checkBio(b), b).toBe('bio_link')
})

test('blocked words: case, leet and stretched letters', () => {
  expect(normaliseWord('R3TAAARD')).toBe('retard')
  for (const b of ['you retard', 'R3TAAARDED play', 'F4GG0T', 'k y s'.replace(/ /g, '')])
    expect(checkBio(b), b).toBe('bio_blocked')
})

test('friendly bios pass, including words that only contain a short blocked one', () => {
  for (const b of ["Hook main since S4. Lantern's always out, take it.", 'Spice girl', 'fage cheese', '', 'grape soda'])
    expect(checkBio(b), b).toBeNull()
})
