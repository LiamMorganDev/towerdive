import type * as React from 'react'
import { cn } from '../lib/utils.ts'

export function Skeleton({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <span
      aria-hidden="true"
      style={style}
      className={cn('block rounded-[3px] bg-seam animate-[fc-skeleton_1.6s_ease-in-out_infinite]', className)}
    />
  )
}
