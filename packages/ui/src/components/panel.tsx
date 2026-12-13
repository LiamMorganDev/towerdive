import type { ReactNode } from 'react'
import { cn } from '../lib/utils.ts'

/** The one container: raised surface, seam border, titled header row. */
export function Panel({
  id,
  title,
  badge,
  aside,
  children,
  className,
  busy,
  headClassName,
}: {
  id?: string | undefined
  title: string
  badge?: ReactNode
  aside?: ReactNode
  children: ReactNode
  className?: string | undefined
  busy?: boolean | undefined
  headClassName?: string | undefined
}) {
  return (
    <section
      aria-labelledby={id}
      aria-label={id ? undefined : title}
      aria-busy={busy || undefined}
      data-enter=""
      className={cn(
        'overflow-hidden rounded-fc bg-raised seam panel-rim transition-colors duration-200 hover:border-seam-strong',
        className,
      )}
    >
      <div
        className={cn(
          'flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 bg-raised-2 panel-head px-4 py-1.5 seam-b',
          headClassName,
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          <h2 id={id} className="label-caps text-13 text-fg">
            {title}
          </h2>
          {badge}
        </div>
        {aside && <div className="max-w-full min-w-0 text-right text-12 text-fg-faint">{aside}</div>}
      </div>
      {children}
    </section>
  )
}
