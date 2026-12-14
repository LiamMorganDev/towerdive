import type { BuildVariant } from '@towerdive/shared'
import { ChevronDown, Crown } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { cn } from '../lib/utils.ts'

const count = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n))

export type BuildSort = 'best' | 'wr' | 'common'

const SORTS: { id: BuildSort; label: string }[] = [
  { id: 'best', label: 'Best' },
  { id: 'wr', label: 'Win Rate' },
  { id: 'common', label: 'Common' },
]

function wrPct(v: BuildVariant) {
  return v.games > 0 ? (100 * v.wins) / v.games : 50
}

function sortStandard(variants: BuildVariant[], sort: BuildSort): BuildVariant[] {
  if (sort === 'best') return variants
  const copy = [...variants]
  if (sort === 'wr') copy.sort((a, b) => wrPct(b) - wrPct(a) || b.games - a.games)
  else copy.sort((a, b) => b.games - a.games)
  return copy
}

function formatRank(v: BuildVariant): string {
  const p = v.otpPlayer
  if (!p?.rankTier) return ''
  const tier = p.rankTier.charAt(0) + p.rankTier.slice(1).toLowerCase()
  if (['Master', 'Grandmaster', 'Challenger'].includes(tier)) return `${tier} ${p.lp} LP`
  return p.rankDivision ? `${tier} ${p.rankDivision}` : tier
}

export type BuildSwitcherProps = {
  championName: string
  standard: BuildVariant[]
  otp: BuildVariant[]
  selectedId: string
  onSelect: (variant: BuildVariant) => void
  /** Renders a rune/keystone icon at given size. */
  renderRune: (id: number, size?: number) => ReactNode
  /** Renders an item icon at given size. */
  renderItem: (id: number, size?: number) => ReactNode
}

function VariantRow({
  v,
  selected,
  onSelect,
  renderRune,
  renderItem,
}: {
  v: BuildVariant
  selected: boolean
  onSelect: () => void
  renderRune: (id: number, size?: number) => ReactNode
  renderItem: (id: number, size?: number) => ReactNode
}) {
  const wr = wrPct(v)
  const keystone = v.runes?.perks[0] ?? v.runes?.primaryStyle
  const bootSet = new Set(v.boots)
  const previewItems = v.coreItems.filter((id) => !bootSet.has(id)).slice(0, 2)
  const rank = v.kind === 'otp' ? formatRank(v) : ''

  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        'flex w-full cursor-pointer items-center justify-between gap-2 border-l-[3px] px-3 py-2.5 text-left transition-colors duration-150',
        'max-lg:min-w-[232px] max-lg:shrink-0 max-lg:rounded-fc max-lg:seam',
        'lg:not-last:seam-b',
        selected
          ? 'border-l-accent bg-[color-mix(in_oklab,var(--color-accent)_11%,var(--color-raised))]'
          : 'border-l-transparent bg-transparent hover:bg-[color-mix(in_oklab,var(--color-fg)_4%,transparent)]',
      )}
    >
      <div className="min-w-0 flex-1">
        <div className={cn('flex items-center gap-1.5 truncate text-13 font-bold', selected && 'text-accent')}>
          {v.otpPlayer?.region && (
            <span className="shrink-0 rounded-[3px] bg-seam px-1 text-[10px] font-bold text-fg">
              {v.otpPlayer.region}
            </span>
          )}
          <span className="truncate">{v.name}</span>
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 truncate text-11 tabular-nums text-fg-faint">
          {rank ? (
            <>
              <span className="font-semibold text-warn">{rank}</span>
              <span>· {count(v.games)}g</span>
            </>
          ) : (
            <span>{count(v.games)} games</span>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {keystone ? (
          <span className="overflow-hidden rounded-full bg-ground seam">{renderRune(keystone, 24)}</span>
        ) : null}
        {previewItems.map((id) => (
          <span key={id} className="overflow-hidden rounded-[4px] bg-ground seam">
            {renderItem(id, 24)}
          </span>
        ))}
        <span
          className={cn(
            'min-w-[38px] rounded-[4px] bg-raised-2 px-1.5 py-0.5 text-center text-12 font-bold tabular-nums seam',
            wr >= 50
              ? 'border-[color-mix(in_oklab,var(--color-win)_35%,var(--color-seam))] text-win'
              : 'border-[color-mix(in_oklab,var(--color-loss)_35%,var(--color-seam))] text-loss',
          )}
        >
          {Math.round(wr)}%
        </span>
      </div>
    </button>
  )
}

/**
 * Blitz-inspired build switcher rail (280px on desktop, horizontal scroll on mobile):
 * Best / Win Rate / Common sort tabs, standard Emerald+ builds, and a collapsible OTP builds drawer.
 */
export function BuildSwitcher({
  championName,
  standard,
  otp,
  selectedId,
  onSelect,
  renderRune,
  renderItem,
}: BuildSwitcherProps) {
  const [sort, setSort] = useState<BuildSort>('best')
  const [otpOpen, setOtpOpen] = useState(false)
  const ordered = sortStandard(standard, sort)

  return (
    <aside aria-label="Champion builds" className="overflow-hidden rounded-fc bg-raised seam panel-rim">
      <div className="flex items-center gap-1 bg-raised-2 p-2 seam-b" role="tablist" aria-label="Sort builds">
        {SORTS.map((s) => {
          const on = sort === s.id
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setSort(s.id)}
              className={cn(
                'flex-1 cursor-pointer rounded-[5px] px-2 py-1 text-center text-12 font-semibold transition-colors duration-150',
                on
                  ? 'bg-raised text-fg seam border-seam-strong'
                  : 'border border-transparent text-fg-sub hover:text-fg',
              )}
            >
              {s.label}
            </button>
          )
        })}
      </div>

      <div className="flex items-center justify-between bg-[color-mix(in_oklab,var(--color-raised-2)_60%,var(--color-raised))] px-3 py-1.5 label-caps text-11 seam-b">
        <span className="text-win">Emerald+ Builds</span>
        <span className="text-fg-faint">{ordered.length} builds</span>
      </div>

      <div className="flex flex-col max-lg:flex-row max-lg:gap-2 max-lg:overflow-x-auto max-lg:p-2">
        {ordered.map((v) => (
          <VariantRow
            key={v.id}
            v={v}
            selected={v.id === selectedId}
            onSelect={() => onSelect(v)}
            renderRune={renderRune}
            renderItem={renderItem}
          />
        ))}
      </div>

      {otp.length > 0 && (
        <div className="seam-t">
          <button
            type="button"
            aria-expanded={otpOpen}
            onClick={() => setOtpOpen((o) => !o)}
            className="flex w-full cursor-pointer items-center justify-between bg-raised-2 px-3 py-2 text-left text-12 font-bold text-warn transition-colors duration-150 hover:bg-raised"
          >
            <span className="flex items-center gap-1.5">
              <Crown className="size-3.5 shrink-0" aria-hidden="true" />
              {championName} OTP Builds ({otp.length})
            </span>
            <ChevronDown
              aria-hidden="true"
              className={cn('size-4 text-fg-faint transition-transform duration-150', otpOpen && 'rotate-180')}
            />
          </button>
          {otpOpen && (
            <div className="flex flex-col seam-t max-lg:flex-row max-lg:gap-2 max-lg:overflow-x-auto max-lg:p-2">
              {otp.map((v) => (
                <VariantRow
                  key={v.id}
                  v={v}
                  selected={v.id === selectedId}
                  onSelect={() => onSelect(v)}
                  renderRune={renderRune}
                  renderItem={renderItem}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </aside>
  )
}
