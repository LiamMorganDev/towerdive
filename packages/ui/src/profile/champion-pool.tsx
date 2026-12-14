import type { ChampionPoolEntry } from '@towerdive/shared'
import { LowSampleNotice, LowSampleTag } from '../components/low-sample.tsx'
import { Panel } from '../components/panel.tsx'
import { ChampionIcon } from '../components/riot-art.tsx'
import { games, pct, roleLabel } from '../lib/format.ts'
import { isLowSample, LOW_SAMPLE } from '../lib/sample.ts'
import { cn } from '../lib/utils.ts'
import { AppLink, champHref } from '../tiers/parts.tsx'
import { poolByChampionRole } from './champion-stats.ts'

const PREVIEW = 7

/** Overview side panel: top 7 champion + role rows across all three ranked queues; "Show all" opens the Champions tab. */
export function ChampionPool({ pool, onShowAll }: { pool: ChampionPoolEntry[]; onShowAll?: (() => void) | undefined }) {
  const sorted = poolByChampionRole(pool)
  const shown = sorted.slice(0, PREVIEW)
  const champions = new Set(pool.map((c) => c.championId)).size
  // Every row under the threshold: one notice instead of a tag on each row.
  const allLow = sorted.length > 0 && sorted.every((c) => isLowSample(c.games))
  return (
    <Panel id="pool-h" title="Champions" aside="Ranked · this season">
      {sorted.length === 0 ? (
        <p className="p-4 text-fg-sub">No champions played this season yet.</p>
      ) : (
        <>
          {allLow && (
            <LowSampleNotice className="seam-b">
              Every champion here has under {LOW_SAMPLE} games, so treat these as a guess for now.
            </LowSampleNotice>
          )}
          <ul>
            {shown.map((c) => {
              const low = !allLow && isLowSample(c.games)
              return (
                <li
                  key={`${c.role}-${c.championId}`}
                  className="grid grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 seam-b last:border-b-0"
                >
                  <ChampionIcon
                    championId={c.championId}
                    name={c.championName}
                    size={32}
                    link={{ href: champHref(c.championId, c.role), tabIndex: -1 }}
                  />
                  <span className="min-w-0 leading-tight">
                    <AppLink
                      href={champHref(c.championId, c.role)}
                      className="block truncate font-medium hover:underline"
                    >
                      {c.championName}
                    </AppLink>
                    <span className="block text-12 text-fg-faint">{roleLabel[c.role]}</span>
                  </span>
                  <span className="text-right leading-tight">
                    <span className={cn('block font-semibold', low && 'text-fg-sub')}>{pct(c.wins, c.games)}</span>
                    <span className="flex items-center justify-end gap-1.5 text-12 text-fg-faint">
                      {low && <LowSampleTag />}
                      {games(c.games)}
                    </span>
                  </span>
                </li>
              )
            })}
          </ul>
          {onShowAll && (
            <button
              type="button"
              onClick={onShowAll}
              className="w-full cursor-pointer py-2.5 label-caps text-12 text-accent seam-t hover:bg-raised-2 hover:text-fg"
            >
              Show all {champions}
            </button>
          )}
        </>
      )}
    </Panel>
  )
}
