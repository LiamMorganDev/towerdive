import { expect, test } from 'vitest'
import { entitySlug, slugify } from './slug.ts'

test('slugify drops apostrophes and accents, dashes the rest', () => {
  expect(slugify("Rabadon's Deathcap")).toBe('rabadons-deathcap')
  expect(slugify("Kai'Sa — Précis!")).toBe('kaisa-precis')
})

test('entitySlug is "<id>-<slug>"', () => {
  expect(entitySlug(3031, 'Infinity Edge')).toBe('3031-infinity-edge')
  expect(entitySlug(6655, 'Luden’s Echo')).toBe('6655-ludens-echo')
})
