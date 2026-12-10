export type FetchJson = (url: string) => Promise<unknown>

export async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`GET ${url} → ${res.status}`)
  return res.json()
}

/** Wraps a fetch so calls start at least `gapMs` apart (SPEC §2: stay polite, ~1 request/s). */
export function throttled(
  fetchJson: FetchJson,
  gapMs: number,
  sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)),
) {
  let next = 0
  return async (url: string) => {
    const wait = next - Date.now()
    next = Math.max(Date.now(), next) + gapMs
    if (wait > 0) await sleep(wait)
    return fetchJson(url)
  }
}
