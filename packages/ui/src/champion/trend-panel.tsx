import type { History, PatchStat } from '@towerdive/shared'
import { lazy, Suspense, useState } from 'react'
import { Panel } from '../components/panel.tsx'
import { cn } from '../lib/utils.ts'
import { NoData, pc, wrOf } from '../stats/parts.tsx'
import { compact, Segmented } from '../tiers/parts.tsx'
import { TREND_H } from './trend-size.ts'

type Metric = 'wr' | 'pr' | 'br'
type Rank = 'all' | 'emerald'
export type PatchStart = { patch: string; date: string }

const METRICS: { key: Metric; label: string; summary: string }[] = [
  { key: 'wr', label: 'Win rate', summary: 'Win rate' },
  { key: 'pr', label: 'Pick rate', summary: 'Pick rate' },
  { key: 'br', label: 'Ban rate', summary: 'Ban rate' },
]
// Recharts loads only when a champion page renders a chart.
const TrendChart = lazy(() => import('./trend-chart.tsx'))

/** Patch comparison line + three small daily charts (win / pick / ban) with the patch boundary marked. */
export function TrendPanel({
  patches,
  history,
  patchStarts,
}: {
  /** This role's stored patches. */
  patches: PatchStat[]
  history: History
  patchStarts?: PatchStart[] | undefined
}) {
  const [rank, setRank] = useState<Rank>('emerald')
  const [now, prev] = patches
  const points = rank === 'all' ? history.all : history.emerald_plus
  const hasHistory = history.all.length > 0 || history.emerald_plus.length > 0
  const delta = now && prev?.games && now.games ? wrOf(now) - wrOf(prev) : null
  return (
    <Panel title="Patch & trend" aside={hasHistory ? 'lolalytics · daily, 35 days' : undefined}>
      {!now && !hasHistory ? (
        <NoData />
      ) : (
        <div className="@container flex flex-col gap-4 p-4">
          {now && (
            <div className="text-13">
              Patch {now.patch} · Emerald+ {pc(wrOf(now))}{' '}
              {delta !== null && prev && (
                <span
                  className={cn(
                    'inline-flex items-center gap-1 text-12',
                    Math.abs(delta) < 0.05 ? 'text-fg-faint' : delta > 0 ? 'text-win' : 'text-loss',
                  )}
                >
                  <span aria-hidden="true">{Math.abs(delta) < 0.05 ? '±' : delta > 0 ? '▲' : '▼'}</span>
                  <span className="sr-only">{delta > 0 ? 'up ' : delta < 0 ? 'down ' : ''}</span>
                  {Math.abs(delta).toFixed(1)}
                  <span className="text-fg-faint">vs {prev.patch}</span>
                </span>
              )}
              <span className="sr-only">
                {' '}
                {compact(now.games)} games{prev ? `, ${prev.patch}: ${compact(prev.games)}` : ''}.
              </span>
            </div>
          )}
          {hasHistory ? (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
                <Segmented
                  label="Rank"
                  value={rank}
                  options={[
                    { value: 'all', label: 'All ranks' },
                    { value: 'emerald', label: 'Emerald+' },
                  ]}
                  onChange={setRank}
                />
              </div>
              <div className="grid gap-3 @min-[700px]:grid-cols-3">
                {METRICS.map((m) => (
                  <div key={m.key}>
                    <div className="label-caps text-11 text-fg-faint">{m.label}</div>
                    <Suspense fallback={<div aria-hidden="true" style={{ height: TREND_H }} />}>
                      <TrendChart
                        points={points}
                        metric={m.key}
                        label={m.summary}
                        rankLabel={rank === 'all' ? 'all ranks' : 'Emerald and above'}
                        starts={patchStarts}
                      />
                    </Suspense>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="rounded-fc bg-raised px-4 py-2.5 text-13 text-fg-sub seam">
              No daily trend for this yet. Only lolalytics tracks it day by day.
            </p>
          )}
        </div>
      )}
    </Panel>
  )
}
