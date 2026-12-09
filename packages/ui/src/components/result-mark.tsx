import type { MatchSummary } from '@facecheck/shared'
import { cn } from '../lib/utils.ts'

const text = { WIN: 'Win', LOSS: 'Loss', REMAKE: 'Remake' } as const

/** Win = blue round mark, loss = red diamond mark: shape carries the result, colour repeats it. */
export function ResultMark({
  result,
  withLabel = false,
  labelClassName,
  className,
}: {
  result: MatchSummary['result']
  withLabel?: boolean
  /** e.g. "max-sm:sr-only" to keep the word for screen readers only on phones. */
  labelClassName?: string
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 label-caps text-[13px] font-bold',
        result === 'WIN' && 'text-win',
        result === 'LOSS' && 'text-loss',
        result === 'REMAKE' && 'text-fg-faint',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'inline-block shrink-0 bg-current',
          result === 'WIN' && 'size-2 rounded-full',
          result === 'LOSS' && 'size-[7px] rotate-45',
          result === 'REMAKE' && 'h-[2px] w-2',
        )}
      />
      {withLabel ? (
        <span className={labelClassName}>{text[result]}</span>
      ) : (
        <span className="sr-only">{text[result]}</span>
      )}
    </span>
  )
}
