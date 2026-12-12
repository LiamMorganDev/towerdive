import { describe, expect, it } from 'vitest'
import { classifyError, retryDelay } from './error-screen.tsx'

describe('classifyError', () => {
  it('is offline when the browser says so, whatever the error', () => {
    expect(classifyError(new Error('boom'), false)).toBe('offline')
  })

  it.each([
    new TypeError('Failed to fetch'),
    new TypeError('NetworkError when attempting to fetch resource.'),
    new TypeError('Load failed'),
    new TypeError('fetch failed'),
  ])('is offline for a fetch network failure: $message', (e) => {
    expect(classifyError(e, true)).toBe('offline')
  })

  it('is offline for a network message on a plain Error (serialised from the server)', () => {
    expect(classifyError(new Error('Failed to fetch'), true)).toBe('offline')
  })

  it.each([
    '/stats/champion → 502',
    'GET /x → 503',
    'profile → 504',
    'connect ECONNREFUSED 127.0.0.1:3000',
    'Connection refused',
  ])('is offline when the api is down: %s', (m) => {
    expect(classifyError(new Error(m), true)).toBe('offline')
  })

  it('is offline for a 502/503/504 status on the error', () => {
    expect(classifyError(Object.assign(new Error('x'), { status: 503 }), true)).toBe('offline')
  })

  it.each([
    new Error('Cannot read properties of undefined'),
    new TypeError('x is not a function'),
    new Error('/stats/champion → 500'),
    new Error('/stats/champion → 404'),
    'a string',
    undefined,
    null,
  ])('is an error otherwise: %s', (e) => {
    expect(classifyError(e, true)).toBe('error')
  })
})

describe('retryDelay', () => {
  it('backs off 8 → 15 → 30 s and caps at 30', () => {
    expect([0, 1, 2, 3, 10].map(retryDelay)).toEqual([8, 15, 30, 30, 30])
  })
})
