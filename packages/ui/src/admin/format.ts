const GB = 'en-GB'

/** "12 Dec" */
export const dayMonth = (iso: string) => new Date(iso).toLocaleDateString(GB, { day: 'numeric', month: 'short' })
/** "12 Dec", plus the year when it isn't this one ("12 Dec 2025"). */
export const dayMonthYear = (iso: string, now = Date.now()) =>
  new Date(iso).getFullYear() === new Date(now).getFullYear()
    ? dayMonth(iso)
    : new Date(iso).toLocaleDateString(GB, { day: 'numeric', month: 'short', year: 'numeric' })
/** "Wed 9 Dec" */
export const weekdayDate = (iso: string) =>
  new Date(iso).toLocaleDateString(GB, { weekday: 'short', day: 'numeric', month: 'short' })
/** "14:06" */
export const hm = (iso: string) => new Date(iso).toLocaleTimeString(GB, { hour: '2-digit', minute: '2-digit' })
/** "12 Dec, 14:02" */
export const dayTime = (iso: string) => `${dayMonth(iso)}, ${hm(iso)}`

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
const DAY = 86_400_000

/** Whole calendar days from `iso` to `now` (0 = today). */
export const daysAgo = (iso: string, now = Date.now()) =>
  Math.round((startOfDay(new Date(now)) - startOfDay(new Date(iso))) / DAY)

/** "now", "4 min ago", "3 h ago", "yesterday", "3 days ago", "2 weeks ago", else "12 Dec". */
export function relative(iso: string, now = Date.now()): string {
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86_400 && daysAgo(iso, now) === 0) return `${Math.floor(s / 3600)} h ago`
  const d = daysAgo(iso, now)
  if (d <= 1) return d === 1 ? 'yesterday' : `${Math.floor(s / 3600)} h ago`
  if (d < 14) return `${d} days ago`
  if (d < 60) return `${Math.floor(d / 7)} weeks ago`
  return dayMonth(iso)
}

/** "Today 14:00", "Tomorrow 03:00", else "12 Dec 03:00". */
export function whenNext(iso: string, now = Date.now()): string {
  const d = -daysAgo(iso, now)
  const t = hm(iso)
  if (d === 0) return `Today ${t}`
  if (d === 1) return `Tomorrow ${t}`
  return `${dayMonth(iso)} ${t}`
}

/** Audit day heading: "Today", "Yesterday", "Mon 7 Dec" (with the year once it's another year). */
export function dayHeading(iso: string, now = Date.now()): string {
  const d = daysAgo(iso, now)
  if (d === 0) return 'Today'
  if (d === 1) return 'Yesterday'
  const sameYear = new Date(iso).getFullYear() === new Date(now).getFullYear()
  return new Date(iso).toLocaleDateString(GB, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(!sameYear && { year: 'numeric' }),
  })
}

export const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

/** "412 MB" from bytes. */
export function bytes(n: number): string {
  if (n < 1024 ** 2) return `${Math.round(n / 1024)} KB`
  if (n < 1024 ** 3) return `${Math.round(n / 1024 ** 2)} MB`
  return `${(n / 1024 ** 3).toFixed(1)} GB`
}

export const num = (n: number) => n.toLocaleString('en-US')
