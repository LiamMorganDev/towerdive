import { expect, test } from 'vitest'
import { cn } from './utils.ts'

test('cn keeps a theme font size next to a text colour, and still dedupes sizes', () => {
  expect(cn('text-24', 'text-fg')).toBe('text-24 text-fg')
  expect(cn('text-13', 'text-24')).toBe('text-24')
})
