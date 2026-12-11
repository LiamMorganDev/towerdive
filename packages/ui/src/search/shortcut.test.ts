import { expect, test } from 'vitest'
import { isSearchShortcut } from './shortcut.ts'

const ev = (key: string, target: unknown = { tagName: 'BODY' }, o: object = {}) =>
  isSearchShortcut({
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    defaultPrevented: false,
    isComposing: false,
    target: target as EventTarget,
    ...o,
  })

test('"/" and Ctrl/Cmd K open the search from the page', () => {
  expect(ev('/')).toBe(true)
  expect(ev('k', undefined, { ctrlKey: true })).toBe(true)
  expect(ev('K', undefined, { metaKey: true })).toBe(true)
})

test('not while typing in an input, textarea, select or contenteditable', () => {
  for (const t of [
    { tagName: 'INPUT' },
    { tagName: 'TEXTAREA' },
    { tagName: 'SELECT' },
    { tagName: 'DIV', isContentEditable: true },
  ]) {
    expect(ev('/', t)).toBe(false)
    expect(ev('k', t, { ctrlKey: true })).toBe(false)
  }
})

test('other keys, modified slashes, handled and composing keys are ignored', () => {
  expect(ev('a')).toBe(false)
  expect(ev('/', undefined, { ctrlKey: true })).toBe(false)
  expect(ev('/', undefined, { defaultPrevented: true })).toBe(false)
  expect(ev('/', undefined, { isComposing: true })).toBe(false)
  expect(ev('k')).toBe(false)
})
