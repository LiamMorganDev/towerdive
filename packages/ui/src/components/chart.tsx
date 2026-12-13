import * as React from 'react'
import * as RechartsPrimitive from 'recharts'
import { cn } from '../lib/utils.ts'

// shadcn Chart (Recharts 3), themed from the --fc-* tokens: chart colours come from `config` (CSS vars), the tooltip
// is the same small popover as the rest of the app. Import this file lazily (React.lazy) so Recharts only loads on
// /admin and the champion page.

export type ChartConfig = Record<string, { label?: React.ReactNode; color?: string }>

const ChartContext = React.createContext<{ config: ChartConfig } | null>(null)

function useChart() {
  const ctx = React.useContext(ChartContext)
  if (!ctx) throw new Error('useChart must be used inside <ChartContainer />')
  return ctx
}

/** Sets `--color-<key>` for each config entry; series use `var(--color-<key>)`. */
function ChartStyle({ id, config }: { id: string; config: ChartConfig }) {
  const rows = Object.entries(config).filter(([, c]) => c.color)
  if (rows.length === 0) return null
  return (
    <style
      // biome-ignore lint/security/noDangerouslySetInnerHtml: CSS from our own config, not user input
      dangerouslySetInnerHTML={{
        __html: `[data-chart="${id}"]{${rows.map(([k, c]) => `--color-${k}:${c.color};`).join('')}}`,
      }}
    />
  )
}

function ChartContainer({
  id,
  className,
  children,
  config,
  initialDimension = { width: 320, height: 160 },
  onResize,
  ...props
}: React.ComponentProps<'div'> & {
  config: ChartConfig
  children: React.ComponentProps<typeof RechartsPrimitive.ResponsiveContainer>['children']
  initialDimension?: { width: number; height: number }
  /** Called with the container's pixel size (for width-dependent ticks). */
  onResize?: (width: number, height: number) => void
}) {
  const uid = React.useId()
  const chartId = `chart-${id ?? uid.replace(/:/g, '')}`
  return (
    <ChartContext value={{ config }}>
      <div
        data-slot="chart"
        data-chart={chartId}
        className={cn(
          'flex aspect-video justify-center text-12 outline-none',
          // Axis text faint, grid on the seam colour, no focus box around the chart (the keyboard layer has its own).
          '[&_.recharts-cartesian-axis-tick_text]:fill-fg-faint [&_.recharts-cartesian-grid_line]:stroke-seam',
          '[&_.recharts-curve.recharts-tooltip-cursor]:stroke-fg-faint [&_.recharts-layer]:outline-hidden',
          '[&_.recharts-reference-line_[stroke="#ccc"]]:stroke-seam-strong [&_.recharts-surface]:outline-hidden [&_.recharts-wrapper]:outline-hidden',
          className,
        )}
        {...props}
      >
        <ChartStyle id={chartId} config={config} />
        <RechartsPrimitive.ResponsiveContainer initialDimension={initialDimension} {...(onResize && { onResize })}>
          {children}
        </RechartsPrimitive.ResponsiveContainer>
      </div>
    </ChartContext>
  )
}

const ChartTooltip = RechartsPrimitive.Tooltip

type TipRow = { name?: unknown; dataKey?: unknown; value?: unknown; color?: string; payload?: Record<string, unknown> }

/** The popover: title line, then one row per series (swatch, label, value). `render` replaces the rows for one-line popovers. */
function ChartTooltipContent({
  active,
  payload,
  label,
  className,
  hideLabel = false,
  labelFormatter,
  valueFormatter,
  render,
}: {
  active?: boolean
  payload?: readonly TipRow[]
  label?: unknown
  className?: string
  hideLabel?: boolean
  labelFormatter?: (label: unknown, payload: readonly TipRow[]) => React.ReactNode
  valueFormatter?: (value: unknown, name: string) => React.ReactNode
  /** Whole popover content from the hovered datum, e.g. `(d) => <><b>{d.date}</b> · {d.n} sign-ups</>`. */
  render?: (datum: Record<string, unknown>, payload: readonly TipRow[]) => React.ReactNode
}) {
  const { config } = useChart()
  if (!active || !payload?.length) return null
  const first = payload[0]
  const box = cn(
    'rounded-[4px] bg-raised-2 px-2.5 py-1.5 text-12 leading-snug whitespace-nowrap text-fg ring-1 ring-seam-strong',
    className,
  )
  if (render) return <div className={box}>{render(first?.payload ?? {}, payload)}</div>
  return (
    <div className={cn(box, 'grid gap-1')}>
      {!hideLabel && (
        <div className="font-semibold">{labelFormatter ? labelFormatter(label, payload) : String(label ?? '')}</div>
      )}
      {payload.map((p) => {
        const key = String(p.dataKey ?? p.name ?? 'value')
        const name = String(config[key]?.label ?? p.name ?? key)
        return (
          <div key={key} className="flex items-center gap-2">
            <span aria-hidden="true" className="size-2 rounded-full" style={{ background: p.color }} />
            <span className="text-fg-sub">{name}</span>
            <span className="ml-auto pl-3 font-semibold tabular-nums">
              {valueFormatter ? valueFormatter(p.value, name) : String(p.value)}
            </span>
          </div>
        )
      })}
    </div>
  )
}

const ChartLegend = RechartsPrimitive.Legend

function ChartLegendContent({
  payload,
  className,
}: {
  payload?: readonly { value?: unknown; dataKey?: unknown; color?: string }[]
  className?: string
}) {
  const { config } = useChart()
  if (!payload?.length) return null
  return (
    <div className={cn('flex flex-wrap items-center justify-end gap-4 text-12 text-fg-sub', className)}>
      {payload.map((p) => {
        const key = String(p.dataKey ?? p.value ?? '')
        return (
          <div key={key} className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2 rounded-full" style={{ background: p.color }} />
            {config[key]?.label ?? String(p.value)}
          </div>
        )
      })}
    </div>
  )
}

export { ChartContainer, ChartLegend, ChartLegendContent, ChartStyle, ChartTooltip, ChartTooltipContent }
