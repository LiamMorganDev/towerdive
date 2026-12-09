import { LOW_SAMPLE } from '../lib/sample.ts'
import { cn } from '../lib/utils.ts'

export function LowSampleTag({ className }: { className?: string | undefined }) {
  return (
    <span
      title={`Fewer than ${LOW_SAMPLE} games: treat as a guess`}
      className={cn(
        'inline-flex h-[18px] shrink-0 items-center whitespace-nowrap rounded-[3px] px-1.5 label-caps text-10 leading-none text-warn bg-warn/12',
        className,
      )}
    >
      Low sample
    </span>
  )
}
