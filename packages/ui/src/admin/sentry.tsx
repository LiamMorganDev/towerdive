import { type SentryStatus, sentryStatusSchema } from '@towerdive/shared'
import { type MouseEvent, useState } from 'react'
import { useAdminApi } from './api.ts'
import { relative } from './format.ts'
import { useQuery } from './use-query.ts'

const control = 'rounded-fc bg-panel px-2.5 py-2 seam text-14 hover:border-seam-strong'
const link = 'text-accent underline underline-offset-2'
export function SentryView({ openExternal }: { openExternal?: (url: string) => void } = {}) {
  const api = useAdminApi()
  function open(e: MouseEvent<HTMLAnchorElement>) {
    if (!openExternal) return
    e.preventDefault()
    openExternal(e.currentTarget.href)
  }
  const [status, setStatus] = useState<SentryStatus>('unresolved')
  const [service, setService] = useState('')
  const { data, error, loading, stale, refetch } = useQuery(status, () => api.sentry(status))
  const issues = data?.issues ?? []
  const groups = Object.groupBy(
    issues.filter((i) => !service || i.service === service),
    (i) => i.service,
  )
  return (
    <section>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto font-bold text-24">Sentry</h1>
        <button type="button" className={control} onClick={refetch}>
          Refresh
        </button>
        {data && (
          <a className={link} onClick={open} href={data.url} target="_blank" rel="noreferrer">
            Open Sentry ↗
          </a>
        )}
      </header>
      <div className="mt-5 mb-3.5 flex flex-wrap gap-3">
        <select
          className={control}
          aria-label="Status"
          value={status}
          onChange={(e) => setStatus(sentryStatusSchema.parse(e.target.value))}
        >
          <option value="unresolved">Unresolved</option>
          <option value="resolved">Resolved</option>
        </select>
        <select className={control} aria-label="Service" value={service} onChange={(e) => setService(e.target.value)}>
          <option value="">All services</option>
          {[
            'Database',
            'Desktop',
            'Web',
            'API',
            'Worker',
            ...(issues.some((i) => i.service === 'Other') || service === 'Other' ? ['Other'] : []),
          ].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      {error ? (
        <p role="alert">Couldn’t load Sentry issues. Try Refresh.</p>
      ) : loading || stale ? (
        <p role="status">Loading issues…</p>
      ) : data === null ? (
        <p>Sentry isn’t connected. Set SENTRY_AUTH_TOKEN on the API.</p>
      ) : !Object.keys(groups).length ? (
        <p>No {status} issues for this selection.</p>
      ) : (
        Object.entries(groups).map(([name, rows], index) => (
          <details key={status + service + name} open={index === 0}>
            <summary className="cursor-pointer list-none border-seam border-t px-1 py-3.5 text-fg-sub hover:text-fg">
              {name} · {rows?.length}
            </summary>
            {rows?.map((issue) => (
              <div key={issue.id} className="flex flex-wrap items-center gap-3 border-seam border-t px-1 py-3.5">
                <div className="min-w-0 flex-1 max-sm:basis-full wrap-anywhere font-bold">
                  <a className={link} onClick={open} href={issue.url} target="_blank" rel="noreferrer">
                    {issue.title} ↗
                  </a>
                  <div className="text-12 text-fg-sub">
                    {name}
                    {issue.culprit && ' · ' + issue.culprit}
                  </div>
                </div>
                <span>
                  {issue.count} {issue.count === 1 ? 'event' : 'events'}
                </span>
                <time
                  className="text-12 text-fg-sub"
                  dateTime={issue.lastSeen}
                  title={new Date(issue.lastSeen).toLocaleString()}
                >
                  {relative(issue.lastSeen).replace(' min ago', 'm ago').replace(' h ago', 'h ago')}
                </time>
              </div>
            ))}
          </details>
        ))
      )}
    </section>
  )
}
