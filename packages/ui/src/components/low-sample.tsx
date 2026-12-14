import type { ReactNode } from 'react'
import { LOW_SAMPLE } from '../lib/sample.ts'
import { cn } from '../lib/utils.ts'

/** `short` reads "Low", for narrow chart labels. `threshold` is the game count the tag stands for (default 10). */
export function LowSampleTag({
  className,
  short,
  threshold = LOW_SAMPLE,
}: {
  className?: string | undefined
  short?: boolean
  threshold?: number
}) {
  return (
    <span
      title={`Fewer than ${threshold} games: treat as a guess`}
      className={cn(
        'inline-flex h-[18px] shrink-0 items-center whitespace-nowrap rounded-[3px] px-1.5 label-caps text-11 leading-none text-warn bg-warn/12',
        className,
      )}
    >
      {short ? 'Low' : 'Low sample'}
    </span>
  )
}

/** One yellow strip in place of a tag on every row, when every row is under the sample threshold. */
export function LowSampleNotice({ children, className }: { children: ReactNode; className?: string | undefined }) {
  return <p className={cn('bg-warn/8 px-4 py-2 text-13 text-fg-sub', className)}>{children}</p>
}
