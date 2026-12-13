import type { AuditRow } from '@towerdive/shared'
import { List } from 'lucide-react'
import { useState } from 'react'
import { useAccount } from '../account/account-context.tsx'
import { Button } from '../components/button.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { cn } from '../lib/utils.ts'
import { useAdminApi } from './api.ts'
import { describe, whoOf } from './audit-text.tsx'
import { COPY } from './copy.ts'
import { dayHeading, hm } from './format.ts'
import { EmptyBlock, ErrorBlock, hintClass, PageHead, toastFail } from './parts.tsx'
import { useQuery } from './use-query.ts'

function Entry({ r, self, last }: { r: AuditRow; self: string | undefined; last: boolean }) {
  const t = describe(r)
  return (
    <li className={cn('flex items-start gap-2.5 py-2.5', !last && 'seam-b')}>
      <span className={`w-11 shrink-0 pt-0.5 ${hintClass}`}>{hm(r.createdAt)}</span>
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <b className="font-semibold">{whoOf(r, self)}</b> {t.text}
        {t.detail && <div className={hintClass}>{t.detail}</div>}
      </div>
    </li>
  )
}

/** Audit log (decision 17): day-grouped sentences, "You" for the viewer's own rows, Load more by `nextBefore`. */
export function AuditView() {
  const api = useAdminApi()
  const { account } = useAccount()
  const first = useQuery('audit', () => api.audit({ limit: 50 }))
  const [more, setMore] = useState<{ rows: AuditRow[]; next: number | null } | null>(null)
  const [loading, setLoading] = useState(false)
  const d = first.data
  const rows = d ? [...d.rows, ...(more?.rows ?? [])] : []
  const next = more ? more.next : (d?.nextBefore ?? null)

  async function loadMore() {
    if (next == null) return
    setLoading(true)
    try {
      const p = await api.audit({ limit: 50, before: next })
      setMore((m) => ({ rows: [...(m?.rows ?? []), ...p.rows], next: p.nextBefore }))
    } catch (e) {
      toastFail("Couldn't load more of the log", e)
    } finally {
      setLoading(false)
    }
  }

  const head = <PageHead title="Audit log" />
  if (first.loading && !d)
    return (
      <>
        {head}
        <div role="status" aria-busy="true" className="grid gap-2">
          <span className="sr-only">Loading the audit log</span>
          {Array.from({ length: 6 }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholders
            <Skeleton key={i} className="h-10 w-full rounded-fc" />
          ))}
        </div>
      </>
    )
  if (!d)
    return (
      <>
        {head}
        <ErrorBlock copy={COPY.audit.error} onRetry={first.refetch} />
      </>
    )
  if (rows.length === 0)
    return (
      <>
        {head}
        <EmptyBlock icon={<List />} copy={COPY.audit.empty} />
      </>
    )
  // One <section> per day: a real heading, then that day's rows as a list.
  const days: { heading: string; rows: AuditRow[] }[] = []
  for (const r of rows) {
    const heading = dayHeading(r.createdAt)
    if (days.at(-1)?.heading === heading) days.at(-1)?.rows.push(r)
    else days.push({ heading, rows: [r] })
  }
  return (
    <>
      {head}
      <div data-enter="" className="rounded-fc bg-raised p-4 seam panel-rim">
        {days.map((g, gi) => (
          <section key={g.heading + g.rows[0]?.id} className="mt-[18px] first:mt-0">
            <h2 className="mb-1.5 label-caps text-11 text-fg-faint">{g.heading}</h2>
            <ul>
              {g.rows.map((r, ri) => (
                <Entry key={r.id} r={r} self={account?.id} last={gi === days.length - 1 && ri === g.rows.length - 1} />
              ))}
            </ul>
          </section>
        ))}
        {next != null && (
          <div className="mt-3 flex justify-center">
            <Button variant="outline" size="sm" className="max-md:h-11" disabled={loading} onClick={loadMore}>
              {loading ? 'Loading…' : 'Load more'}
            </Button>
          </div>
        )}
      </div>
      <p className={`mt-3 ${hintClass}`}>Kept for 1 year.</p>
    </>
  )
}
