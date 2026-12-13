import { expect, test } from 'vitest'
import { themeLayers } from './theme.tsx'

test('visit paints over auto and saved; leaving restores auto, then saved', () => {
  const t = themeLayers('towerdive')
  t.l.auto = 'noxus'
  expect(t.shown()).toBe('noxus')
  t.l.visit = 'shadow-isles'
  expect(t.shown()).toBe('shadow-isles')
  t.l.saved = 'ionia' // saving while visiting doesn't drop the visit
  expect(t.shown()).toBe('shadow-isles')
  t.l.visit = null
  expect(t.shown()).toBe('noxus')
  t.l.auto = null
  expect(t.shown()).toBe('ionia')
})
