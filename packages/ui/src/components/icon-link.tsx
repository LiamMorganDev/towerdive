import type { CSSProperties, ReactNode } from 'react'
import { cn } from '../lib/utils.ts'
import { AppLink, type Navigate } from '../tiers/parts.tsx'

const TOUCH = 44
/** Icons sit ~4px apart: a horizontal pad past half of that would cover the neighbour's icon. */
const MAX_PAD_X = 2

/**
 * An item / rune / shard icon that opens its stats page: pointer, a 2px mauve ring on hover and focus, and a small
 * name tip (aria-label carries the name for screen readers). On phones an invisible pad grows the hit area to 44px.
 */
export function IconLink({
  href,
  name,
  size,
  onNavigate,
  children,
  className,
  tabIndex,
}: {
  href: string
  name: string
  /** The icon's size in px, to pad the touch target up to 44. */
  size: number
  onNavigate?: Navigate | undefined
  children: ReactNode
  className?: string | undefined
  /** -1 keeps dense rows (match history) out of the tab order. */
  tabIndex?: number | undefined
}) {
  const padY = Math.max(0, Math.ceil((TOUCH - size) / 2))
  const padX = Math.min(padY, MAX_PAD_X)
  return (
    <AppLink
      href={href}
      onNavigate={onNavigate}
      aria-label={name}
      tabIndex={tabIndex}
      // Icons sit in clickable rows (match history): opening the page must not also toggle the row.
      onClick={(e) => e.stopPropagation()}
      style={{ '--hx': `-${padX}px`, '--hy': `-${padY}px` } as CSSProperties}
      className={cn(
        'group/ic relative inline-flex shrink-0 cursor-pointer rounded-[4px] hover:outline-2 hover:outline-offset-2 hover:outline-accent',
        'max-md:before:absolute max-md:before:inset-x-(--hx) max-md:before:inset-y-(--hy) max-md:before:content-[""]',
        className,
      )}
    >
      {children}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-[calc(100%+8px)] left-1/2 z-20 hidden -translate-x-1/2 rounded-[4px] border border-seam-strong bg-ground px-2 py-1 text-12 leading-none whitespace-nowrap text-fg shadow-md group-hover/ic:block group-focus-visible/ic:block"
      >
        {name}
      </span>
    </AppLink>
  )
}
