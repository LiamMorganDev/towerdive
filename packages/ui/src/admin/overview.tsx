import type { AdminOverview, AdminService, ServiceStatus } from '@towerdive/shared'
import { ArrowUp, Users } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '../components/button.tsx'
import { CountUp } from '../components/count-up.tsx'
import { Panel } from '../components/panel.tsx'
import { cn } from '../lib/utils.ts'
import { AppLink, type Navigate } from '../tiers/parts.tsx'
import { useAdminApi } from './api.ts'
import { COPY } from './copy.ts'
import { crawlerHint } from './crawler-logic.ts'
import { dayMonth, dayMonthYear, dayTime, num, plural } from './format.ts'
import { SignupsChart, Spark } from './lazy-charts.tsx'
import { Chip, EmptyBlock, ErrorBlock, LiveBar, PageHead, PageSkeleton, Status, type Tone } from './parts.tsx'
import { useQuery } from './use-query.ts'

export const SERVICE_TONE: Record<ServiceStatus, Tone> = { ok: 'ok', warn: 'warn', down: 'bad', off: 'off' }
export const serviceWord = (s: ServiceStatus) => (s === 'down' ? 'Down' : undefined)

export function ServiceRows({ services }: { services: AdminService[] }) {
  return (
    <div className="px-4 py-1">
      {services.map((s) => (
        <div key={s.id} className="flex items-center gap-2.5 py-2.5 not-last:seam-b max-sm:flex-wrap">
          <span className="w-[120px] shrink-0 font-semibold">{s.name}</span>
          <Status tone={SERVICE_TONE[s.status]} word={serviceWord(s.status)} />
          <span className="min-w-0 flex-1 text-right text-12 text-fg-faint">{s.detail}</span>
        </div>
      ))}
    </div>
  )
}

export function Figure({
  label,
  value,
  hint,
  hintTitle,
  spark,
  action,
  className,
}: {
  label: string
  value: React.ReactNode
  hint: React.ReactNode
  /** The hint as plain text for the hover title (when the hint is more than a string). */
  hintTitle?: string
  spark?: React.ReactNode
  /** Right of the label (a ghost link). */
  action?: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn('min-w-0 rounded-fc bg-raised p-4 seam', className)}>
      {action ? (
        <div className="flex items-center justify-between gap-2">
          <div className="label-caps text-11 text-fg-faint">{label}</div>
          {action}
        </div>
      ) : (
        <div className="label-caps text-11 text-fg-faint">{label}</div>
      )}
      <div className="mt-2 mb-1 font-label text-30 leading-none font-bold">{value}</div>
      <div className="text-12 text-fg-faint" title={hintTitle ?? (typeof hint === 'string' ? hint : undefined)}>
        {hint}
      </div>
      {spark && <div className="mt-2">{spark}</div>}
    </div>
  )
}

const series = (xs: { date: string; count: number }[]) => xs.map((x) => ({ date: x.date, n: x.count }))

const QUEUE_KEYS = ['waiting', 'active', 'failed'] as const

/** Keys ("builds:waiting") whose count rose since the previous poll; the ↑ shows until the next one. */
function useRisenCounts(queues: AdminOverview['queues']) {
  const prev = useRef<Map<string, number> | null>(null)
  const [risen, setRisen] = useState<ReadonlySet<string>>(new Set())
  useEffect(() => {
    const now = new Map<string, number>()
    const up = new Set<string>()
    for (const q of queues)
      for (const k of QUEUE_KEYS) {
        const key = `${q.name}:${k}`
        now.set(key, q[k])
        const before = prev.current?.get(key)
        if (before !== undefined && q[k] > before) up.add(key)
      }
    prev.current = now
    setRisen(up)
  }, [queues])
  return risen
}

function Count({ n, up }: { n: number; up: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      {n}
      {up && (
        <span className="text-fg-faint">
          <ArrowUp aria-hidden="true" className="size-3" />
          <span className="sr-only">rose</span>
        </span>
      )}
    </span>
  )
}

function Board({ o, onNavigate }: { o: AdminOverview; onNavigate: Navigate }) {
  const risen = useRisenCounts(o.queues)
  const weekSignups = o.signups.slice(-7).reduce((a, d) => a + d.count, 0)
  const noSignups = o.signups.every((d) => d.count === 0)
  const peak = o.signups.reduce((b, d) => (d.count > b.count ? d : b), o.signups[0] ?? { date: '', count: 0 })
  const problem = o.health.problems[0]
  const crawl = crawlerHint(o.crawler)
  return (
    <>
      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Figure
          label="Users"
          value={<CountUp value={num(o.users.total)} ms={600} cubic />}
          hint={`+${num(o.users.newThisWeek)} this week`}
          spark={<Spark data={series(o.signups)} what="sign-ups" />}
        />
        <Figure
          label="Site"
          value={o.versions.site.replace(/^v?/, 'v')}
          hint={`Deployed ${dayTime(o.versions.deployedAt)}`}
          spark={<Spark data={series(o.releaseSeries.site)} what="site releases (total)" />}
        />
        <Figure
          label="Desktop"
          value={o.versions.desktop ? o.versions.desktop.replace(/^v?/, 'v') : 'Unknown'}
          hint={o.versions.releasedAt ? `Released ${dayMonth(o.versions.releasedAt)}` : "Couldn't read GitHub"}
          spark={<Spark data={series(o.releaseSeries.desktop)} what="desktop releases (total)" />}
        />
        <Figure
          label="Health"
          value={
            <>
              <CountUp value={String(o.health.ok)} ms={600} cubic /> / {o.health.total}
            </>
          }
          hint={
            problem
              ? o.health.problems.length > 1
                ? `${problem} +${o.health.problems.length - 1}`
                : problem
              : 'All services up'
          }
          spark={
            <Spark
              data={o.health.series.map((d) => ({ date: d.date, n: d.min }))}
              what="services OK"
              tone={o.health.problems.length ? 'warn' : 'accent'}
            />
          }
        />
        <Figure
          className="col-span-2 lg:col-span-1"
          label="Crawler"
          action={
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="-my-1.5 -mr-2 h-7 px-2 text-12 max-md:-my-3 max-md:h-11"
            >
              <AppLink href="/admin/crawler" onNavigate={onNavigate}>
                Crawler →
              </AppLink>
            </Button>
          }
          value={<CountUp value={num(o.crawler.today)} ms={600} cubic />}
          hint={
            <>
              matches today · <span className={crawl.warn ? 'text-warn' : undefined}>{crawl.main}</span>
              {crawl.tail}
            </>
          }
          hintTitle={`matches today · ${crawl.main}${crawl.tail}`}
          spark={
            <Spark
              data={o.crawler.perDay.map((d) => ({ date: d.date, n: d.count }))}
              what="crawled matches"
              tone={o.crawler.needsYou > 0 ? 'warn' : 'accent'}
            />
          }
        />
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Panel title="Sign-ups · 30 days" aside={plural(o.users.total, 'user')}>
          <div className="p-4">
            {noSignups ? (
              <p className="py-12 text-center text-14 text-fg-sub">{COPY.overview.empty}</p>
            ) : (
              <>
                <SignupsChart data={o.signups} />
                <p className="mt-2 text-12 text-fg-faint">
                  {plural(weekSignups, 'sign-up')} in the last 7 days; busiest day {dayMonth(`${peak.date}T12:00:00`)}{' '}
                  with {num(peak.count)}.
                </p>
              </>
            )}
          </div>
        </Panel>
        <Panel
          title="Health"
          aside={
            <Button asChild variant="ghost" size="sm">
              <AppLink href="/admin/system" onNavigate={onNavigate}>
                System →
              </AppLink>
            </Button>
          }
        >
          <ServiceRows services={o.services} />
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Queues">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[13.5px]">
              <thead>
                <tr className="bg-raised-2">
                  {['Queue', 'Waiting', 'Active', 'Failed'].map((h) => (
                    <th
                      key={h}
                      scope="col"
                      className="px-3 py-2.5 text-left label-caps text-11 whitespace-nowrap text-fg-faint"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {o.queues.map((q) => (
                  <tr key={q.name} className="not-last:seam-b">
                    <th scope="row" className="px-3 py-2.5 text-left font-bold">
                      {q.name}
                    </th>
                    <td className="px-3 py-2.5">
                      <Count n={q.waiting} up={risen.has(`${q.name}:waiting`)} />
                    </td>
                    <td className="px-3 py-2.5">
                      <Count n={q.active} up={risen.has(`${q.name}:active`)} />
                    </td>
                    <td className="px-3 py-2.5">
                      {q.failed ? (
                        <Status tone="bad" word={String(q.failed)} />
                      ) : (
                        <span className="text-fg-faint">0</span>
                      )}
                      {risen.has(`${q.name}:failed`) && (
                        <span className="ml-1 text-fg-faint">
                          <ArrowUp aria-hidden="true" className="inline size-3" />
                          <span className="sr-only">rose</span>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title="Newest releases">
          <div className="px-4 py-1">
            {o.newestReleases.map((r) => (
              <div key={r.tag} className="flex items-center gap-2.5 py-2.5 not-last:seam-b">
                <Chip accent={r.surface === 'site'}>{r.surface === 'site' ? 'Site' : 'Desktop'}</Chip>
                <b className="font-label text-17">{r.version.replace(/^v?/, 'v')}</b>
                <span className="min-w-0 flex-1 truncate text-fg-sub">
                  {r.bullets.map((b) => b.lead.replace(/[.:]$/, '')).join(', ')}
                </span>
                <span className="text-12 text-fg-faint">{dayMonthYear(r.date)}</span>
              </div>
            ))}
            {o.newestReleases.length === 0 && <p className="py-3 text-14 text-fg-sub">{COPY.releases.empty}</p>}
            <Button asChild variant="ghost" size="sm" className="my-2 -ml-3">
              <AppLink href="/admin/releases" onNavigate={onNavigate}>
                All releases →
              </AppLink>
            </Button>
          </div>
        </Panel>
      </div>
    </>
  )
}

/** Overview (decision 3, "Live ops board"): polls every 5 s; the Health list comes in the same response. */
export function OverviewView({ onNavigate }: { onNavigate: Navigate }) {
  const api = useAdminApi()
  const q = useQuery('overview', () => api.overview(), 5000)
  if (q.loading && !q.data)
    return (
      <>
        <PageHead title="Overview" />
        <PageSkeleton label="Loading the overview" />
      </>
    )
  if (!q.data)
    return (
      <>
        <PageHead title="Overview" />
        <ErrorBlock copy={COPY.overview.error} onRetry={q.refetch} />
      </>
    )
  // Whole-page empty state (mock): a site nobody has signed up to yet.
  if (q.data.users.total === 0)
    return (
      <>
        <PageHead title="Overview" />
        <EmptyBlock icon={<Users />} copy={COPY.overview.empty} />
      </>
    )
  return (
    <>
      <PageHead title="Overview" />
      <LiveBar at={q.at} paused={q.paused} onPause={q.setPaused} />
      <Board o={q.data} onNavigate={onNavigate} />
    </>
  )
}
