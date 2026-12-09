import type { GameRecord } from '@towerdive/shared'
import type { ReactNode } from 'react'
import { LowSampleTag } from '../components/low-sample.tsx'
import { games, pct } from '../lib/format.ts'
import { isLowSample } from '../lib/sample.ts'
import { cn } from '../lib/utils.ts'

export const SectionHead = ({ children, className }: { children: ReactNode; className?: string }) => (
  <h3 className={cn('px-4 pt-2.5 label-caps text-11 text-fg-faint', className)}>{children}</h3>
)

type Col = GameRecord & {
  key: string
  label: ReactNode
  sub?: string
  /** Makes the whole column (bar and labels) a toggle; `expanded` turns the bar mauve. */
  toggle?: { expanded: boolean; controls: string; label: string; onClick: () => void }
}

/** Win rate per bucket as columns to scale (0–100%), labels and sample size underneath. */
export function Columns({ cols }: { cols: Col[] }) {
  return (
    <ul className="flex gap-3 px-4 pt-3 pb-2.5">
      {cols.map((c) => {
        const low = isLowSample(c.games)
        const body = (
          <>
            <span className="flex h-[108px] w-full flex-col items-center justify-end gap-1">
              <span className={cn('font-label text-14 font-bold', low && 'text-fg-faint')}>{pct(c.wins, c.games)}</span>
              <span
                aria-hidden="true"
                className={cn(
                  'w-full max-w-12 rounded-t-[3px] bg-fg-sub',
                  c.toggle && 'group-hover/col:bg-fg',
                  c.toggle?.expanded && 'bg-accent group-hover/col:bg-accent',
                )}
                style={{ height: `${(c.wins / c.games) * 80}%` }}
              />
            </span>
            <span className="text-12 text-fg-faint">
              {c.label}
              <br />
              {c.sub ? <span className="text-11">{`${c.sub} · ${games(c.games)}`}</span> : games(c.games)}
            </span>
            {low && <LowSampleTag short />}
          </>
        )
        return (
          <li key={c.key} className="flex flex-1 flex-col items-center gap-1 text-center">
            {c.toggle ? (
              <button
                type="button"
                aria-expanded={c.toggle.expanded}
                aria-controls={c.toggle.controls}
                aria-label={c.toggle.label}
                onClick={c.toggle.onClick}
                className="group/col flex w-full flex-col items-center gap-1 rounded-[4px] pb-0.5"
              >
                {body}
              </button>
            ) : (
              body
            )}
          </li>
        )
      })}
    </ul>
  )
}
