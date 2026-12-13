import type { History } from '@towerdive/shared'
import { useState } from 'react'
import { CartesianGrid, LabelList, Line, LineChart, ReferenceLine, XAxis, YAxis } from 'recharts'
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '../components/chart.tsx'
import { compact } from '../tiers/parts.tsx'
import { TREND_H } from './trend-size.ts'

export type TrendMetric = 'wr' | 'pr' | 'br'
export type TrendPoint = History['all'][number]
export type TrendStart = { patch: string; date: string }

const YW = 48
const MR = 14
const MT = 18

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
export const dfmt = (iso: string) => day.format(new Date(`${iso}T00:00:00Z`))

/** Y range + 4 even ticks: the data padded by 15%, and 50% always inside for win rate. */
export function trendDomain(vals: number[], metric: TrendMetric) {
  let lo = Math.min(...vals)
  let hi = Math.max(...vals)
  if (metric === 'wr') {
    lo = Math.min(lo, 50)
    hi = Math.max(hi, 50)
  }
  const pad = (hi - lo) * 0.15 || 1
  lo -= pad
  hi += pad
  return { lo, hi, ticks: [0, 1, 2, 3].map((i) => lo + ((hi - lo) / 3) * i) }
}

/** Patch starts that fall inside the series (index > 0), as the date of the first point on or after the start. */
export function patchBoundaries(points: TrendPoint[], starts: TrendStart[] | undefined) {
  return (starts ?? [])
    .map((s) => ({ patch: s.patch, i: points.findIndex((p) => p.date >= s.date) }))
    .filter((s) => s.i > 0)
    .map((s) => ({ patch: s.patch, i: s.i, date: points[s.i]?.date ?? '' }))
}

/** One daily trend line on Recharts (lazy-loaded by TrendPanel). Arrow keys step through days (accessibilityLayer). */
export default function TrendChart({
  points,
  metric,
  label,
  rankLabel,
  starts,
}: {
  points: TrendPoint[]
  metric: TrendMetric
  label: string
  rankLabel: string
  starts: TrendStart[] | undefined
}) {
  const [w, setW] = useState(0)
  const n = points.length
  const last = n - 1
  const vals = points.map((p) => p[metric])
  const summary = n
    ? `${label} per day over ${n} days, ${rankLabel}: ${vals[0]?.toFixed(1)}% to ${vals[last]?.toFixed(1)}%, low ${Math.min(...vals).toFixed(1)}%, high ${Math.max(...vals).toFixed(1)}%.`
    : `${label}: no data`
  if (n < 2) {
    return (
      <div style={{ height: TREND_H }}>
        <span className="sr-only">{summary}</span>
      </div>
    )
  }
  const { lo, hi, ticks } = trendDomain(vals, metric)
  const boundaries = patchBoundaries(points, starts)
  const every = w > 0 && w < 420 ? 14 : 7
  const plotW = Math.max(1, w - YW - MR)
  // End value sits above the point; below it when above would hit a patch label or the line arriving from higher up.
  const hitsPatch = boundaries.some((s) => {
    const gap = ((last - s.i) / last) * plotW
    return gap > 4 && gap < 88
  })
  const falling = (vals[last - 1] ?? 0) > (vals[last] ?? 0)
  return (
    <div className="relative" style={{ height: TREND_H }}>
      <span className="sr-only">{summary}</span>
      <ChartContainer
        config={{ [metric]: { label, color: 'var(--fc-fg)' } }}
        className="aspect-auto h-full w-full justify-start [&_.recharts-wrapper]:touch-pan-y"
        initialDimension={{ width: 320, height: TREND_H }}
        onResize={(width) => setW(width)}
      >
        <LineChart accessibilityLayer data={points} margin={{ top: MT, right: MR, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--fc-seam)" />
          <XAxis
            dataKey="date"
            tickFormatter={dfmt}
            interval={every - 1}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 12 }}
          />
          <YAxis
            domain={[lo, hi]}
            ticks={ticks}
            tickFormatter={(v: number) => `${v.toFixed(1)}%`}
            width={YW}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 12 }}
          />
          {metric === 'wr' && <ReferenceLine y={50} stroke="var(--fc-fg-faint)" strokeDasharray="3 3" />}
          {boundaries.map((s) => (
            <ReferenceLine
              key={s.patch}
              x={s.date}
              stroke="var(--fc-seam-strong)"
              label={{ value: s.patch, position: 'insideTopLeft', fill: 'var(--fc-fg-faint)', fontSize: 12, dy: -16 }}
            />
          ))}
          <ChartTooltip
            cursor={{ stroke: 'var(--fc-fg-faint)' }}
            isAnimationActive={false}
            content={
              <ChartTooltipContent
                render={(d) => (
                  <>
                    <b className="font-semibold">{dfmt(String(d.date))}</b> · {Number(d[metric]).toFixed(1)}% ·{' '}
                    {compact(Number(d.games))} games
                  </>
                )}
              />
            }
          />
          <Line
            dataKey={metric}
            type="linear"
            stroke="var(--fc-fg)"
            strokeWidth={2}
            strokeLinejoin="round"
            isAnimationActive={false}
            activeDot={{ r: 4, fill: 'var(--fc-fg)', stroke: 'var(--fc-raised)', strokeWidth: 2 }}
            dot={(p) =>
              p.index === last && p.cx !== undefined && p.cy !== undefined ? (
                <circle
                  key="end"
                  cx={p.cx}
                  cy={p.cy}
                  r={4}
                  fill="var(--fc-fg)"
                  stroke="var(--fc-raised)"
                  strokeWidth={2}
                />
              ) : (
                <g key={p.index} />
              )
            }
          >
            <LabelList
              dataKey={metric}
              content={(p: { x?: unknown; y?: unknown; index?: number; value?: unknown }) => {
                if (p.index !== last) return null
                const x = Number(p.x)
                const y = Number(p.y)
                const below = (y - 9 < MT || hitsPatch || falling) && y + 16 < TREND_H - 22
                return (
                  <text
                    key="end-label"
                    x={x - 6}
                    y={below ? y + 16 : y - 9}
                    textAnchor="end"
                    fill="var(--fc-fg)"
                    fontSize={12}
                    stroke="var(--fc-raised)"
                    strokeWidth={3}
                    strokeLinejoin="round"
                    paintOrder="stroke"
                  >
                    {Number(p.value).toFixed(1)}%
                  </text>
                )
              }}
            />
          </Line>
        </LineChart>
      </ChartContainer>
    </div>
  )
}
