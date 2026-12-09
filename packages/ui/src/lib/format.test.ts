import { expect, test } from 'vitest'
import { ordinal, shortDate } from './format.ts'

test('ordinal', () => {
  expect([1, 2, 3, 4, 10, 11, 12, 13, 21, 22].map(ordinal)).toEqual([
    '1st',
    '2nd',
    '3rd',
    '4th',
    '10th',
    '11th',
    '12th',
    '13th',
    '21st',
    '22nd',
  ])
})

test('shortDate reads in UTC', () => {
  expect(shortDate('2026-11-14T23:30:00.000Z')).toBe('14 Nov')
})
