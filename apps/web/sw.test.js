import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

test('updates take over open tabs automatically only after precaching succeeds', async () => {
  const handlers = {}
  const calls = []
  let fail = true
  runInNewContext(readFileSync(new URL('./public/sw.js', import.meta.url), 'utf8'), {
    self: {
      addEventListener(type, handler) {
        handlers[type] = handler
      },
      skipWaiting: () => calls.push('skipWaiting'),
      clients: { claim: () => calls.push('claim') },
    },
    caches: {
      keys: async () => [],
      open: async () => ({
        async addAll() {
          if (fail) throw new Error('offline')
          calls.push('cached')
        },
      }),
    },
  })
  const dispatch = (type) => new Promise((waitUntil) => handlers[type]({ waitUntil }))
  await assert.rejects(dispatch('install'), /offline/)
  assert.deepEqual(calls, [])
  fail = false
  await dispatch('install')
  await dispatch('activate')
  assert.deepEqual(calls, ['cached', 'skipWaiting', 'claim'])
})

test('OAuth redirects stay browser-native while public pages retain offline fallback', async () => {
  const origin = 'https://towerdive.test'
  const handlers = {}
  runInNewContext(readFileSync(new URL('./public/sw.js', import.meta.url), 'utf8'), {
    URL,
    self: {
      location: { origin },
      addEventListener(type, handler) {
        handlers[type] = handler
      },
    },
    fetch: () => Promise.reject(new TypeError('Failed to fetch')),
    caches: { match: async (key) => (key === '/offline.html' ? 'Lost connection' : undefined) },
  })

  function navigate(path) {
    let response
    handlers.fetch({
      request: { method: 'GET', mode: 'navigate', url: origin + path },
      respondWith(result) {
        response = result
      },
    })
    return response
  }

  assert.equal(await navigate('/champions'), 'Lost connection')
  assert.equal(await navigate('/api/auth/discord/callback?code=test&state=test'), undefined)
  assert.equal(await navigate('/api/auth/google/start?client=desktop'), undefined)
})
