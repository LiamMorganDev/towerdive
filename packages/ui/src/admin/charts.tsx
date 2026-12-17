import type { AdminCrawlerHost, AdminSourceStatus, AdminSystem } from '@towerdive/shared'
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  XAxis,
  YAxis,
} from 'recharts'
import {
  type ChartConfig,
  ChartContainer,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from '../components/chart.tsx'
import { trendRows } from './crawler-logic.ts'
import { hm, num, weekdayDate } from './format.ts'

// The admin Recharts charts. One module so React.lazy loads Recharts only when an admin page needs a chart.

const tick = { fontSize: 11 }
const axis = { tickLine: false, tick, axisLine: { stroke: 'var(--color-seam)' } } as const

/** Sign-ups · 30 days (decision 5): daily bars, the last 7 days solid, the peak labelled, "Wed 9 Dec · 9 sign-ups". */
export function SignupsChart({ data }: { data: { date: string; count: number }[] }) {
  const rows = data.map((d, i) => ({ ...d, label: dayMonthShort(d.date), recent: i >= data.length - 7 }))
  const peak = rows.reduce((best, r, i) => (r.count > (rows[best]?.count ?? -1) ? i : best), 0)
  const config = { count: { label: 'Sign-ups', color: 'var(--color-accent)' } } satisfies ChartConfig
  return (
    <ChartContainer
      config={config}
      className="aspect-auto h-[220px] w-full"
      initialDimension={{ width: 560, height: 220 }}
    >
      <BarChart accessibilityLayer data={rows} margin={{ top: 18, right: 4, left: -8, bottom: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" interval={6} {...axis} />
        <YAxis allowDecimals={false} {...axis} axisLine={false} width={44} />
        <ChartTooltip
          cursor={{ fill: 'color-mix(in oklab, var(--color-accent) 8%, transparent)' }}
          content={
            <ChartTooltipContent
              render={(d) => (
                <>
                  <b className="font-semibold">{weekdayDate(`${d.date}T12:00:00`)}</b> · {String(d.count)}{' '}
                  {d.count === 1 ? 'sign-up' : 'sign-ups'}
                </>
              )}
            />
          }
        />
        <Bar dataKey="count" fill="var(--color-count)" radius={[2, 2, 0, 0]} isAnimationActive={false}>
          {rows.map((r) => (
            <Cell key={r.date} fillOpacity={r.recent ? 0.95 : 0.4} />
          ))}
          <LabelList
            dataKey="count"
            content={(p) =>
              p.index === peak && rows[peak] && rows[peak].count > 0 ? (
                <text
                  x={Number(p.x) + Number(p.width) / 2}
                  y={Number(p.y) - 5}
                  textAnchor="middle"
                  fontSize={11}
                  className="fill-fg"
                >
                  Peak {num(rows[peak].count)}
                </text>
              ) : null
            }
          />
        </Bar>
      </BarChart>
    </ChartContainer>
  )
}

const dayMonthShort = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

/** A 30-day sparkline with a hover popover ("9 Dec · 4 sign-ups"). `null` points are gaps. */
export function Spark({
  data,
  what,
  tone = 'accent',
}: {
  data: { date: string; n: number | null }[]
  /** "sign-ups", "services OK" */
  what: string
  tone?: 'accent' | 'warn'
}) {
  const rows = data.map((d) => ({ ...d, label: dayMonthShort(d.date) }))
  const config = { n: { label: what, color: `var(--color-${tone})` } } satisfies ChartConfig
  return (
    // Decorative: the figure above already says the number and its trend in text.
    <div aria-hidden="true">
      <ChartContainer config={config} className="aspect-auto h-10 w-full" initialDimension={{ width: 200, height: 40 }}>
        <LineChart accessibilityLayer={false} data={rows} margin={{ top: 4, right: 4, left: 4, bottom: 4 }}>
          <ChartTooltip
            cursor={{ stroke: 'var(--color-seam-strong)' }}
            content={
              <ChartTooltipContent
                render={(d) => (
                  <>
                    <b className="font-semibold">{String(d.label)}</b> ·{' '}
                    {d.n == null ? 'no data' : `${String(d.n)} ${what}`}
                  </>
                )}
              />
            }
          />
          <Line
            dataKey="n"
            type="monotone"
            stroke="var(--color-n)"
            strokeWidth={1.5}
            dot={false}
            activeDot={{ r: 3, fill: 'var(--color-n)', stroke: 'var(--color-raised)' }}
            connectNulls
            isAnimationActive={false}
          />
        </LineChart>
      </ChartContainer>
    </div>
  )
}

/** One source's 7 days: runs ok (win) stacked under failed (loss), weekday ticks, "Mon 7 Dec · 4 runs ok, 0 failed". */
export function SourceBars({ days }: { days: AdminSourceStatus['days'] }) {
  const rows = days.map((d) => ({
    ...d,
    wd: new Date(`${d.date}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short' }),
  }))
  const config = {
    ok: { label: 'Runs ok', color: 'var(--color-win)' },
    failed: { label: 'Failed', color: 'var(--color-loss)' },
  } satisfies ChartConfig
  return (
    <ChartContainer
      config={config}
      className="aspect-auto h-[84px] w-full"
      initialDimension={{ width: 180, height: 84 }}
    >
      <BarChart accessibilityLayer data={rows} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
        <XAxis
          dataKey="wd"
          interval={0}
          tickLine={false}
          axisLine={{ stroke: 'var(--color-seam)' }}
          tick={{ fontSize: 10 }}
        />
        <YAxis hide />
        <ChartTooltip
          cursor={{ fill: 'color-mix(in oklab, var(--color-fg) 6%, transparent)' }}
          content={
            <ChartTooltipContent
              render={(d) => (
                <>
                  <b className="font-semibold">{weekdayDate(`${d.date}T12:00:00`)}</b> · {String(d.ok)}{' '}
                  {d.ok === 1 ? 'run' : 'runs'} ok, {String(d.failed)} failed
                </>
              )}
            />
          }
        />
        <Bar dataKey="ok" stackId="a" fill="var(--color-ok)" isAnimationActive={false} />
        <Bar dataKey="failed" stackId="a" fill="var(--color-failed)" radius={[2, 2, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ChartContainer>
  )
}

/** Throughput · last 24 h: completed as an area, failed as a line with dots, hourly ticks every 3 h. */
export function ThroughputChart({ data }: { data: AdminSystem['throughput'] }) {
  const rows = data.map((d) => ({ ...d, label: hm(d.hour) }))
  const config = {
    completed: { label: 'Done', color: 'var(--color-accent)' },
    failed: { label: 'Failed', color: 'var(--color-loss)' },
  } satisfies ChartConfig
  return (
    <ChartContainer
      config={config}
      className="aspect-auto h-[220px] w-full"
      initialDimension={{ width: 560, height: 220 }}
    >
      <ComposedChart accessibilityLayer data={rows} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" interval={2} {...axis} />
        <YAxis allowDecimals={false} {...axis} axisLine={false} width={44} />
        <Legend verticalAlign="top" align="right" height={24} content={<ChartLegendContent />} />
        <ChartTooltip
          cursor={{ stroke: 'var(--color-seam-strong)' }}
          content={
            <ChartTooltipContent
              render={(d) => (
                <>
                  <b className="font-semibold">{String(d.label)}</b> · {String(d.completed)} done, {String(d.failed)}{' '}
                  failed
                </>
              )}
            />
          }
        />
        <Area
          dataKey="completed"
          type="monotone"
          stroke="var(--color-completed)"
          fill="color-mix(in oklab, var(--color-completed) 13%, transparent)"
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 4 }}
          isAnimationActive={false}
        />
        <Line
          dataKey="failed"
          type="monotone"
          stroke="var(--color-failed)"
          strokeWidth={2}
          dot={{ r: 2.5, fill: 'var(--color-failed)' }}
          activeDot={{ r: 4 }}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ChartContainer>
  )
}

/**
 * Riot budget, last 24 h for one host: crawler (accent) under on-demand (fg-sub) calls per 2 minutes, hourly averages,
 * a dashed line at the crawler cap (70), Y ticks 0 / 70 / 100, X ticks first hour / middle / "now".
 */
export function RiotTrendChart({ series }: { series: NonNullable<AdminCrawlerHost['series']> }) {
  const { rows, ticks } = trendRows(series)
  const config = {
    crawler: { label: 'Crawler', color: 'var(--color-accent)' },
    onDemand: { label: 'On-demand', color: 'var(--color-fg-sub)' },
  } satisfies ChartConfig
  return (
    <ChartContainer config={config} className="aspect-auto h-24 w-full" initialDimension={{ width: 320, height: 96 }}>
      <ComposedChart accessibilityLayer data={rows} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="tick"
          ticks={ticks}
          interval={0}
          tickLine={false}
          axisLine={false}
          tick={(p) => (
            <text
              className="fill-fg-faint"
              x={Number(p.x)}
              y={Number(p.y) + 3}
              fontSize={10}
              textAnchor={p.index === 0 ? 'start' : p.index === ticks.length - 1 ? 'end' : 'middle'}
            >
              {String(p.payload.value)}
            </text>
          )}
          padding={{ left: 0, right: 0 }}
        />
        <YAxis
          ticks={[0, 70, 100]}
          interval={0}
          domain={[0, 100]}
          allowDataOverflow
          width={26}
          tickLine={false}
          axisLine={false}
          tick={(p) => (
            <text className="fill-fg-faint" x={Number(p.x)} y={Number(p.y) + 3} fontSize={10} textAnchor="end">
              {String(p.payload.value)}
            </text>
          )}
        />
        <ReferenceLine y={70} stroke="var(--color-fg)" strokeDasharray="4 3" />
        <ChartTooltip
          cursor={{ stroke: 'var(--color-seam-strong)' }}
          content={
            <ChartTooltipContent
              render={(d) => (
                <>
                  <b className="font-semibold">{String(d.at)}</b> · crawler {String(d.crawler)}, on-demand{' '}
                  {String(d.onDemand)} calls / 2 min (hour average)
                </>
              )}
            />
          }
        />
        <Area
          dataKey="crawler"
          stackId="calls"
          type="linear"
          stroke="none"
          fill="var(--color-crawler)"
          fillOpacity={0.85}
          activeDot={false}
          isAnimationActive={false}
        />
        <Area
          dataKey="onDemand"
          stackId="calls"
          type="linear"
          stroke="none"
          fill="var(--color-onDemand)"
          fillOpacity={0.5}
          activeDot={false}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ChartContainer>
  )
}
