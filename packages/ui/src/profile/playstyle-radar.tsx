import type { Playstyle, PlaystyleAxis } from '@towerdive/shared'
import { type ReactNode, useState } from 'react'
import { LowSampleTag } from '../components/low-sample.tsx'
import { Panel } from '../components/panel.tsx'
import { games as fmtGames, roleLabel } from '../lib/format.ts'
import { isLowSample } from '../lib/sample.ts'
import { cn } from '../lib/utils.ts'

const CX = 145
const CY = 135
const RADIUS = 90
const RINGS = [25, 50, 75, 100] as const

function polar(index: number, total: number, pct: number): [number, number] {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / total
  const r = (pct / 100) * RADIUS
  return [CX + r * Math.cos(angle), CY + r * Math.sin(angle)]
}

function polygonPoints(values: number[]): string {
  return values
    .map((v, i) =>
      polar(i, values.length, v)
        .map((n) => n.toFixed(1))
        .join(','),
    )
    .join(' ')
}

/**
 * Six-axis Summoner's Rift playstyle radar (SPEC §3.1): single accent polygon against a dashed 50-ring calibrated
 * to the player's main role, split with a 6-axis breakdown list and an in-chart detail bar for the selected axis.
 */
export function PlaystyleRadar({
  playstyle,
  games,
  notice,
  compact = false,
}: {
  playstyle: Playstyle
  games: number
  notice: ReactNode
  /** Bento hero mode: radar + traits + interactive detail bar stacked vertically without the side list. */
  compact?: boolean
}) {
  const [selected, setSelected] = useState(0)
  const { axes, role, traits } = playstyle
  if (games === 0 || axes.length === 0 || !role) return null

  const low = isLowSample(games)
  const roleName = roleLabel[role]
  const activeIndex = selected < axes.length ? selected : 0
  const activeAxis = axes[activeIndex] as PlaystyleAxis

  return (
    <Panel
      id="playstyle-h"
      title={compact ? 'Playstyle shape' : 'Playstyle'}
      aside={
        <span className="inline-flex items-center gap-2">
          {low && <LowSampleTag />}
          <span>{compact ? `${roleName} scale · 50 = typical` : `Last ${fmtGames(games)} · ${roleName} scale`}</span>
        </span>
      }
      className={compact ? 'flex h-full flex-col' : undefined}
    >
      {notice}
      <div
        className={cn(
          'grid grid-cols-1',
          !compact && 'md:grid-cols-[minmax(260px,340px)_minmax(0,1fr)]',
          compact && 'flex-1',
        )}
      >
        <div
          className={cn(
            'flex flex-col items-center justify-center gap-2.5 px-4 py-4',
            !compact && 'max-md:seam-b md:seam-r',
          )}
        >
          <RadarSvg axes={axes} activeIndex={activeIndex} onSelect={setSelected} />

          <div className="flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1 text-12 text-fg-sub">
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="size-2 rounded-full bg-accent" />
              Your {roleName} games
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="w-3.5 border-t-2 border-dashed border-fg-faint" />
              Typical {roleName} (50)
            </span>
          </div>

          {traits.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {traits.map((t, i) => (
                <span
                  key={t}
                  className={cn(
                    'rounded-[3px] border px-2 py-0.5 label-caps text-11',
                    i === 0 ? 'border-accent/40 bg-accent/15 text-accent' : 'border-seam-strong bg-raised-2 text-fg',
                  )}
                >
                  {t}
                </span>
              ))}
            </div>
          )}

          <div className="flex w-full items-center justify-between gap-3 rounded-fc border border-seam-strong bg-ground px-3 py-2 text-12">
            <div className="min-w-0">
              <div className="truncate font-semibold text-fg">
                {activeAxis.label} · <span className="font-normal text-fg-sub">{activeAxis.raw}</span>
              </div>
              <div className="truncate text-11 text-fg-faint">{activeAxis.note}</div>
            </div>
            <div className="shrink-0 text-right whitespace-nowrap">
              <span className="font-semibold text-win">W {activeAxis.winRaw}</span>
              <span className="mx-1 text-fg-faint">/</span>
              <span className="font-semibold text-loss">L {activeAxis.lossRaw}</span>
            </div>
          </div>
        </div>

        {!compact && (
          <ul className="flex flex-col">
            {axes.map((ax, i) => {
              const active = i === activeIndex
              return (
                <li key={ax.id} className="seam-t first:border-t-0">
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelected(i)}
                    onMouseEnter={() => setSelected(i)}
                    className={cn(
                      'flex w-full cursor-pointer flex-col gap-1 px-4 py-2.5 text-left transition-colors duration-150 hover:bg-raised-2 focus-visible:bg-raised-2 focus-visible:outline-none',
                      active && 'bg-raised-2 shadow-[inset_3px_0_0_var(--fc-accent)]',
                    )}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="min-w-0 truncate">
                        <span className="font-semibold text-fg">{ax.label}</span>
                        <span className="text-12 text-fg-sub"> · {ax.raw}</span>
                      </div>
                      <span
                        className={cn('font-label text-20 leading-none font-bold', low ? 'text-fg-sub' : 'text-fg')}
                      >
                        {ax.score}
                      </span>
                    </div>
                    <div className="h-[5px] w-full overflow-hidden rounded-[3px] bg-seam">
                      <div
                        className="h-full rounded-[3px] bg-accent transition-[width] duration-200 motion-reduce:transition-none"
                        style={{ width: `${ax.score}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-11 text-fg-faint">
                      <span className="truncate">{ax.note}</span>
                      <span className="shrink-0 whitespace-nowrap">
                        <span className="font-semibold text-win">W {ax.winRaw}</span>
                        {' · '}
                        <span className="font-semibold text-loss">L {ax.lossRaw}</span>
                      </span>
                    </div>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </Panel>
  )
}

function RadarSvg({
  axes,
  activeIndex,
  onSelect,
}: {
  axes: PlaystyleAxis[]
  activeIndex: number
  onSelect: (index: number) => void
}) {
  const n = axes.length
  const shapePoints = polygonPoints(axes.map((a) => a.score))

  return (
    <svg
      viewBox="0 0 290 270"
      role="img"
      aria-label={`Playstyle radar: ${axes.map((a) => `${a.label} ${a.score}`).join(', ')}`}
      className="block h-auto w-full max-w-[290px] overflow-visible"
    >
      {RINGS.map((pct) => {
        const baseline = pct === 50
        return (
          <polygon
            key={pct}
            points={polygonPoints(axes.map(() => pct))}
            fill="none"
            stroke={baseline ? 'var(--fc-fg-faint)' : 'var(--fc-seam)'}
            strokeWidth={baseline ? 1.5 : 1}
            strokeDasharray={baseline ? '4 3' : undefined}
          />
        )
      })}

      {axes.map((ax, i) => {
        const [x, y] = polar(i, n, 100)
        const active = i === activeIndex
        return (
          <line
            key={ax.id}
            x1={CX}
            y1={CY}
            x2={x.toFixed(1)}
            y2={y.toFixed(1)}
            stroke={active ? 'var(--fc-accent)' : 'var(--fc-seam)'}
            strokeWidth={active ? 1.6 : 1}
            opacity={active ? 0.9 : 0.7}
          />
        )
      })}

      <polygon
        points={shapePoints}
        fill="color-mix(in srgb, var(--fc-accent) 20%, transparent)"
        stroke="var(--fc-accent)"
        strokeWidth={2.2}
      />

      {axes.map((ax, i) => {
        const [x, y] = polar(i, n, ax.score)
        const [lx, ly] = polar(i, n, 122)
        const active = i === activeIndex
        const anchor = Math.abs(lx - CX) < 12 ? 'middle' : lx > CX ? 'start' : 'end'
        return (
          // biome-ignore lint/a11y/useSemanticElements: SVG vertex inside <svg> cannot be an HTML <button>
          <g
            key={ax.id}
            role="button"
            tabIndex={0}
            aria-label={`${ax.label}: ${ax.score} out of 100 (${ax.raw})`}
            aria-pressed={active}
            onClick={() => onSelect(i)}
            onMouseEnter={() => onSelect(i)}
            onFocus={() => onSelect(i)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onSelect(i)
              }
            }}
            className="cursor-pointer outline-none"
          >
            {active && <circle cx={x.toFixed(1)} cy={y.toFixed(1)} r={9} fill="var(--fc-accent)" opacity={0.25} />}
            <circle
              cx={x.toFixed(1)}
              cy={y.toFixed(1)}
              r={active ? 4.5 : 3.5}
              fill="var(--fc-accent)"
              stroke="var(--fc-ground)"
              strokeWidth={1.5}
            />
            <text
              x={lx.toFixed(1)}
              y={(ly + 4).toFixed(1)}
              textAnchor={anchor}
              fill={active ? 'var(--fc-fg)' : 'var(--fc-fg-sub)'}
              fontSize={12}
              fontWeight={active ? 700 : 600}
              letterSpacing="0.06em"
              className="font-label uppercase select-none"
            >
              {ax.label}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
