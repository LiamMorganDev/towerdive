import { createClient } from '@towerdive/client'

/** The shared data layer pointed at the api (server-side `API_URL`). Called inside handlers so `process` never reaches the browser bundle. */
export const client = () => createClient({ apiUrl: process.env.API_URL ?? 'http://localhost:3000' })

/** URL params are untrusted: a positive integer id or throw. */
export const int = (v: unknown, max = 1e9) => {
  const n = Number(v)
  if (!Number.isInteger(n) || n < 1 || n > max) throw new Error('bad id')
  return n
}
