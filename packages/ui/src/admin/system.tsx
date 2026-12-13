import type { AdminQueue, AdminQueueName, AdminSystem } from '@towerdive/shared'
import { Ellipsis, Play, RefreshCw, Trash2 } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { useRef, useState } from 'react'
import { Button } from '../components/button.tsx'
import { Panel } from '../components/panel.tsx'
import { cn } from '../lib/utils.ts'
import { useAdminApi } from './api.ts'
import { COPY } from './copy.ts'
import { bytes, hm, num, plural, relative, whenNext } from './format.ts'
import { ThroughputChart } from './lazy-charts.tsx'
import { ServiceRows } from './overview.tsx'
import { ConfirmDialog, ErrorBlock, LiveBar, PageHead, PageSkeleton, Status, useAction } from './parts.tsx'
import { useQuery } from './use-query.ts'

type QAction = 'run' | 'retry-failed' | 'clear-failed'
type Pending = { q: AdminQueue; action: QAction }

const menuContent =
  'z-50 min-w-[220px] rounded-fc bg-raised-2 p-1.5 seam data-[state=open]:animate-[fc-fade-in_150ms_ease-out]'
const menuItem =
  'flex h-[38px] max-md:h-11 cursor-pointer items-center gap-2 rounded-[4px] px-2.5 outline-none data-[disabled]:cursor-default data-[disabled]:text-fg-faint data-[highlighted]:bg-raised [&_svg]:size-4 [&_svg]:shrink-0'

function QueueMenu({
  q,
  onPick,
  disabled,
}: {
  q: AdminQueue
  onPick: (a: QAction, trigger: HTMLElement | null) => void
  disabled: boolean
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button
          ref={trigger}
          disabled={disabled}
          variant="outline"
          size="sm"
          aria-label={`Actions for the ${q.name} queue`}
          className="max-md:size-11 max-md:px-0"
        >
          <Ellipsis aria-hidden="true" />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={4} className={menuContent}>
          {q.canRun && (
            <DropdownMenu.Item className={menuItem} onSelect={() => onPick('run', trigger.current)}>
              <Play aria-hidden="true" />
              Run now
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Item
            className={menuItem}
            disabled={q.failed === 0}
            onSelect={() => onPick('retry-failed', trigger.current)}
          >
            <RefreshCw aria-hidden="true" />
            Retry failed ({q.failed})
          </DropdownMenu.Item>
          <DropdownMenu.Item
            className={menuItem}
            disabled={q.failed === 0}
            onSelect={() => onPick('clear-failed', trigger.current)}
          >
            <Trash2 aria-hidden="true" />
            Clear failed
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

const CONFIRM: Record<QAction, (q: AdminQueue) => { title: string; body: string; confirm: string; danger?: boolean }> =
  {
    run: (q) => ({
      title: `Run ${q.name} now?`,
      body: 'Adds one job; the worker picks it up straight away.',
      confirm: 'Run now',
    }),
    'retry-failed': (q) => ({
      title: `Retry ${plural(q.failed, 'failed job')}?`,
      body: `Moves them back to waiting on the ${q.name} queue.`,
      confirm: 'Retry failed',
    }),
    'clear-failed': (q) => ({
      title: `Clear ${plural(q.failed, 'failed job')}?`,
      body: `Removes them from the ${q.name} queue for good.`,
      confirm: 'Clear failed',
      danger: true,
    }),
  }

function Queues({ queues, refetch, down }: { queues: AdminQueue[]; refetch: () => void; down: boolean }) {
  const api = useAdminApi()
  const act = useAction()
  const [pending, setPending] = useState<Pending | null>(null)
  const opener = useRef<HTMLElement | null>(null)
  const th = 'px-3 py-2.5 text-left label-caps text-11 whitespace-nowrap text-fg-faint'
  const td = 'px-3 py-2.5'
  const text = pending && CONFIRM[pending.action](pending.q)
  return (
    <>
      {down && (
        <p className="px-4 pt-3 text-13 text-fg-sub">
          Redis is down, so these counts can't be read and the actions are off. They come back by themselves once it is
          up.
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[13.5px]">
          <thead className="bg-raised-2">
            <tr>
              {['Queue', 'Waiting', 'Active', 'Failed'].map((h) => (
                <th key={h} scope="col" className={th}>
                  {h}
                </th>
              ))}
              <th scope="col" className={cn(th, 'max-sm:hidden')}>
                Next run
              </th>
              <th scope="col" className={cn(th, 'text-right')}>
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {queues.map((q) => (
              <tr key={q.name} className="not-last:seam-b">
                <th scope="row" className={cn(td, 'text-left font-bold')}>
                  {q.name}
                  <span className="block text-12 font-normal text-fg-faint sm:hidden">
                    {q.nextRunAt ? whenNext(q.nextRunAt) : 'On demand'}
                  </span>
                </th>
                <td className={td}>{num(q.waiting)}</td>
                <td className={td}>{num(q.active)}</td>
                <td className={td}>
                  {q.failed ? <Status tone="bad" word={num(q.failed)} /> : <span className="text-fg-faint">0</span>}
                </td>
                <td className={cn(td, 'whitespace-nowrap text-fg-sub max-sm:hidden')}>
                  {q.nextRunAt ? whenNext(q.nextRunAt) : 'On demand'}
                </td>
                <td className={cn(td, 'text-right')}>
                  <QueueMenu
                    disabled={down}
                    q={q}
                    onPick={(a, t) => {
                      opener.current = t
                      setPending({ q, action: a })
                    }}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ConfirmDialog
        open={!!pending}
        onClose={() => setPending(null)}
        title={text?.title ?? ''}
        description={text?.body}
        confirm={text?.confirm ?? ''}
        busyLabel="Working…"
        returnFocus={opener}
        {...(text?.danger && { danger: true })}
        busy={act.busy === 'queue'}
        onConfirm={async () => {
          if (!pending) return
          const { q, action } = pending
          const r = await act.run('queue', () => api.queueAction(q.name as AdminQueueName, action), {
            ok: (v) =>
              action === 'run'
                ? `Ran ${q.name} now`
                : action === 'retry-failed'
                  ? `Retried ${plural(v.count, 'failed job')} on ${q.name}`
                  : `Cleared ${plural(v.count, 'failed job')} on ${q.name}`,
            fail: `Couldn't ${action === 'run' ? 'run' : action === 'retry-failed' ? 'retry' : 'clear'} ${q.name}`,
            meta: 'Logged',
          })
          if (r.ok) {
            setPending(null)
            refetch()
          }
        }}
      />
    </>
  )
}

function Data({ s }: { s: AdminSystem }) {
  const d = s.data
  const figs: [string, string][] = [
    ['Stored profiles', num(d.profiles)],
    ['Matches', num(d.matches)],
    [d.builds.patch ? `Builds · ${d.builds.patch}` : 'Builds', num(d.builds.count)],
    ['Tier rows', num(d.tierRows)],
    ['Database', bytes(d.dbBytes)],
  ]
  return (
    <Panel title="Data">
      <div className="p-4">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
          {figs.map(([l, v]) => (
            <div key={l}>
              <div className="label-caps text-11 text-fg-faint">{l}</div>
              <div className="mt-1 font-label text-24 leading-none font-bold">{v}</div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-12 text-fg-faint">
          Last worker runs: {s.lastRuns.map((r) => `${r.queue} ${r.at ? relative(r.at) : 'never'}`).join(' · ')}.
        </p>
      </div>
    </Panel>
  )
}

function throughputSummary(t: AdminSystem['throughput']) {
  const done = t.reduce((a, x) => a + x.completed, 0)
  const failed = t.reduce((a, x) => a + x.failed, 0)
  const worst = t.reduce((b, x) => (x.failed > b.failed ? x : b), t[0] ?? { hour: '', completed: 0, failed: 0 })
  return `${num(done)} jobs done, ${num(failed)} failed.${failed > 0 ? ` Most failures at ${hm(worst.hour)}.` : ''}`
}

/** System (decisions 15-16): live ops + a 24 h throughput chart; the queue row menu runs confirmed, audited actions. */
export function SystemView() {
  const api = useAdminApi()
  const q = useQuery('system', () => api.system(), 5000)
  const s = q.data
  const redisDown = s?.services.find((x) => x.id === 'redis')?.status === 'down'
  if (q.loading && !s)
    return (
      <>
        <PageHead title="System" />
        <PageSkeleton label="Loading system health" />
      </>
    )
  if (!s)
    return (
      <>
        <PageHead title="System" />
        <ErrorBlock copy={COPY.system.error} onRetry={q.refetch} />
      </>
    )
  return (
    <>
      <PageHead title="System" />
      <LiveBar at={q.at} paused={q.paused} onPause={q.setPaused} />
      {q.error != null && (
        <p role="alert" className="mb-3 text-13 text-loss">
          {COPY.system.error}
        </p>
      )}
      <div className="grid gap-4">
        <Panel title="Services">
          <ServiceRows services={s.services} />
        </Panel>
        <Panel title="Queues">
          <Queues queues={s.queues} refetch={q.refetch} down={redisDown} />
        </Panel>
        <Panel title="Throughput · last 24 h" aside="From BullMQ metrics">
          <div className="p-4">
            <ThroughputChart data={s.throughput} />
            <p className="mt-2 text-12 text-fg-faint">
              {redisDown ? 'No throughput numbers while Redis is down.' : throughputSummary(s.throughput)}
            </p>
          </div>
        </Panel>
        <Data s={s} />
      </div>
    </>
  )
}
