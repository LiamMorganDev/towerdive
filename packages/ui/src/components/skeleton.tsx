import { cn } from '../lib/utils.ts'

export function Skeleton({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('block rounded-[3px] bg-seam animate-[fc-skeleton_1.6s_ease-in-out_infinite]', className)}
    />
  )
}
