import { cn } from '../lib/utils.ts'

/** The towerdive mark (asset pack, same geometry as favicon.svg): a turret diving down. Mauve, drawn at 19×26. */
export function TowerMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 245 345"
      width="19"
      height="26"
      aria-hidden="true"
      className={cn('h-[26px] w-[18.5px] shrink-0 text-accent', className)}
    >
      <g fill="currentColor">
        <path d="M11 0 H58 V35 H91 V0 H139 V35 H169 V0 H216 V62 L191 86 H36 L11 62 Z" />
        <path d="M38 100 H187 L214 264 L245 244 L220 345 L157 287 L187 280 L32 131 Z" />
        <path d="M28 155 L152 300 H0 Z" />
      </g>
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
