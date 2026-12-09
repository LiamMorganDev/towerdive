/** Minimal HTTP seam so adapters run against fixtures in tests. */
export type Http = (
  url: string,
  init?: { method?: 'GET' | 'POST'; body?: unknown },
) => Promise<{ status: number; body: unknown }>

// Both sites answer a plain browser UA; a bare Node UA gets blocked by some CDNs.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

export const http: Http = async (url, init = {}) => {
  const origin = new URL(url).hostname.endsWith('u.gg') ? 'https://u.gg' : 'https://op.gg'
  const res = await fetch(url, {
    method: init.method ?? 'GET',
    headers: { 'user-agent': UA, origin, referer: `${origin}/`, 'content-type': 'application/json' },
    body: init.body === undefined ? null : JSON.stringify(init.body),
    signal: AbortSignal.timeout(30_000),
  })
  const text = await res.text()
  let body: unknown = text
  try {
    body = JSON.parse(text)
  } catch {}
  return { status: res.status, body }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function expectOk(url: string, res: { status: number; body: unknown }): unknown {
  if (res.status < 200 || res.status >= 300)
    throw new Error(`${url} → ${res.status} ${String(JSON.stringify(res.body)).slice(0, 200)}`)
  return res.body
}
