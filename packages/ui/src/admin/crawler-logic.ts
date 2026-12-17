import type { AdminCrawler, AdminCrawlerHost, AdminCrawlerOverview, RegionalHost } from '@towerdive/shared'
import { dayMonth, daysAgo, hm } from './format.ts'

// Pure parts of the admin Crawler page and the Overview tile (wording, worst state, default host, chart ticks).

export const HOST_LABEL: Record<RegionalHost, string> = {
  americas: 'Americas',
  asia: 'Asia',
  europe: 'Europe',
  sea: 'SEA',
}

/** Tiers in `CRAWL_TIERS` order, with the key `TIER_COLOUR` is indexed by. */
export const TIERS = [
  { key: 'CHALLENGER', name: 'Challenger' },
  { key: 'GRANDMASTER', name: 'Grandmaster' },
  { key: 'MASTER', name: 'Master' },
  { key: 'DIAMOND', name: 'Diamond' },
  { key: 'EMERALD', name: 'Emerald' },
] as const

/** "1,482" stays exact below 1k; 1.5k, 12k, 1.2M above. */
export function compact(n: number): string {
  if (n >= 1e6) return `${+(n / 1e6).toFixed(2)}M`
  if (n >= 1e4) return `${Math.round(n / 1e3)}k`
  if (n >= 1e3) return `${+(n / 1e3).toFixed(1)}k`
  return String(n)
}

export const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0)
export const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0)

/** Overview tile hint: "matches today · " + `main` (the worst state), then the paused count. */
export function crawlerHint(o: AdminCrawlerOverview): { main: string; warn: boolean; tail: string } {
  const tail = o.paused > 0 ? ` · ${o.paused} paused` : ''
  if (o.needsYou > 0)
    return {
      main: `${o.needsYouCode ?? 'A platform'} needs you${o.needsYou > 1 ? ` +${o.needsYou - 1} more` : ''}`,
      warn: true,
      tail,
    }
  if (o.ok === 0 && o.paused > 0) return { main: `All ${o.paused} paused`, warn: false, tail: '' }
  return { main: `${o.ok} ${o.ok === 1 ? 'platform' : 'platforms'} OK`, warn: false, tail }
}

/** The tab a page opens on: the `?host=` if it names a host, else the first host with a platform that needs you, else the first. */
export function pickHost(
  param: string | undefined,
  c: Pick<AdminCrawler, 'hosts' | 'platforms'>,
): RegionalHost | undefined {
  const named = c.hosts.find((h) => h.id === param)
  if (named) return named.id
  const sick = c.hosts.find((h) => c.platforms.some((p) => p.host === h.id && p.status === 'needs-you'))
  return (sick ?? c.hosts[0])?.id
}

/** "03:40" today, "Yday 06:40" yesterday ("Yesterday" when !short), else "12 Dec 06:40". */
export function syncStamp(iso: string, now = Date.now(), short = true): string {
  const d = daysAgo(iso, now)
  if (d <= 0) return hm(iso)
  if (d === 1) return `${short ? 'Yday' : 'Yesterday'} ${hm(iso)}`
  return `${dayMonth(iso)} ${hm(iso)}`
}

/** "now", "40 min ago", "31 h ago" (hours up to two days), "3 days ago": a sync's age, not a calendar word. */
export function ago(iso: string, now = Date.now()): string {
  const min = Math.floor(Math.max(0, now - new Date(iso).getTime()) / 60_000)
  if (min < 1) return 'now'
  if (min < 60) return `${min} min ago`
  if (min < 48 * 60) return `${Math.floor(min / 60)} h ago`
  return `${Math.floor(min / 1440)} days ago`
}

/** How old an oldest-crawl time is: "40 min", "5 h", "3 d". */
export function age(iso: string | null, now = Date.now()): string {
  if (!iso) return '–'
  const min = Math.max(0, (now - new Date(iso).getTime()) / 60_000)
  if (min < 60) return `${Math.floor(min)} min`
  if (min < 24 * 60) return `${Math.floor(min / 60)} h`
  return `${Math.floor(min / 1440)} d`
}

/** Errors in 24 h: none, a few (warn), many (loss). */
export const errorTone = (n: number): 'none' | 'warn' | 'bad' => (n === 0 ? 'none' : n > 5 ? 'bad' : 'warn')

/** A window's calls as arcs of the 100-call ring: the crawler first, on-demand after it, never past the ring. */
export function ringArcs(w: { crawler: number; onDemand: number }, total = 100) {
  const crawler = Math.min(Math.round(w.crawler), total)
  const onDemand = Math.min(Math.round(w.onDemand), total - crawler)
  return { crawler, onDemand, used: crawler + onDemand, free: total - crawler - onDemand }
}

/** On-demand always goes first, so over 80 of 100 calls the crawler is being squeezed out. */
export const isBusy = (w: { crawler: number; onDemand: number } | null) => !!w && w.crawler + w.onDemand > 80

/** The 24 h trend rows. X ticks are the first hour, the middle one and "now" (the last point). */
export function trendRows(series: NonNullable<AdminCrawlerHost['series']>) {
  const rows = series.map((p, i) => ({
    tick: i === series.length - 1 ? 'now' : hm(p.hour),
    at: hm(p.hour),
    crawler: Math.round(p.crawler),
    onDemand: Math.round(p.onDemand),
  }))
  const first = rows[0]
  const mid = rows[Math.floor((rows.length - 1) / 2)]
  const last = rows.at(-1)
  return { rows, ticks: first && mid && last ? [first.tick, mid.tick, last.tick] : [] }
}

/** A failed action's toast line: the api answers 409 for paused / already syncing and 503 for Redis down. */
export function crawlerFailText(e: unknown, p: { code: string; status: string }): string | undefined {
  const m = e instanceof Error ? e.message : ''
  if (/\b409\b/.test(m))
    return p.status === 'paused' ? `${p.code} is paused. Resume it first.` : 'A sync is already queued.'
  if (/\b503\b/.test(m)) return 'Redis is down, so nothing was queued.'
  return undefined
}

/** Kept tile hint: "2 patches · 16.23 and 16.24" (the api sends them newest first). */
export const keptHint = (patches: string[]) =>
  patches.length === 0
    ? 'No patches yet'
    : `${patches.length} ${patches.length === 1 ? 'patch' : 'patches'} · ${[...patches].reverse().join(' and ')}`

/** "03:20 UTC" for the empty state. */
export const utcTime = (iso: string) => `${new Date(iso).toISOString().slice(11, 16)} UTC`
