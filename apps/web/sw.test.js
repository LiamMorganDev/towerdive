import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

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
