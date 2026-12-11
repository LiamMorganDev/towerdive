import type { ReactNode } from 'react'
import { cn } from '../lib/utils.ts'

/** The one container: raised surface, seam border, titled header row. */
export function Panel({
  id,
  title,
  aside,
  children,
  className,
  busy,
}: {
  id?: string | undefined
  title: string
  aside?: ReactNode
  children: ReactNode
  className?: string | undefined
  busy?: boolean | undefined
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
      <div className="flex min-h-11 items-center justify-between gap-4 bg-raised-2 panel-head px-4 seam-b">
        <h2 id={id} className="label-caps text-13 text-fg">
          {title}
        </h2>
        {aside && <div className="text-right text-12 text-fg-faint">{aside}</div>}
      </div>
      {children}
    </section>
  )
}
