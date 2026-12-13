import type { AdminReleases, Release, ReleaseSurface } from '@towerdive/shared'

const URL_ = 'https://api.github.com/repos/LiamMorganDev/towerdive/releases?per_page=30'
const PREFIX: Record<ReleaseSurface, string> = { site: 'site-v', desktop: 'desktop-v' }
const KEEP = 10
const CACHE_MS = 10 * 60_000

type GhRelease = {
  tag_name: string
  body: string | null
  html_url: string
  draft: boolean
  published_at: string | null
  created_at: string
}

/** Notes are `- **Lead.** text` bullets plus an optional "Behind the scenes: …" line. */
export function parseNotes(body: string | null): Pick<Release, 'bullets' | 'behindTheScenes'> {
  const bullets: Release['bullets'] = []
  let behindTheScenes: string | undefined
  for (const line of (body ?? '').split(/\r?\n/)) {
    const b = /^\s*[-*]\s+\*\*(.+?)\*\*\s*(.*)$/.exec(line)
    if (b?.[1]) bullets.push({ lead: b[1].trim(), text: (b[2] ?? '').trim() })
    const s = /^\s*Behind the scenes:\s*(.+)$/i.exec(line)
    if (s?.[1]) behindTheScenes = s[1].trim()
  }
  return { bullets, ...(behindTheScenes && { behindTheScenes }) }
}

/** Splits GitHub's list by tag prefix, drops drafts and other tags, 10 newest per surface. */
export function splitReleases(all: GhRelease[]): AdminReleases {
  const pick = (surface: ReleaseSurface): Release[] =>
    all
      .filter((r) => !r.draft && r.tag_name.startsWith(PREFIX[surface]))
      .map((r) => ({
        tag: r.tag_name,
        version: r.tag_name.slice(PREFIX[surface].length),
        date: new Date(r.published_at ?? r.created_at).toISOString(),
        url: r.html_url,
        ...parseNotes(r.body),
      }))
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, KEEP)
  return { site: pick('site'), desktop: pick('desktop') }
}

/** Cumulative release count per UTC day, `days` days ending today (oldest first). */
export function cumulativeSeries(releases: Release[], now: Date, days = 30): { date: string; count: number }[] {
  const dayMs = 86_400_000
  const today = Date.parse(now.toISOString().slice(0, 10))
  return Array.from({ length: days }, (_, i) => {
    const start = today - (days - 1 - i) * dayMs
    return {
      date: new Date(start).toISOString().slice(0, 10),
      count: releases.filter((r) => Date.parse(r.date) < start + dayMs).length,
    }
  })
}

const RETRY_MS = 60_000

/**
 * GitHub Releases (public, no token), cached 10 min in memory. One request in flight at a time; after an error the last
 * good value is served stale (nothing yet = the error propagates) and GitHub isn't retried for 60 s.
 */
export function createReleases(fetchFn: typeof fetch = fetch, now = () => Date.now()) {
  let good: { at: number; v: AdminReleases } | undefined
  let failedAt = Number.NEGATIVE_INFINITY
  let lastError: unknown
  let inflight: Promise<AdminReleases> | undefined
  const load = async (): Promise<AdminReleases> => {
    try {
      const res = await fetchFn(URL_, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'towerdive-admin' },
        signal: AbortSignal.timeout(8000),
      })
      if (!res.ok) throw new Error(`GitHub releases → ${res.status}`)
      const v = splitReleases((await res.json()) as GhRelease[])
      good = { at: now(), v }
      return v
    } catch (e) {
      failedAt = now()
      lastError = e
      if (good) return good.v
      throw e
    }
  }
  return async (): Promise<AdminReleases> => {
    const t = now()
    if (good && t - good.at < CACHE_MS) return good.v
    if (t - failedAt < RETRY_MS) {
      if (good) return good.v
      throw lastError
    }
    inflight ??= load().finally(() => {
      inflight = undefined
    })
    return inflight
  }
}
