import { cn } from '../lib/utils.ts'

/** The towerdive mark: a turret with a chevron cut through it, diving down. Mauve, drawn at 22×26. */
export function TowerMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 22 26" aria-hidden="true" className={cn('h-[26px] w-[22px] shrink-0 text-accent', className)}>
      <path d="M3 1h3v3h3V1h4v3h3V1h3v6l-2 2v9l-7 7-7-7V9L3 7z" fill="currentColor" />
      <path
        d="M7 11l4 4 4-4"
        fill="none"
        stroke="var(--color-ground)"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** Navbar brand: the mark, then "tower" in fg and "dive" in mauve from sm up. */
export function Wordmark() {
  return (
    <span className="flex shrink-0 items-center gap-2">
      <TowerMark />
      <span className="font-label text-20 leading-none font-bold tracking-[-0.01em] text-fg max-sm:sr-only">
        tower<span className="text-accent">dive</span>
      </span>
    </span>
  )
}
