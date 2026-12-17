import {
  type AdminCrawler,
  type AdminCrawlerHost,
  type AdminCrawlerPlatform,
  CRAWL_PLATFORM_INFO,
  type CrawlerAction,
  type RegionalHost,
} from '@towerdive/shared'
import { ChevronRight, Ellipsis, Pause, Play, Radar, RefreshCw, TriangleAlert, X } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { Fragment, type KeyboardEvent, useEffect, useRef, useState } from 'react'
import { Button } from '../components/button.tsx'
import { Panel } from '../components/panel.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { TIER_COLOUR } from '../lib/tier-colour.ts'
import { cn } from '../lib/utils.ts'
import { useAdminApi } from './api.ts'
import { COPY } from './copy.ts'
import {
  age,
  ago,
  compact,
  crawlerFailText,
  errorTone,
  HOST_LABEL,
  isBusy,
  keptHint,
  pct,
  pickHost,
  ringArcs,
  sum,
  syncStamp,
  TIERS,
  utcTime,
} from './crawler-logic.ts'
import { hm, num, plural, whenNext } from './format.ts'
import { RiotTrendChart } from './lazy-charts.tsx'
import { Figure } from './overview.tsx'
import { ConfirmDialog, EmptyBlock, ErrorBlock, LiveBar, PageHead, Status, useAction } from './parts.tsx'
import { adminMenuContent, adminMenuItem } from './squad-dialogs.tsx'
import { useQuery } from './use-query.ts'

type Pending = { p: AdminCrawlerPlatform; action: CrawlerAction }

const th = 'px-3 py-2.5 text-left label-caps text-11 whitespace-nowrap text-fg-faint'
const td = 'px-3 py-2.5'
const lower = (s: string) => s.replace(/^./, (c) => c.toLowerCase())

// ─── Small parts ───

function PlatformStatus({ p }: { p: AdminCrawlerPlatform }) {
  if (p.status === 'paused')
    return (
      <span className="inline-flex items-center gap-1.5 text-13 font-semibold whitespace-nowrap text-fg-faint">
        <Pause aria-hidden="true" className="size-4 shrink-0" />
        Paused
      </span>
    )
  return (
    <span title={p.warn ?? undefined}>
      <Status tone={p.status === 'needs-you' ? 'warn' : 'ok'} />
    </span>
  )
}

/** Errors in 24 h: 0 faint, 1 to 5 a warn triangle, over 5 a loss cross (icon + number, never colour alone). */
function ErrorCount({ n }: { n: number | null }) {
  if (n == null) return <span className="text-fg-faint">–</span>
  const tone = errorTone(n)
  if (tone === 'none') return <span className="text-fg-faint">0</span>
  const Icon = tone === 'bad' ? X : TriangleAlert
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-13 font-semibold',
        tone === 'bad' ? 'text-loss' : 'text-warn',
      )}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {n}
    </span>
  )
}

/** Pool by tier as a stacked bar in the tier colours; the label names every tier. */
function PoolBar({ pool, className }: { pool: AdminCrawlerPlatform['pool']; className?: string }) {
  const total = sum(pool)
  return (
    <span
      role="img"
      aria-label={TIERS.map((t, i) => `${t.name} ${num(pool[i] ?? 0)}`).join(', ')}
      className={cn('flex h-2 w-[110px] shrink-0 gap-px overflow-hidden rounded-[3px] bg-seam', className)}
    >
      {TIERS.map(
        (t, i) =>
          total > 0 && (
            <i
              key={t.key}
              className="block h-full min-w-0.5"
              style={{
                width: `${total ? Math.max(((pool[i] ?? 0) / total) * 100, 1.5) : 0}%`,
                background: TIER_COLOUR[t.key],
              }}
            />
          ),
      )}
    </span>
  )
}

const caps = 'label-caps text-11 text-fg-faint'

// ─── ⋯ menu ───

function PlatformMenu({
  p,
  disabled,
  onPick,
}: {
  p: AdminCrawlerPlatform
  disabled: boolean
  onPick: (a: CrawlerAction, trigger: HTMLElement | null) => void
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  const paused = p.status === 'paused'
  const failed = p.failedJobs ?? 0
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button
          ref={trigger}
          disabled={disabled}
          variant="outline"
          size="sm"
          aria-label={`Actions for ${p.code}`}
          className="size-8 px-0 max-md:size-11"
        >
          <Ellipsis aria-hidden="true" />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={4} className={cn(adminMenuContent, 'min-w-[230px]')}>
          <DropdownMenu.Item
            className={adminMenuItem}
            onSelect={() => onPick(paused ? 'resume' : 'pause', trigger.current)}
          >
            {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
            <span>
              {paused ? 'Resume' : 'Pause'} crawling <code className="font-mono text-13">{p.code}</code>
            </span>
          </DropdownMenu.Item>
          <DropdownMenu.Item className={adminMenuItem} onSelect={() => onPick('sync', trigger.current)}>
            <RefreshCw aria-hidden="true" />
            Sync ladder now
          </DropdownMenu.Item>
          <DropdownMenu.Item
            className={adminMenuItem}
            disabled={failed === 0}
            onSelect={() => onPick('retry-failed', trigger.current)}
          >
            <RefreshCw aria-hidden="true" />
            Retry failed ({failed})
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

const CONFIRM: Record<CrawlerAction, (p: AdminCrawlerPlatform) => { title: string; body: string; confirm: string }> = {
  pause: (p) => ({
    title: `Pause crawling ${p.code}?`,
    body: `Sampling and the ladder sync skip ${p.name} until you resume it. Stored matches stay.`,
    confirm: 'Pause crawling',
  }),
  resume: (p) => ({
    title: `Resume crawling ${p.code}?`,
    body: `Sampling and the ladder sync pick ${p.name} up again.`,
    confirm: 'Resume crawling',
  }),
  sync: (p) => ({
    title: `Sync the ${p.code} ladder now?`,
    body: 'Adds one ladder sync; the worker picks it up straight away.',
    confirm: 'Sync ladder',
  }),
  'retry-failed': (p) => ({
    title: `Retry ${plural(p.failedJobs ?? 0, 'failed job')}?`,
    body: `Moves them back to waiting on the ${p.code} crawl queue.`,
    confirm: 'Retry failed',
  }),
}

const OK_TOAST: Record<CrawlerAction, (code: string, count: number) => string> = {
  pause: (c) => `Paused crawling ${c}`,
  resume: (c) => `Resumed crawling ${c}`,
  sync: (c) => `Started a ${c} ladder sync`,
  'retry-failed': (c, n) => `Retried ${plural(n, 'failed job')} on ${c}`,
}
const FAIL_TOAST: Record<CrawlerAction, string> = {
  pause: "Couldn't pause",
  resume: "Couldn't resume",
  sync: "Couldn't sync",
  'retry-failed': "Couldn't retry",
}

// ─── Expanded row ───

function Detail({ p, now }: { p: AdminCrawlerPlatform; now: number }) {
  const sched = [
    p.lastSyncAt
      ? `Ladder synced ${syncStamp(p.lastSyncAt, now, false)} (${ago(p.lastSyncAt, now)}).`
      : 'No ladder sync yet.',
    p.retryAt
      ? `Retry ${lower(whenNext(p.retryAt, now))}.`
      : p.nextSyncAt
        ? `Next sync ${lower(whenNext(p.nextSyncAt, now))}.`
        : null,
  ]
    .filter(Boolean)
    .join(' ')
  const queue = p.queue ? `Queue: ${p.queue.waiting} waiting, ${p.queue.active} active.` : null
  return (
    <div className="grid gap-4 min-[900px]:grid-cols-[1.1fr_1fr]">
      <div>
        <div className={cn(caps, 'mb-1.5')}>Pool by tier</div>
        <table className="w-full border-collapse text-13">
          <thead>
            <tr>
              <th scope="col" className={cn(th, 'px-2 pt-0 pb-1.5')}>
                Tier
              </th>
              {['Players', 'Crawled today', 'Oldest crawl'].map((h) => (
                <th key={h} scope="col" className={cn(th, 'px-2 pt-0 pb-1.5 text-right max-sm:whitespace-normal')}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {TIERS.map((t, i) => (
              <tr key={t.key} className="not-first:seam-t">
                <th scope="row" className="px-2 py-1.5 text-left font-semibold whitespace-nowrap">
                  <span
                    aria-hidden="true"
                    className="mr-1.5 inline-block size-2 rounded-[2px]"
                    style={{ background: TIER_COLOUR[t.key] }}
                  />
                  {t.name}
                </th>
                <td className="px-2 py-1.5 text-right">{num(p.pool[i] ?? 0)}</td>
                <td className="px-2 py-1.5 text-right">{num(p.crawledToday[i] ?? 0)}</td>
                <td className="px-2 py-1.5 text-right text-fg-faint">{age(p.oldestCrawledAt[i] ?? null, now)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <div className={cn(caps, 'mb-1.5')}>Schedule</div>
        <p className="mb-3 text-13">
          {sched}
          {queue && <span className="whitespace-nowrap"> {queue}</span>}
        </p>
        <div className={cn(caps, 'mb-0.5')}>Errors · last 24 h</div>
        {p.errors.length > 0 ? (
          <ul className="text-13">
            {p.errors.map((e) => (
              <li key={`${e.at}-${e.message}`} className="flex gap-2.5 py-[7px] not-first:seam-t">
                <time dateTime={e.at} className="w-10 flex-none text-fg-faint">
                  {hm(e.at)}
                </time>
                <span className="min-w-0 break-words">
                  {e.message}
                  {e.count > 1 && <span className="text-fg-faint"> ×{e.count}</span>}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-13 text-fg-faint">
            {p.errors24h == null ? "Can't read errors while Redis is down." : 'None. Clean run.'}
          </p>
        )}
      </div>
    </div>
  )
}

// ─── Platforms panel ───

function PlatformName({
  p,
  open,
  onToggle,
  detailId,
}: {
  p: AdminCrawlerPlatform
  open: boolean
  onToggle: () => void
  detailId: string
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={open ? detailId : undefined}
      onClick={onToggle}
      className="inline-flex max-w-full min-w-0 cursor-pointer items-center gap-2 rounded-[3px] text-left font-bold max-md:min-h-11"
    >
      <ChevronRight
        aria-hidden="true"
        className={cn(
          'size-4 shrink-0 text-fg-faint transition-transform duration-150 motion-reduce:transition-none',
          open && 'rotate-90',
        )}
      />
      <span className="min-w-0">
        {p.code}
        <small className="block text-12 font-normal text-fg-faint">{p.name}</small>
      </span>
    </button>
  )
}

function Table({
  rows,
  open,
  setOpen,
  now,
  menu,
}: {
  rows: AdminCrawlerPlatform[]
  open: string | null
  setOpen: (code: string | null) => void
  now: number
  menu: (p: AdminCrawlerPlatform) => React.ReactNode
}) {
  return (
    <div className="overflow-x-auto max-md:hidden">
      <table className="w-full min-w-[860px] border-collapse text-[13.5px]">
        <thead className="bg-raised-2">
          <tr>
            <th scope="col" className={th}>
              Platform
            </th>
            <th scope="col" className={th}>
              Status
            </th>
            <th scope="col" className={cn(th, 'text-right')}>
              Today
            </th>
            <th scope="col" className={cn(th, 'text-right')}>
              Kept
            </th>
            <th scope="col" className={th}>
              Pool by tier
            </th>
            <th scope="col" className={th}>
              Ladder sync
            </th>
            <th scope="col" className={cn(th, 'text-right')}>
              Queue
            </th>
            <th scope="col" className={cn(th, 'text-right')}>
              Errors 24 h
            </th>
            <th scope="col" className={th}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => {
            const isOpen = open === p.code
            const detailId = `crawler-detail-${p.code}`
            return (
              <Fragment key={p.code}>
                <tr className="not-last:seam-b">
                  <th scope="row" className={cn(td, 'text-left')}>
                    <PlatformName
                      p={p}
                      open={isOpen}
                      detailId={detailId}
                      onToggle={() => setOpen(isOpen ? null : p.code)}
                    />
                  </th>
                  <td className={td}>
                    <PlatformStatus p={p} />
                  </td>
                  <td className={cn(td, 'text-right whitespace-nowrap')}>{num(p.today)}</td>
                  <td className={cn(td, 'text-right whitespace-nowrap')}>{compact(p.kept)}</td>
                  <td className={td}>
                    <span className="flex items-center gap-2 whitespace-nowrap">
                      <PoolBar pool={p.pool} />
                      <span>{compact(sum(p.pool))}</span>
                    </span>
                  </td>
                  <td className={cn(td, 'whitespace-nowrap', p.status !== 'needs-you' && 'text-fg-sub')}>
                    {p.lastSyncAt ? (
                      <>
                        {syncStamp(p.lastSyncAt, now)}
                        <div className="text-12 text-fg-faint">{ago(p.lastSyncAt, now)}</div>
                      </>
                    ) : (
                      <span className="text-fg-faint">Never</span>
                    )}
                  </td>
                  <td className={cn(td, 'text-right whitespace-nowrap')}>
                    {p.queue ? num(p.queue.waiting + p.queue.active) : <span className="text-fg-faint">–</span>}
                  </td>
                  <td className={cn(td, 'text-right whitespace-nowrap')}>
                    <ErrorCount n={p.errors24h} />
                  </td>
                  <td className={cn(td, 'text-right')}>{menu(p)}</td>
                </tr>
                {isOpen && (
                  <tr id={detailId} className="not-last:seam-b">
                    <td colSpan={9} className="bg-raised-2 px-4 py-3.5">
                      <Detail p={p} now={now} />
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** Phone: two-line rows. Line 1 code + name with status and a 44px ⋯ at the right; line 2 the numbers. */
function Rows({
  rows,
  open,
  setOpen,
  now,
  menu,
}: {
  rows: AdminCrawlerPlatform[]
  open: string | null
  setOpen: (code: string | null) => void
  now: number
  menu: (p: AdminCrawlerPlatform) => React.ReactNode
}) {
  return (
    <ul className="md:hidden">
      {rows.map((p) => {
        const isOpen = open === p.code
        const detailId = `crawler-detail-m-${p.code}`
        return (
          <li key={p.code} className="not-last:seam-b">
            <div className="flex items-start gap-6 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={isOpen ? detailId : undefined}
                  onClick={() => setOpen(isOpen ? null : p.code)}
                  className="inline-flex max-w-full cursor-pointer items-center gap-2 rounded-[3px] text-left font-bold"
                >
                  <ChevronRight
                    aria-hidden="true"
                    className={cn(
                      'size-4 shrink-0 text-fg-faint transition-transform duration-150 motion-reduce:transition-none',
                      isOpen && 'rotate-90',
                    )}
                  />
                  <span className="min-w-0">
                    {p.code} <span className="font-normal text-fg-faint">{p.name}</span>
                  </span>
                </button>
                <div className="mt-[3px] flex flex-wrap gap-x-3 gap-y-0.5 text-12 text-fg-faint">
                  <span className="whitespace-nowrap">
                    <b className="font-semibold text-fg">{num(p.today)}</b> today
                  </span>
                  <span className="whitespace-nowrap">{compact(p.kept)} kept</span>
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <PoolBar pool={p.pool} className="w-16" />
                    {compact(sum(p.pool))} pool
                  </span>
                  {p.errors24h != null && p.errors24h > 0 && (
                    <span className="whitespace-nowrap">{plural(p.errors24h, 'error')}</span>
                  )}
                  <span className="whitespace-nowrap">sync {p.lastSyncAt ? ago(p.lastSyncAt, now) : 'never'}</span>
                </div>
              </div>
              <div className="flex min-w-[81px] shrink-0 flex-col items-end gap-1.5">
                <PlatformStatus p={p} />
                {menu(p)}
              </div>
            </div>
            {isOpen && (
              <div id={detailId} className="bg-raised-2 px-4 py-3.5">
                <Detail p={p} now={now} />
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function HostTabs({
  hosts,
  platforms,
  active,
  onPick,
}: {
  hosts: AdminCrawlerHost[]
  platforms: AdminCrawlerPlatform[]
  active: RegionalHost
  onPick: (h: RegionalHost) => void
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const onKey = (e: KeyboardEvent) => {
    const i = hosts.findIndex((h) => h.id === active)
    const next =
      e.key === 'ArrowRight'
        ? (i + 1) % hosts.length
        : e.key === 'ArrowLeft'
          ? (i - 1 + hosts.length) % hosts.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? hosts.length - 1
              : -1
    const h = hosts[next]
    if (!h) return
    e.preventDefault()
    onPick(h.id)
    refs.current[next]?.focus()
  }
  return (
    <div className="px-4 pt-3">
      <div
        role="tablist"
        aria-label="Regional host"
        onKeyDown={onKey}
        className="inline-flex gap-0.5 rounded-fc bg-ground p-0.5 seam max-md:grid max-md:w-full max-md:grid-cols-4"
      >
        {hosts.map((h, i) => {
          const on = h.id === active
          const warn = platforms.some((p) => p.host === h.id && p.status === 'needs-you')
          return (
            <button
              key={h.id}
              ref={(el) => {
                refs.current[i] = el
              }}
              type="button"
              role="tab"
              id={`crawler-tab-${h.id}`}
              aria-selected={on}
              aria-controls="crawler-hostpanel"
              tabIndex={on ? 0 : -1}
              onClick={() => onPick(h.id)}
              className={cn(
                'inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-fc px-2.5 label-caps text-11 transition-colors duration-150 motion-reduce:transition-none max-md:h-10 max-md:gap-1 max-md:px-1',
                on ? 'bg-seam text-fg' : 'text-fg-sub hover:text-fg',
              )}
            >
              {HOST_LABEL[h.id]}
              <em className="font-normal tracking-normal text-fg-faint not-italic normal-case">{h.platforms.length}</em>
              {warn && (
                <span className="inline-flex text-warn">
                  <TriangleAlert aria-hidden="true" className="size-4 max-md:size-3.5" />
                  <span className="sr-only">needs you</span>
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function PlatformsPanel({
  c,
  active,
  onHost,
  now,
  menu,
}: {
  c: AdminCrawler
  active: RegionalHost
  onHost: (h: RegionalHost) => void
  now: number
  menu: (p: AdminCrawlerPlatform) => React.ReactNode
}) {
  const [open, setOpen] = useState<string | null>(null)
  // Switching host closes the open row (and any menu with it).
  // biome-ignore lint/correctness/useExhaustiveDependencies: the host is the trigger
  useEffect(() => setOpen(null), [active])
  const rows = c.platforms.filter((p) => p.host === active)
  return (
    <Panel
      title="Platforms"
      aside={
        <span className="flex flex-wrap justify-end gap-x-3.5 gap-y-1 max-md:justify-start">
          {TIERS.map((t) => (
            <span key={t.key} className="inline-flex items-center">
              <i
                aria-hidden="true"
                className="mr-1.5 inline-block size-2 rounded-[2px]"
                style={{ background: TIER_COLOUR[t.key] }}
              />
              {t.name}
            </span>
          ))}
        </span>
      }
    >
      {!c.meta.redisOk && (
        <p className="px-4 pt-3 text-13 text-fg-sub">
          Redis is down, so queues, errors and call counts can't be read and the actions are off. They come back by
          themselves once it is up.
        </p>
      )}
      <HostTabs hosts={c.hosts} platforms={c.platforms} active={active} onPick={onHost} />
      <div id="crawler-hostpanel" role="tabpanel" aria-labelledby={`crawler-tab-${active}`} className="mt-3">
        <Table rows={rows} open={open} setOpen={setOpen} now={now} menu={menu} />
        <Rows rows={rows} open={open} setOpen={setOpen} now={now} menu={menu} />
      </div>
    </Panel>
  )
}

// ─── Riot budget ───

const RING_R = 40
const RING = 2 * Math.PI * RING_R

function Arc({ from, len, colour }: { from: number; len: number; colour: string }) {
  if (len <= 0) return null
  return (
    <circle
      cx="50"
      cy="50"
      r={RING_R}
      fill="none"
      stroke={colour}
      strokeWidth="10"
      strokeDasharray={`${(len / 100) * RING} ${RING}`}
      strokeDashoffset={-(from / 100) * RING}
      transform="rotate(-90 50 50)"
    />
  )
}

function Gauge({ host, cap }: { host: AdminCrawlerHost; cap: number }) {
  const w = host.window
  const a = w ? ringArcs(w) : null
  const label = HOST_LABEL[host.id]
  const t = (cap / 100) * 2 * Math.PI
  const tick = (r: number) => ({ x: 50 + r * Math.sin(t), y: 50 - r * Math.cos(t) })
  const in_ = tick(34)
  const out = tick(46)
  return (
    <div className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-3.5">
      <svg
        viewBox="0 0 100 100"
        role="img"
        aria-label={
          a
            ? `${label} now: crawler ${a.crawler}, on-demand ${a.onDemand}, free ${a.free} of 100 calls per 2 min`
            : `${label} now: no reading while Redis is down`
        }
        className="size-24"
      >
        <circle cx="50" cy="50" r={RING_R} fill="none" stroke="var(--color-seam)" strokeWidth="10" />
        {a && <Arc from={0} len={a.crawler} colour="var(--color-accent)" />}
        {a && <Arc from={a.crawler} len={a.onDemand} colour="var(--color-fg-sub)" />}
        <line
          x1={in_.x}
          y1={in_.y}
          x2={out.x}
          y2={out.y}
          stroke="var(--color-fg)"
          strokeWidth="2"
          strokeDasharray="2 2"
        />
        <text x="50" y="52" textAnchor="middle" className="fill-fg font-label font-bold" style={{ fontSize: 22 }}>
          {a ? a.used : '–'}
        </text>
        <text x="50" y="65" textAnchor="middle" className="fill-fg-faint" style={{ fontSize: 9 }}>
          of 100
        </text>
      </svg>
      <div>
        <b className="font-bold">{label}</b>
        <div className="text-12 text-fg-faint">{host.platforms.join(' · ')}</div>
        <div className="mt-1.5 grid gap-0.5 text-12 text-fg-faint">
          <span>
            <i aria-hidden="true" className="mr-1.5 inline-block size-2 rounded-[2px] bg-accent" />
            Crawler <b className="font-semibold text-fg">{a ? a.crawler : '–'}</b>
          </span>
          <span>
            <i aria-hidden="true" className="mr-1.5 inline-block size-2 rounded-[2px] bg-fg-sub" />
            On-demand <b className="font-semibold text-fg">{a ? a.onDemand : '–'}</b>
          </span>
          <span>
            Free <b className="font-semibold text-fg">{a ? a.free : '–'}</b>
          </span>
        </div>
      </div>
    </div>
  )
}

function trendSummary(host: AdminCrawlerHost, series: NonNullable<AdminCrawlerHost['series']>) {
  const range = (k: 'crawler' | 'onDemand') => {
    const v = series.map((p) => Math.round(p[k]))
    return `${Math.min(...v)} to ${Math.max(...v)}`
  }
  return `${HOST_LABEL[host.id]}, last 24 h: crawler ${range('crawler')}, on-demand ${range('onDemand')} calls per 2 min.`
}

function BudgetPanel({ c }: { c: AdminCrawler }) {
  const cap = c.meta.cap.crawler
  const busy = c.hosts.filter((h) => isBusy(h.window))
  const names = busy.map((h) => HOST_LABEL[h.id])
  const busyText =
    names.length === 0
      ? ''
      : ` ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)} are` : `${names[0]} is`} busy, so the crawler is yielding there.`
  return (
    <Panel
      title="Riot budget · per host"
      aside={
        <>
          Calls per 2 min · crawler cap {cap}{' '}
          <span aria-hidden="true" className="inline-block w-2.5 border-t-2 border-dashed border-fg align-[3px]" />
        </>
      }
    >
      <div className="grid min-[700px]:grid-cols-2 xl:grid-cols-4 -mt-(--seam) -ml-(--seam)">
        {c.hosts.map((h) => (
          <div key={h.id} className="min-w-0 px-4 py-3.5 seam-t seam-l">
            <Gauge host={h} cap={cap} />
            <div className={cn(caps, 'mt-2.5 mb-0.5')}>Last 24 h</div>
            {h.series ? (
              <>
                <RiotTrendChart series={h.series} />
                <p className="sr-only">{trendSummary(h, h.series)}</p>
              </>
            ) : (
              <p className="py-6 text-12 text-fg-faint">No 24 h trend while Redis is down.</p>
            )}
          </div>
        ))}
      </div>
      <p className="mt-2 px-4 pb-3.5 text-12 text-fg-faint">
        On-demand (profiles, live game) always goes first; the crawler gets what's left, up to {cap}.{busyText} Trend:
        hourly averages from per-host counts stored every 5 min.
      </p>
    </Panel>
  )
}

// ─── Coverage ───

const REGION_LABEL = { GLOBAL: 'Global', EUW: 'EUW', EUNE: 'EUNE', KR: 'KR', NA: 'NA' } as const

function CoveragePanel({ c }: { c: AdminCrawler }) {
  const group = (label: string, unit: string, key: 'builds' | 'matchups') => (
    <div className="px-4 py-3 not-first:seam-t">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <b className="font-bold">{label}</b>
        <span className="text-12 text-fg-faint">{unit} with 200+ crawled games</span>
      </div>
      {c.coverage.map((r) => {
        const [primary, total] = r[key]
        const p = pct(primary, total)
        return (
          <div key={r.region} className="grid grid-cols-[64px_minmax(0,1fr)_92px] items-center gap-2.5 py-1 text-13">
            <span>{REGION_LABEL[r.region]}</span>
            <span aria-hidden="true" className="h-2 overflow-hidden rounded-[3px] bg-seam">
              <i className="block h-full bg-accent" style={{ width: `${p}%` }} />
            </span>
            <span className="text-right whitespace-nowrap">
              <b className="font-semibold">{p}%</b>{' '}
              <span className="text-fg-faint">
                {compact(primary)}/{compact(total)}
              </span>
            </span>
          </div>
        )
      })}
    </div>
  )
  return (
    <Panel
      title="Coverage · crawler primary"
      aside={`${c.meta.currentPatch ? `Patch ${c.meta.currentPatch}` : 'No patch yet'} · Emerald+`}
    >
      {group('Builds + tier list', 'champion + role', 'builds')}
      {group('Matchups', 'pairings', 'matchups')}
    </Panel>
  )
}

// ─── Page ───

function Skeletons() {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">Loading the crawler stats</span>
      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[104px] rounded-fc" />
        ))}
      </div>
      <Panel title="Platforms">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="flex gap-4 px-4 py-3 seam-t">
            <Skeleton className="h-3.5 w-[90px]" />
            <Skeleton className="h-3.5 w-[60px]" />
            <Skeleton className="h-3.5 flex-1" />
          </div>
        ))}
      </Panel>
    </div>
  )
}

function Tiles({ c }: { c: AdminCrawler }) {
  const global = c.coverage.find((r) => r.region === 'GLOBAL')
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <Figure
        label="Matches today"
        value={num(sum(c.platforms.map((p) => p.today)))}
        hint={`${plural(c.meta.platforms, 'platform')} · since 00:00 UTC`}
      />
      <Figure label="Kept" value={num(sum(c.platforms.map((p) => p.kept)))} hint={keptHint(c.meta.patches)} />
      <Figure
        label="Players in pool"
        value={compact(sum(c.platforms.map((p) => sum(p.pool))))}
        hint="Emerald IV to Challenger"
      />
      <Figure
        label="Crawler primary"
        value={global ? `${pct(...global.builds)}%` : '–'}
        hint="of champion + role, Global"
      />
    </div>
  )
}

/** Crawler (spec 2026-12-17): live crawl stats per platform and host, the Riot budget and what the crawler covers. */
export function CrawlerView({
  host,
  onHost,
}: {
  /** The `?host=` tab. */
  host: string | undefined
  onHost: (h: RegionalHost) => void
}) {
  const api = useAdminApi()
  const q = useQuery('crawler', () => api.crawler(), 5000)
  const act = useAction()
  const [pending, setPending] = useState<Pending | null>(null)
  const opener = useRef<HTMLElement | null>(null)
  const c = q.data
  const head = (
    <PageHead
      title="Crawler"
      aside={`Riot match-v5 · Emerald+ · ${plural(c?.meta.platforms ?? Object.keys(CRAWL_PLATFORM_INFO).length, 'platform')}`}
    />
  )
  if (q.loading && !c)
    return (
      <>
        {head}
        <LiveBar at={q.at} paused={q.paused} onPause={q.setPaused} />
        <Skeletons />
      </>
    )
  if (!c)
    return (
      <>
        {head}
        <LiveBar at={q.at} paused={q.paused} onPause={q.setPaused} />
        <ErrorBlock copy={COPY.crawler.error} onRetry={q.refetch} />
      </>
    )
  const first = c.meta.firstSync
  if (first)
    return (
      <>
        {head}
        <LiveBar at={q.at} paused={q.paused} onPause={q.setPaused} />
        <EmptyBlock
          icon={<Radar />}
          title="Nobody's been scouted yet"
          copy={`The first ladder sync runs at ${utcTime(first.at)} (${first.platform}), then one platform every 20 minutes. Matches start landing a few minutes after.`}
        />
      </>
    )
  const active = pickHost(host, c)
  const now = Date.now()
  const text = pending && CONFIRM[pending.action](pending.p)
  const menu = (p: AdminCrawlerPlatform) => (
    <PlatformMenu
      p={p}
      disabled={!c.meta.redisOk}
      onPick={(action, t) => {
        opener.current = t
        setPending({ p, action })
      }}
    />
  )
  return (
    <>
      {head}
      <LiveBar at={q.at} paused={q.paused} onPause={q.setPaused} />
      {q.error != null && (
        <p role="alert" className="mb-3 text-13 text-loss">
          {COPY.crawler.error}
        </p>
      )}
      <div className="grid gap-4 lg:gap-5">
        <Tiles c={c} />
        {active && <PlatformsPanel c={c} active={active} onHost={onHost} now={now} menu={menu} />}
        <BudgetPanel c={c} />
        <CoveragePanel c={c} />
      </div>
      <ConfirmDialog
        open={!!pending}
        onClose={() => setPending(null)}
        title={text?.title ?? ''}
        description={text?.body}
        confirm={text?.confirm ?? ''}
        busyLabel="Working…"
        returnFocus={opener}
        busy={act.busy === 'crawler'}
        onConfirm={async () => {
          if (!pending) return
          const { p, action } = pending
          const r = await act.run(
            'crawler',
            () =>
              api.crawlerAction(p.code, action).catch((e: unknown) => {
                const why = crawlerFailText(e, p)
                throw why ? new Error(why) : e
              }),
            { ok: (v) => OK_TOAST[action](p.code, v.count), fail: `${FAIL_TOAST[action]} ${p.code}`, meta: 'Logged' },
          )
          if (r.ok) {
            setPending(null)
            q.refetch()
          }
        }}
      />
    </>
  )
}
