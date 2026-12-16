import { expect, test } from 'vitest'
import {
  SQUAD_SIGNATURE_MAX,
  SQUAD_TAG_MAX,
  SQUAD_TAG_MIN,
  SQUAD_THEME_IDS,
  squadIconSchema,
  squadInputSchema,
  squadPatchSchema,
  squadTagSchema,
} from './squads.ts'

const twoMembers = [
  { gameName: 'Alice', tagLine: 'EUW' },
  { gameName: 'Bob', tagLine: 'EUW' },
]

test('squadTagSchema trims, uppercases, and enforces empty or 2-5 printable ASCII', () => {
  expect(SQUAD_TAG_MIN).toBe(2)
  expect(SQUAD_TAG_MAX).toBe(5)
  expect(squadTagSchema.parse('')).toBe('')
  expect(squadTagSchema.parse('  ')).toBe('')
  expect(squadTagSchema.parse('  owl9  ')).toBe('OWL9')
  expect(squadTagSchema.parse('ab')).toBe('AB')
  expect(squadTagSchema.parse('12345')).toBe('12345')

  expect(squadTagSchema.safeParse('A').success).toBe(false)
  expect(squadTagSchema.safeParse('ABCDEF').success).toBe(false)
  expect(squadTagSchema.parse('///')).toBe('///')
  expect(squadTagSchema.parse('a-c!')).toBe('A-C!')
  expect(squadTagSchema.safeParse('AÉ').success).toBe(false)
  expect(squadTagSchema.safeParse('AB C').success).toBe(false)
})

test('squadIconSchema validates all 5 icon types and rejects bad values', () => {
  expect(squadIconSchema.parse({ type: 'profile', value: '29' })).toEqual({ type: 'profile', value: '29' })
  expect(squadIconSchema.parse({ type: 'item', value: '3089' })).toEqual({ type: 'item', value: '3089' })
  expect(squadIconSchema.parse({ type: 'champion', value: 'MonkeyKing' })).toEqual({
    type: 'champion',
    value: 'MonkeyKing',
  })
  expect(squadIconSchema.parse({ type: 'spell', value: 'SummonerFlash' })).toEqual({
    type: 'spell',
    value: 'SummonerFlash',
  })
  expect(
    squadIconSchema.parse({ type: 'rune', value: 'perk-images/Styles/Domination/Electrocute/Electrocute.png' }),
  ).toEqual({
    type: 'rune',
    value: 'perk-images/Styles/Domination/Electrocute/Electrocute.png',
  })
  expect(squadIconSchema.parse({ type: 'rune', value: '8112' })).toEqual({ type: 'rune', value: '8112' })

  expect(squadIconSchema.safeParse({ type: 'profile', value: '-1' }).success).toBe(false)
  expect(squadIconSchema.safeParse({ type: 'profile', value: 'abc' }).success).toBe(false)
  expect(squadIconSchema.safeParse({ type: 'item', value: '3089a' }).success).toBe(false)
  expect(squadIconSchema.safeParse({ type: 'champion', value: '../Ahri' }).success).toBe(false)
  expect(squadIconSchema.safeParse({ type: 'spell', value: 'Flash!' }).success).toBe(false)
  expect(squadIconSchema.safeParse({ type: 'rune', value: '../etc/passwd' }).success).toBe(false)
  expect(squadIconSchema.safeParse({ type: 'rune', value: '/abs/path.png' }).success).toBe(false)
})

test('squadInputSchema & squadPatchSchema enforce theme, splash pairing, and signatureChampions cap', () => {
  expect(SQUAD_THEME_IDS).toHaveLength(17)
  expect(SQUAD_SIGNATURE_MAX).toBe(3)

  const parsed = squadInputSchema.parse({
    name: 'Night Owls',
    platform: 'EUW1',
    members: twoMembers,
    tag: 'owl',
    icon: { type: 'champion', value: 'Ahri' },
    theme: 'ionia',
    splashChampion: 'Ahri',
    splashSkin: 15,
    signatureChampions: ['Ahri', 'LeeSin', 'Thresh'],
    defaultQueue: 'RANKED_FLEX',
    defaultSeason: 'this',
  })
  expect(parsed.tag).toBe('OWL')
  expect(parsed.theme).toBe('ionia')

  // Invalid theme
  expect(
    squadInputSchema.safeParse({ name: 'Bad Theme', platform: 'EUW1', members: twoMembers, theme: 'unknown' }).success,
  ).toBe(false)
  expect(squadPatchSchema.safeParse({ theme: 'not-a-theme' }).success).toBe(false)

  // Invalid splash pairing
  expect(
    squadInputSchema.safeParse({ name: 'Bad Splash', platform: 'EUW1', members: twoMembers, splashChampion: 'Ahri' })
      .success,
  ).toBe(false)
  expect(
    squadInputSchema.safeParse({ name: 'Bad Splash 2', platform: 'EUW1', members: twoMembers, splashSkin: 0 }).success,
  ).toBe(false)
  expect(squadPatchSchema.safeParse({ splashChampion: 'Ahri' }).success).toBe(false)
  expect(squadPatchSchema.safeParse({ splashChampion: 'Ahri', splashSkin: null }).success).toBe(false)
  expect(squadPatchSchema.safeParse({ splashChampion: null, splashSkin: 2 }).success).toBe(false)
  expect(squadPatchSchema.safeParse({ splashChampion: null, splashSkin: null }).success).toBe(true)
  expect(squadPatchSchema.safeParse({ textureStrength: 0 }).success).toBe(true)
  expect(squadPatchSchema.safeParse({ textureStrength: 100 }).success).toBe(true)
  expect(squadPatchSchema.safeParse({ textureStrength: 101 }).success).toBe(false)
  expect(squadPatchSchema.safeParse({ textureStrength: 12.5 }).success).toBe(false)
  expect(squadPatchSchema.safeParse({ splashChampion: 'Ahri', splashSkin: 0 }).success).toBe(true)

  // >3 or duplicate signatureChampions
  expect(squadPatchSchema.safeParse({ signatureChampions: ['Ahri', 'LeeSin', 'Thresh', 'Jinx'] }).success).toBe(false)
  expect(squadPatchSchema.safeParse({ signatureChampions: ['Ahri', 'Ahri'] }).success).toBe(false)

  // Empty patch rejected; any single look field counts as non-empty patch
  expect(squadPatchSchema.safeParse({}).success).toBe(false)
  expect(squadPatchSchema.safeParse({ tag: 'gg' }).success).toBe(true)
  expect(squadPatchSchema.safeParse({ icon: null }).success).toBe(true)
  expect(squadPatchSchema.safeParse({ theme: null }).success).toBe(true)
  expect(squadPatchSchema.safeParse({ signatureChampions: [] }).success).toBe(true)
  expect(squadPatchSchema.safeParse({ defaultQueue: 'ARAM' }).success).toBe(true)
  expect(squadPatchSchema.safeParse({ defaultSeason: 'last' }).success).toBe(true)
  expect(squadPatchSchema.safeParse({ defaultMin: 3 }).success).toBe(true)
  expect(squadPatchSchema.safeParse({ defaultMin: null }).success).toBe(true)
  expect(squadPatchSchema.safeParse({ defaultMin: 2 }).success).toBe(false) // 2+ is null
})
