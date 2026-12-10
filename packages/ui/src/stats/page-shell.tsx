import type { RiotId } from '@towerdive/shared'
import { CloudOff } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '../components/button.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { TopNav } from '../profile/nav.tsx'
import type { Navigate } from '../tiers/parts.tsx'
import { DISCLAIMER } from './parts.tsx'

/** Runes / Items page frame: navbar, title, sticky filter bar with search, the table, the Riot disclaimer. */
export function StatsShell({
  title,
  sub,
  current,
  filters,
  q,
  onQ,
  searchLabel,
  onSearch,
  onNavigate,
  children,
}: {
  title: string
  sub: string
  current: 'runes' | 'items'
  filters: ReactNode
  q: string
  onQ: (q: string) => void
  searchLabel: string
  onSearch?: ((id: RiotId) => void) | undefined
  onNavigate?: Navigate | undefined
  children: ReactNode
}) {
  return (
    <div className="min-h-dvh">
      <TopNav current={current} onOpenProfile={onSearch} onNavigate={onNavigate} />
      <main className="mx-auto flex min-w-0 max-w-[1440px] flex-col px-4 pt-4 md:px-10 md:pt-6">
        <header>
          <h1 className="font-label text-30 leading-[1.05] font-bold">{title}</h1>
          <p className="mt-0.5 text-12 text-fg-faint">{sub}</p>
        </header>
        <div
          data-sticky-filters
          className="sticky top-14 z-10 -mx-4 mt-2.5 flex flex-wrap items-center justify-between gap-2 bg-ground px-4 py-2 md:-mx-10 md:px-10"
        >
          <div className="flex min-w-0 max-w-full flex-wrap gap-2">{filters}</div>
          <label className="contents">
            <span className="sr-only">{searchLabel}</span>
            <input
              type="search"
              value={q}
              onChange={(e) => onQ(e.target.value)}
              placeholder={searchLabel}
              className="h-8 w-[200px] rounded-fc bg-raised px-2.5 text-14 text-fg seam placeholder:text-fg-faint hover:border-seam-strong"
            />
          </label>
        </div>
        <div className="mt-1 mb-6">{children}</div>
      </main>
      <footer className="px-4 py-6 text-12 text-fg-faint seam-t md:px-10">
        <p className="mx-auto max-w-[1440px]">{DISCLAIMER}</p>
      </footer>
    </div>
  )
}

export function TableSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-busy="true" className="overflow-hidden rounded-fc bg-raised seam">
      <span className="sr-only">{label}</span>
      {Array.from({ length: 10 }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: placeholders
        <div key={i} className="flex items-center gap-3 px-4 py-2.5 not-last:seam-b">
          <Skeleton className="size-6" />
          <Skeleton className="h-3 w-32" />
          <Skeleton className="ml-auto h-3 w-12" />
          <Skeleton className="h-3 w-10" />
          <Skeleton className="h-3 w-10 max-md:hidden" />
        </div>
      ))}
    </div>
  )
}

export function StatsMessage({
  title,
  body,
  action,
  error,
}: {
  title: string
  body: string
  action?: { label: string; onClick: () => void } | undefined
  error?: boolean
}) {
  return (
    <div role={error ? 'alert' : 'status'} className="rounded-fc bg-raised px-4 py-10 text-center seam">
      {error && <CloudOff aria-hidden="true" className="mx-auto mb-2 size-6 text-fg-faint" />}
      <h2 className="mb-1.5 font-label text-20 font-bold">{title}</h2>
      <p className="mx-auto mb-3 max-w-[46ch] text-fg-sub">{body}</p>
      {action && (
        <Button variant="outline" size="sm" onClick={action.onClick}>
          {action.label}
        </Button>
      )}
    </div>
  )
}
