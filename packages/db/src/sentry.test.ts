import { createServer } from 'node:http'
import { gunzipSync } from 'node:zlib'
import { flush, startSentry } from '@towerdive/shared/sentry-node'
import postgres from 'postgres'
import { expect, it, vi } from 'vitest'

it('reports a recovered postgres.js failure without leaking SQL or credentials', async () => {
  const envelopes: string[] = []
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk)
    const bytes = Buffer.concat(chunks)
    envelopes.push((req.headers['content-encoding'] === 'gzip' ? gunzipSync(bytes) : bytes).toString())
    res.end('{}')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('missing port')
  vi.stubEnv('SENTRY_DSN', 'http://abc@127.0.0.1:' + address.port + '/1')
  const sql = postgres('postgres://private:private@127.0.0.1:1/private', { connect_timeout: 1 })
  try {
    startSentry('worker')
    await expect(sql.unsafe("select 'private'")).rejects.toThrow()
    await flush(2000)
    expect(envelopes.join('')).toContain('"service":"database"')
    expect(envelopes.join('')).not.toContain('private')
  } finally {
    await sql.end({ timeout: 0 })
    vi.unstubAllEnvs()
    server.close()
  }
})
