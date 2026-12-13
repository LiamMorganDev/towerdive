import type { TierBracket, TierLetter, TierRegion } from '@towerdive/shared'
import { ToggleGroup } from 'radix-ui'
import { type ComponentProps, createContext, type MouseEvent, useContext } from 'react'
import { Indicator, useIndicator } from '../components/indicator.tsx'
import { cn } from '../lib/utils.ts'

/** Accent mix per tier, strongest first; the letter is always shown so tier never rests on colour alone. */
const TIER_MIX: Record<TierLetter, number> = { 'S+': 100, S: 70, A: 45, B: 28, C: 16, D: 8 }

export function TierChip({ tier, className }: { tier: TierLetter; className?: string }) {
  const strong = TIER_MIX[tier] > 50
  return (
    <span
      className={cn(
        'inline-block min-w-7 rounded-[3px] px-1 text-center font-label text-13 leading-[18px] font-bold',
        strong ? 'text-accent-ink' : 'text-fg',
        className,
      )}
      style={{ background: `color-mix(in oklab, var(--color-accent) ${TIER_MIX[tier]}%, transparent)` }}
    >
      <span className="sr-only">Tier </span>
      {tier}
    </span>
  )
}

/** Win rate as a number + the 44×6 win-rate bar (bar aria-hidden; the number carries it). Grows in on load. */
export function WinRate({ wins, games, className }: { wins: number; games: number; className?: string }) {
  const wr = games ? (100 * wins) / games : 0
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap', className)}>
      {games ? `${wr.toFixed(1)}%` : '–'}
      <span aria-hidden="true" className="inline-block h-1.5 w-11 overflow-hidden rounded-[3px] bg-seam">
        <span className="block h-full bg-win grow-in" style={{ width: `${wr}%` }} />
      </span>
    </span>
  )
}

/** Signed change with a shape: ▲ up (win blue), ▼ down (loss pink), – none. */
export function Delta({
  value,
  suffix = '',
  className,
}: {
  value: number | null
  suffix?: string
  className?: string
}) {
  if (!value) return <span className={cn('text-fg-faint', className)}>–</span>
  const up = value > 0
  return (
    <span className={cn('whitespace-nowrap', up ? 'text-win' : 'text-loss', className)}>
      <span aria-hidden="true">{up ? '▲' : '▼'}</span>
      <span className="sr-only">{up ? 'up ' : 'down '}</span>
      {Math.abs(value)}
      {suffix}
    </span>
  )
}

/** Segmented control (DESIGN.md "segmented"): Radix ToggleGroup, arrow keys move between options. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  label: string
  className?: string
}) {
  const { ref, box } = useIndicator<HTMLDivElement>('[data-state=on]')
  return (
    <ToggleGroup.Root
      ref={ref}
      type="single"
      value={value}
      onValueChange={(v) => v && onChange(v as T)}
      aria-label={label}
      data-slide={box ? '' : undefined}
      className={cn(
        'group relative inline-flex max-w-full overflow-x-auto rounded-fc seam [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
        className,
      )}
    >
      {/* The seam fill slides to the pressed option; before it is measured the option paints its own. */}
      <Indicator box={box} className="inset-y-0 bg-seam" />
      {options.map((o) => (
        <ToggleGroup.Item
          key={o.value}
          value={o.value}
          className="relative h-7 shrink-0 cursor-pointer px-2.5 label-caps text-12 text-fg-sub transition-colors duration-150 hover:text-fg focus-visible:-outline-offset-2 data-[state=on]:bg-seam data-[state=on]:text-fg group-data-[slide]:data-[state=on]:bg-transparent"
        >
          {o.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  )
}

/** A select shaped like the mock's filter chips: faint label, value, native list (keyboard + screen readers for free). */
export function FilterSelect<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  className?: string
}) {
  return (
    <label
      className={cn(
        'relative inline-flex h-8 items-center gap-1.5 rounded-fc bg-raised pr-7 pl-2.5 text-12 whitespace-nowrap seam hover:border-seam-strong focus-within:border-accent',
        className,
      )}
    >
      <span className="text-fg-faint">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="cursor-pointer appearance-none bg-transparent text-fg outline-none after:absolute after:inset-0 focus-visible:outline-none"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value} className="bg-raised">
            {o.label}
          </option>
        ))}
      </select>
      <span aria-hidden="true" className="pointer-events-none absolute right-2.5 text-10 text-fg-faint">
        ▾
      </span>
    </label>
  )
}

export type Navigate = (href: string) => void
/** A page's navigate function for links deep in its tree (profile panels), so it needn't be threaded through every prop. */
export const NavigateContext = createContext<Navigate | undefined>(undefined)
/** A real link (works without JS, opens in a new tab) that routes in-app when the app gives a navigate function. */
export function AppLink({
  href,
  onNavigate,
  onClick,
  ...rest
}: ComponentProps<'a'> & { href: string; onNavigate?: Navigate | undefined }) {
  const fromPage = useContext(NavigateContext)
  const navigate = onNavigate ?? fromPage
  const click = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e)
    if (e.defaultPrevented || !navigate || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
    e.preventDefault()
    navigate(href)
  }
  return <a href={href} onClick={click} {...rest} />
}

export const BRACKET_LABEL: Record<TierBracket, string> = {
  ALL: 'All ranks',
  EMERALD_PLUS: 'Emerald+',
  DIAMOND_PLUS: 'Diamond+',
  MASTER_PLUS: 'Master+',
}
export const REGION_LABEL: Record<TierRegion, string> = {
  GLOBAL: 'Global',
  KR: 'KR',
  EUW: 'EUW',
  NA: 'NA',
  EUNE: 'EUNE',
}
/** Under this many games a global tier row is dimmed and tagged (individual players use LOW_SAMPLE = 10). */
export const TIER_LOW_SAMPLE = 1000
/** A lane matchup under this many games is tagged Low. */
export const MATCHUP_LOW_SAMPLE = 100

/** 1834 → "1.8k". */
export const compact = (n: number) =>
  n >= 1_000_000 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n)
export const winPct = (wins: number, games: number, digits = 1) =>
  games ? `${((100 * wins) / games).toFixed(digits)}%` : '–'
export const champHref = (id: string, role?: string | null) =>
  `/champions/${id.toLowerCase()}${role ? `?role=${role}` : ''}`
export const vsHref = (a: string, b: string, role?: string | null) =>
  `/champions/${a.toLowerCase()}/vs/${b.toLowerCase()}${role ? `?role=${role}` : ''}`
