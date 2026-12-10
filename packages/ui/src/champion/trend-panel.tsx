import type { History, PatchStat } from '@towerdive/shared'
import { useEffect, useRef, useState } from 'react'
import { Panel } from '../components/panel.tsx'
import { cn } from '../lib/utils.ts'
import { NoData, pc, wrOf } from '../stats/parts.tsx'
import { compact, Segmented } from '../tiers/parts.tsx'

type Metric = 'wr' | 'pr' | 'br'
type Rank = 'all' | 'emerald'
type Point = History['all'][number]
export type PatchStart = { patch: string; date: string }

const METRICS: { key: Metric; label: string; summary: string }[] = [
  { key: 'wr', label: 'Win rate', summary: 'Win rate' },
  { key: 'pr', label: 'Pick rate', summary: 'Pick rate' },
  { key: 'br', label: 'Ban rate', summary: 'Ban rate' },
]
const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const dfmt = (iso: string) => day.format(new Date(`${iso}T00:00:00Z`))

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
                    <Chart points={points} metric={m.key} label={m.summary} rank={rank} starts={patchStarts} />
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

const H = 110
const ML = 40
const MR = 14
const MT = 16
const MB = 22

function Chart({
  points,
  metric,
  label,
  rank,
  starts,
}: {
  points: Point[]
  metric: Metric
  label: string
  rank: Rank
  starts: PatchStart[] | undefined
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(0)
  const [hover, setHover] = useState<number | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    setW(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  const n = points.length
  const vals = points.map((p) => p[metric])
  const summary = n
    ? `${label} per day over ${n} days, ${rank === 'all' ? 'all ranks' : 'Emerald and above'}: ${vals[0]?.toFixed(1)}% to ${vals[n - 1]?.toFixed(1)}%, low ${Math.min(...vals).toFixed(1)}%, high ${Math.max(...vals).toFixed(1)}%.`
    : `${label}: no data`
  const iw = w - ML - MR
  const ih = H - MT - MB
  let lo = Math.min(...vals)
  let hi = Math.max(...vals)
  if (metric === 'wr') {
    lo = Math.min(lo, 50)
    hi = Math.max(hi, 50)
  }
  const pad = (hi - lo) * 0.15 || 1
  lo -= pad
  hi += pad
  const x = (i: number) => ML + (n > 1 ? i / (n - 1) : 0) * iw
  const y = (v: number) => MT + (1 - (v - lo) / (hi - lo)) * ih
  const ticks = [0, 1, 2, 3].map((i) => lo + ((hi - lo) / 3) * i)
  const every = w < 420 ? 14 : 7
  const boundaries = (starts ?? [])
    .map((s) => ({ patch: s.patch, i: points.findIndex((p) => p.date >= s.date) }))
    .filter((s) => s.i > 0)
  const last = n - 1
  const move = (clientX: number, left: number) =>
    setHover(Math.max(0, Math.min(last, Math.round(((clientX - left - ML) / iw) * last))))
  // End value sits above the point; below it when above would hit a patch label or the line arriving from higher up.
  const yEnd = y(vals[last] ?? 0)
  const hitsPatch = boundaries.some((s) => x(s.i) + 4 < x(last) && x(s.i) + 44 > x(last) - 44)
  const falling = n > 1 && (vals[last - 1] ?? 0) > (vals[last] ?? 0)
  const endBelow = (yEnd - 9 < MT + 12 || hitsPatch || falling) && yEnd + 16 < MT + ih + MB
  const endY = endBelow ? yEnd + 16 : yEnd - 9
  const hp = hover === null ? null : points[hover]
  return (
    <div
      ref={ref}
      className="relative"
      style={{ height: H }}
      // Keyboard step-through: arrows move a day, Home/End jump to the ends.
      tabIndex={n > 1 ? 0 : undefined}
      role="application"
      aria-label={n > 1 ? `${label} chart, use arrow keys to step through days` : undefined}
      onKeyDown={(e) => {
        const to =
          e.key === 'ArrowRight'
            ? Math.min(last, (hover ?? -1) + 1)
            : e.key === 'ArrowLeft'
              ? Math.max(0, (hover ?? 1) - 1)
              : e.key === 'Home'
                ? 0
                : e.key === 'End'
                  ? last
                  : null
        if (to === null) return
        e.preventDefault()
        setHover(to)
      }}
      onBlur={() => setHover(null)}
    >
      <span className="sr-only">{summary}</span>
      <span className="sr-only" aria-live="polite">
        {hp ? `${dfmt(hp.date)}, ${hp[metric].toFixed(1)}%, ${compact(hp.games)} games` : ''}
      </span>
      {w > 0 && n > 1 && (
        <svg
          aria-hidden="true"
          width={w}
          height={H}
          className="absolute inset-0 touch-pan-y overflow-visible"
          onPointerMove={(e) => move(e.clientX, e.currentTarget.getBoundingClientRect().left)}
          onPointerLeave={() => setHover(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={ML} x2={w - MR} y1={y(t)} y2={y(t)} className="stroke-seam" strokeWidth={1} />
              <text x={ML - 6} y={y(t) + 4} textAnchor="end" className={AXIS}>
                {t.toFixed(1)}%
              </text>
            </g>
          ))}
          {metric === 'wr' && (
            <line
              x1={ML}
              x2={w - MR}
              y1={y(50)}
              y2={y(50)}
              className="stroke-fg-faint"
              strokeDasharray="3 3"
              strokeWidth={1}
            />
          )}
          {boundaries.map((s) => (
            <g key={s.patch}>
              <line x1={x(s.i)} x2={x(s.i)} y1={MT} y2={MT + ih} className="stroke-seam-strong" strokeWidth={1} />
              <text x={x(s.i) + 4} y={MT - 4} className={AXIS}>
                {s.patch}
              </text>
            </g>
          ))}
          {points.map((p, i) =>
            i % every === 0 ? (
              <text key={p.date} x={x(i)} y={H - 4} textAnchor={i ? 'middle' : 'start'} className={AXIS}>
                {dfmt(p.date)}
              </text>
            ) : null,
          )}
          <path
            d={points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p[metric]).toFixed(1)}`).join('')}
            fill="none"
            className="stroke-fg"
            strokeWidth={2}
            strokeLinejoin="round"
          />
          <circle cx={x(last)} cy={y(vals[last] ?? 0)} r={4} className="fill-fg stroke-raised" strokeWidth={2} />
          <text
            x={x(last) - 6}
            y={endY}
            textAnchor="end"
            className={cn(AXIS, 'fill-fg [stroke-linejoin:round] [stroke-width:3px]')}
          >
            {(vals[last] ?? 0).toFixed(1)}%
          </text>
          {hp && hover !== null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={MT} y2={MT + ih} className="stroke-fg-faint" />
              <circle cx={x(hover)} cy={y(hp[metric])} r={4} className="fill-fg stroke-raised" strokeWidth={2} />
            </g>
          )}
          <rect x={ML} y={MT} width={iw} height={ih} fill="transparent" />
        </svg>
      )}
      {hp && hover !== null && (
        <div
          className="pointer-events-none absolute top-0 z-[3] rounded-[4px] bg-raised-2 px-2 py-1 text-12 whitespace-nowrap seam"
          style={{ left: Math.min(x(hover) + 8, Math.max(0, w - 168)) }}
        >
          {dfmt(hp.date)} · {hp[metric].toFixed(1)}% · {compact(hp.games)} games
        </div>
      )}
    </div>
  )
}

/** Axis text: faint, with a raised halo so it stays legible over a line. */
const AXIS = 'fill-fg-faint text-12 [paint-order:stroke] stroke-raised [stroke-width:4px]'
