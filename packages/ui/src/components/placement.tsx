import { ordinal } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'

/** Performance rank among the 10 players in a game; 1st is the MVP. */
export function Placement({ n, className }: { n: number; className?: string }) {
  return n === 1 ? (
    <span
      title="MVP: best performance of all 10 players"
      className={cn('rounded-[3px] bg-warn/15 px-1 label-caps text-[11px] leading-[16px] text-warn', className)}
    >
      MVP
    </span>
  ) : (
    <span
      title={`${ordinal(n)} best of 10 players`}
      className={cn('rounded-[3px] bg-seam px-1 text-[11px] leading-[16px] text-fg-sub', className)}
    >
      {ordinal(n)}
    </span>
  )
}
