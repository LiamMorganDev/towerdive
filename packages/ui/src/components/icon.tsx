import { cn } from '../lib/utils.ts'
import { Art } from './riot-art.tsx'

/** A Data Dragon icon with a name for screen readers and a hover title; falls back to initials via `Art`. */
export function Icon({
  src,
  name,
  size = 32,
  round,
  className,
  decorative,
  title = true,
}: {
  src: string
  name: string
  size?: number
  round?: boolean
  className?: string | undefined
  /** The name is already written next to the icon: keep it out of the accessibility tree. */
  decorative?: boolean | undefined
  /** The native hover title; off when a name tip already shows it (`IconLink`). */
  title?: boolean | undefined
}) {
  return (
    <span title={title ? name : undefined} aria-hidden={decorative || undefined} className="inline-flex shrink-0">
      <Art
        src={src}
        fallback={name.slice(0, 2)}
        size={size}
        className={cn('bg-raised-2', round ? 'rounded-full' : 'rounded-[3px]', className)}
      />
      {!decorative && <span className="sr-only">{name}</span>}
    </span>
  )
}
