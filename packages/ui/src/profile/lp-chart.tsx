import { type LpGame, type LpPoint, tierSchema } from '@towerdive/shared'
import { X } from 'lucide-react'
import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { ResultMark } from '../components/result-mark.tsx'
import { ChampionIcon, ItemIcon } from '../components/riot-art.tsx'
import { roleLabel } from '../lib/format.ts'
import { TIER_COLOUR } from '../lib/tier-colour.ts'
import { cn } from '../lib/utils.ts'
import {
  arrow,
  crossing,
  dateTimeLabel,
  dayLabel,
  divisionChanges,
  ladder,
  rankAt,
  rankLabel,
  rankShort,
  signed,
} from './ranked-model.ts'

/** Below this container width the chart is the phone chart: 220px tall, tap → card. */
const PHONE_W = 640
const PAD = { l: 44, r: 14, t: 22, b: 24 }
const MASTER_AT = tierSchema.options.indexOf('MASTER') * 400

export type LpChartProps = {
  points: LpPoint[]
  queueName: string
  /** Restarts the draw-in (queue/range change); hover and resize don't. */
  drawKey: string
  /** Opens a single-game point's match; omitted = points aren't clickable. */
  onOpen?: ((game: LpGame, point: LpPoint) => void) | undefined
}

const k = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n))
const tierOf = (L: number) => rankAt(L).tier

/**
 * The Ranked tab's LP line (approved mock 2026-12-16): tier bands, division rules, win/loss/multi/no-game markers on a
 * true time axis; hover popover (desktop), tap card (phone), arrow keys + Enter. Lazy chunk (ranked-tab.tsx).
 */
export default function LpChart({ points, queueName, drawKey, onOpen }: LpChartProps) {
  const box = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(0)
  const [active, setActive] = useState<number | null>(null)
  const [pinned, setPinned] = useState(false)
  const statusId = useId()
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.round(e?.contentRect.width ?? 0)))
    ro.observe(el)
    setW(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  // A new queue or range is a new line: drop the hovered point.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on drawKey only
  useEffect(() => {
    setActive(null)
    setPinned(false)
  }, [drawKey])

  const phone = w > 0 && w < PHONE_W
  const H = phone ? 220 : 320
  const iw = Math.max(1, w - PAD.l - PAD.r)
  const ih = H - PAD.t - PAD.b
  const L = points.map(ladder)
  const lo = Math.floor((Math.min(...L) - 25) / 100) * 100
  const hi = Math.ceil((Math.max(...L) + 25) / 100) * 100
  const y = (v: number) => PAD.t + ih * (1 - (v - lo) / (hi - lo))
  const t0 = Date.parse(points[0]?.at ?? '')
  const t1 = Date.parse(points.at(-1)?.at ?? '')
  const xs = points.map((p) => PAD.l + (iw * (Date.parse(p.at) - t0)) / Math.max(1, t1 - t0))
  const cur = active === null ? null : (points[active] ?? null)
  const first = points[0]
  const last = points.at(-1)

  const nearest = (clientX: number, svg: SVGSVGElement) => {
    const r = svg.getBoundingClientRect()
    const x = ((clientX - r.left) * w) / r.width
    let best = 0
    xs.forEach((v, i) => {
      if (Math.abs(v - x) < Math.abs((xs[best] ?? 0) - x)) best = i
    })
    return best
  }
  const open = (i: number | null) => {
    const p = i === null ? null : points[i]
    const g = p?.games[0]
    if (p && g && p.games.length === 1 && onOpen) onOpen(g, p)
  }

  const summary =
    first && last
      ? `${queueName} LP history, ${points.length} points from ${rankLabel(first)} ${first.lp} LP on ${dayLabel(first.at)} to ${rankLabel(last)} ${last.lp} LP on ${dayLabel(last.at)}. Arrow keys step through points${onOpen ? ', Enter opens a game' : ''}.`
      : `${queueName} LP history`

  return (
    <div ref={box} className="relative touch-pan-y">
      {w > 0 && (
        <svg
          role="img"
          aria-label={summary}
          aria-describedby={statusId}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: keyboard-steppable chart (arrows, Enter, Esc)
          tabIndex={0}
          width={w}
          height={H}
          viewBox={`0 0 ${w} ${H}`}
          className={cn(
            'block rounded-[2px] outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent',
            onOpen && !phone && cur?.games.length === 1 && 'cursor-pointer',
          )}
          onPointerMove={(e) => {
            if (phone && e.pointerType !== 'mouse') return
            if (pinned) return
            const i = nearest(e.clientX, e.currentTarget)
            if (i !== active) setActive(i)
          }}
          onPointerLeave={() => !pinned && !phone && setActive(null)}
          onPointerDown={(e) => {
            if (!phone) return
            setActive(nearest(e.clientX, e.currentTarget))
            setPinned(true)
          }}
          onClick={() => !phone && open(active)}
          onKeyDown={(e) => {
            const n = points.length
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              e.preventDefault()
              const step = e.key === 'ArrowRight' ? 1 : -1
              setActive(active === null ? n - 1 : Math.max(0, Math.min(n - 1, active + step)))
            } else if (e.key === 'Enter') open(active)
            else if (e.key === 'Escape') {
              setActive(null)
              setPinned(false)
            }
          }}
          onBlur={() => !pinned && setActive(null)}
        >
          <Static points={points} xs={xs} y={y} lo={lo} hi={hi} iw={iw} ih={ih} H={H} drawKey={drawKey} />
          {cur && active !== null && (
            <g>
              {phone && (
                <line
                  x1={xs[active]}
                  x2={xs[active]}
                  y1={PAD.t}
                  y2={PAD.t + ih}
                  stroke="var(--color-accent)"
                  strokeOpacity={0.6}
                />
              )}
              <Marker p={cur} x={xs[active] ?? 0} y={y(ladder(cur))} big />
            </g>
          )}
        </svg>
      )}
      {w === 0 && <div style={{ height: 320 }} />}
      <span id={statusId} role="status" className="sr-only">
        {cur ? pointText(cur) : ''}
      </span>
      {cur && active !== null && (
        <Popover
          x={xs[active] ?? 0}
          y={y(ladder(cur))}
          w={w}
          H={H}
          tap={phone}
          onClose={() => {
            setActive(null)
            setPinned(false)
          }}
        >
          <PointDetail
            p={cur}
            tap={phone}
            onOpen={onOpen && cur.games.length === 1 && cur.games[0] ? () => open(active) : undefined}
          />
        </Popover>
      )}
      <table className="sr-only">
        <caption>{queueName} LP history</caption>
        <thead>
          <tr>
            <th>Date</th>
            <th>Rank</th>
            <th>Change</th>
            <th>Games</th>
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.at}>
              <td>{dayLabel(p.at)}</td>
              <td>
                {rankLabel(p)} {p.lp} LP
              </td>
              <td>{p.delta === null ? 'Start' : `${signed(p.delta)} LP`}</td>
              <td>{p.games.map((g) => `${g.result === 'WIN' ? 'Win' : 'Loss'} on ${g.championName}`).join(', ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Everything that doesn't change on hover: bands, grid, axes, rules, line, markers. */
function Static({
  points,
  xs,
  y,
  lo,
  hi,
  iw,
  ih,
  H,
  drawKey,
}: {
  points: LpPoint[]
  xs: number[]
  y: (v: number) => number
  lo: number
  hi: number
  iw: number
  ih: number
  H: number
  drawKey: string
}) {
  const clip = useId()
  const L = points.map(ladder)
  const bands: ReactNode[] = []
  for (let t = Math.floor(lo / 400); t * 400 < hi; t++) {
    const a = Math.max(lo, t * 400)
    // Master, Grandmaster and Challenger share one band from Master 0.
    const b = t * 400 >= MASTER_AT ? hi : Math.min(hi, t * 400 + 400)
    const tier = tierOf(t * 400)
    bands.push(
      <g key={`b${t}`}>
        <rect x={PAD.l} y={y(b)} width={iw} height={y(a) - y(b)} fill={TIER_COLOUR[tier]} fillOpacity={0.09} />
        <text
          x={PAD.l + iw - 4}
          y={y(b) + 14}
          textAnchor="end"
          fill={TIER_COLOUR[tier]}
          className="label-caps text-12"
          opacity={0.9}
        >
          {tier}
        </text>
      </g>,
    )
    if (t * 400 >= MASTER_AT) break
  }
  const grid: ReactNode[] = []
  for (let v = lo; v <= hi; v += 100) {
    const master = v >= MASTER_AT
    const tierLine = v % 400 === 0 && v <= MASTER_AT
    grid.push(
      <line
        key={`g${v}`}
        x1={PAD.l}
        x2={PAD.l + iw}
        y1={y(v)}
        y2={y(v)}
        stroke={tierLine ? 'var(--color-seam-strong)' : 'var(--color-seam)'}
        strokeDasharray={tierLine ? undefined : '3 4'}
      />,
    )
    if (v < hi) {
      const r = rankAt(v)
      grid.push(
        <text
          key={`y${v}`}
          x={PAD.l - 6}
          y={master ? y(v) + 4 : y(v + 50) + 4}
          textAnchor="end"
          fill={TIER_COLOUR[r.tier]}
          className="text-11"
        >
          {master ? `${v - MASTER_AT} LP` : rankShort(r)}
        </text>,
      )
    }
  }
  if (hi >= MASTER_AT && hi % 100 === 0)
    grid.push(
      <text key="ytop" x={PAD.l - 6} y={y(hi) + 4} textAnchor="end" fill={TIER_COLOUR.MASTER} className="text-11">
        {hi - MASTER_AT} LP
      </text>,
    )
  // Five evenly spaced dates; the first anchored start, the last end.
  const t0 = Date.parse(points[0]?.at ?? '')
  const t1 = Date.parse(points.at(-1)?.at ?? '')
  const ticks = [0, 1, 2, 3, 4].map((i) => {
    const t = t0 + ((t1 - t0) * i) / 4
    return (
      <text
        key={`x${i}`}
        x={PAD.l + (iw * i) / 4}
        y={H - 6}
        textAnchor={i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}
        className="fill-fg-faint text-11"
      >
        {dayLabel(new Date(t).toISOString())}
      </text>
    )
  })
  const changes = divisionChanges(points)
  let lastLabel = -Infinity
  const rules = changes.map((c) => {
    const x = xs[c.i] ?? 0
    const label = x - lastLabel >= 60
    if (label) lastLabel = x
    return (
      <g key={`r${c.i}`}>
        <line
          x1={x}
          x2={x}
          y1={PAD.t}
          y2={PAD.t + ih}
          stroke={TIER_COLOUR[c.tier]}
          strokeOpacity={0.55}
          strokeDasharray="2 3"
        />
        {label && (
          <text x={x + 3} y={PAD.t - 6} fill={TIER_COLOUR[c.tier]} className="text-10">
            {c.up ? '▲' : '▼'} {rankShort(c)}
          </text>
        )}
      </g>
    )
  })
  let solid = ''
  let dashed = ''
  for (let i = 1; i < points.length; i++) {
    const seg = `M${xs[i - 1]} ${y(L[i - 1] ?? 0)}L${xs[i]} ${y(L[i] ?? 0)}`
    if (points[i]?.kind === 'game') solid += seg
    else dashed += seg
  }
  return (
    <g>
      {bands}
      {grid}
      {ticks}
      {rules}
      <clipPath id={clip}>
        <rect
          key={drawKey}
          x={0}
          y={0}
          width={PAD.l + iw + PAD.r}
          height={H}
          className="origin-left motion-safe:animate-[fc-lp-draw_800ms_ease-out]"
        />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        <path
          d={solid}
          fill="none"
          stroke="var(--color-fg)"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <path
          d={dashed}
          fill="none"
          stroke="var(--color-fg)"
          strokeWidth={2}
          strokeDasharray="4 4"
          strokeLinecap="round"
        />
        {points.map((p, i) => (
          <Marker key={p.at} p={p} x={xs[i] ?? 0} y={y(L[i] ?? 0)} count={points.length < 40} />
        ))}
      </g>
    </g>
  )
}

/** Win = round dot, loss = diamond (Win conditions shapes); several games = hollow square; no game / start = grey ring. */
function Marker({ p, x, y, big, count }: { p: LpPoint; x: number; y: number; big?: boolean; count?: boolean }) {
  const r = big ? 6 : 4
  if (p.kind === 'multi')
    return (
      <g>
        <rect
          x={x - r}
          y={y - r}
          width={2 * r}
          height={2 * r}
          fill="var(--color-raised)"
          stroke="var(--color-fg-sub)"
          strokeWidth={1.5}
        />
        {(big || count) && (
          <text x={x} y={y + 3.5} textAnchor="middle" className="fill-fg text-[calc(9px*var(--fs))]">
            {p.games.length}
          </text>
        )}
      </g>
    )
  if (p.kind !== 'game')
    return <circle cx={x} cy={y} r={r} fill="var(--color-raised)" stroke="var(--color-fg-faint)" strokeWidth={1.5} />
  return p.games[0]?.result === 'LOSS' ? (
    <rect
      x={x - r}
      y={y - r}
      width={2 * r}
      height={2 * r}
      transform={`rotate(45 ${x} ${y})`}
      fill="var(--color-loss)"
    />
  ) : (
    <circle cx={x} cy={y} r={r} fill="var(--color-win)" />
  )
}

/** 280px card beside the point, flipping sides at the edge (desktop); a pinned full-width card (phone). */
function Popover({
  x,
  y,
  w,
  H,
  tap,
  onClose,
  children,
}: {
  x: number
  y: number
  w: number
  H: number
  tap: boolean
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure when the point or its content changes
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const pw = el.offsetWidth
    const ph = el.offsetHeight
    if (tap) setPos({ left: 8, top: Math.max(4, y - ph - 16) })
    else {
      const left = x + 14 + pw > w - 4 ? x - 14 - pw : x + 14
      setPos({ left: Math.max(4, left), top: Math.max(-ph + 30, Math.min(y - ph / 2, H - 30)) })
    }
  }, [x, y, w, H, tap, children])
  return (
    <div
      ref={ref}
      style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: 0 }}
      className={cn(
        'absolute z-20 rounded-fc bg-raised-2 px-3 py-2.5 text-13 ring-1 ring-seam-strong',
        tap ? 'right-2 pr-10' : 'pointer-events-none w-[280px]',
      )}
    >
      {children}
      {tap && (
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="absolute top-1.5 right-1.5 grid size-8 cursor-pointer place-items-center rounded-fc text-fg-faint hover:text-fg"
        >
          <X aria-hidden="true" className="size-[18px]" />
        </button>
      )}
    </div>
  )
}

const Delta = ({ n, className }: { n: number; className?: string }) => (
  <span className={cn('font-semibold whitespace-nowrap', n >= 0 ? 'text-win' : 'text-loss', className)}>
    <span aria-hidden="true">{arrow(n)} </span>
    {signed(n)} LP
  </span>
)

/** What a point says, for the live region (keyboard stepping). */
function pointText(p: LpPoint): string {
  const rank = `${rankLabel(p)} ${p.lp} LP`
  if (p.kind === 'start') return `Tracking started, ${rank}, ${dayLabel(p.at)}`
  if (p.kind === 'nogame') return `LP change, no ranked game: ${signed(p.delta ?? 0)} LP to ${rank}, ${dayLabel(p.at)}`
  if (p.kind === 'multi') return `${p.games.length} games: ${signed(p.delta ?? 0)} LP to ${rank}, ${dayLabel(p.at)}`
  const g = p.games[0]
  return `${g?.result === 'WIN' ? 'Victory' : 'Defeat'} on ${g?.championName}: ${signed(p.delta ?? 0)} LP to ${rank}, ${dayLabel(p.at)}`
}

/** The popover / tap card body for one point (decisions 10, 11). */
export function PointDetail({ p, tap, onOpen }: { p: LpPoint; tap: boolean; onOpen?: (() => void) | undefined }) {
  const title = 'flex items-center justify-between gap-2 font-label text-15 font-semibold tracking-[0.02em]'
  const rankAfter = (
    <>
      → <span style={{ color: TIER_COLOUR[p.tier] }}>{rankLabel(p)}</span> {p.lp} LP
    </>
  )
  if (p.kind === 'start')
    return (
      <>
        <div className={title}>Tracking started</div>
        <div className="text-12 text-fg-faint">
          {rankLabel(p)} {p.lp} LP · {dayLabel(p.at)}
        </div>
      </>
    )
  if (p.kind === 'nogame')
    return (
      <>
        <div className={title}>
          <span>LP change, no ranked game</span>
          <Delta n={p.delta ?? 0} />
        </div>
        <div className="text-12 text-fg-faint">
          {rankAfter} · {dayLabel(p.at)}. Riot adjusted LP between refreshes.
        </div>
      </>
    )
  if (p.kind === 'multi') {
    const wins = p.games.filter((g) => g.result === 'WIN').length
    return (
      <>
        <div className={title}>
          <span>
            {p.games.length} games · {wins}W {p.games.length - wins}L
          </span>
          <Delta n={p.delta ?? 0} />
        </div>
        <div className="text-12 text-fg-faint">
          {rankAfter} · {dayLabel(p.at)} · played without the app, so LP per game isn't known
        </div>
        <ul className="mt-1.5">
          {p.games.map((g) => (
            <li key={g.matchId} className="flex items-center gap-2 py-1.5 seam-t first:border-t-0">
              <ResultMark result={g.result} />
              <ChampionIcon championId={g.championId} name={g.championName} size={28} />
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate">
                  {g.championName}
                  {g.role && ` · ${roleLabel[g.role]}`}
                </span>
                <span className="block text-12 text-fg-faint">
                  {g.kills}/{g.deaths}/{g.assists} · {Math.round(g.durationSec / 60)}m
                </span>
              </span>
              <span className="text-12 text-fg-faint">{g.result === 'WIN' ? 'Win' : 'Loss'}</span>
            </li>
          ))}
        </ul>
      </>
    )
  }
  const g = p.games[0]
  if (!g) return null
  const min = g.durationSec / 60
  const kda = g.deaths === 0 ? 'Perfect' : `${((g.kills + g.assists) / g.deaths).toFixed(1)} KDA`
  const cross = crossing(p)
  return (
    <>
      <div className={title}>
        <span className={cn('inline-flex items-center gap-1.5', g.result === 'WIN' ? 'text-win' : 'text-loss')}>
          <span
            aria-hidden="true"
            className={cn(
              'inline-block bg-current',
              g.result === 'WIN' ? 'size-2 rounded-full' : 'size-[7px] rotate-45',
            )}
          />
          {g.result === 'WIN' ? 'Victory' : 'Defeat'}
        </span>
        <Delta n={p.delta ?? 0} />
      </div>
      <div className="mb-1.5 text-12 text-fg-faint">
        {rankAfter}
        {cross && (
          <>
            {' · '}
            <b style={{ color: TIER_COLOUR[p.tier] }}>{cross}</b>
          </>
        )}
      </div>
      <div className="flex items-center gap-2 py-1.5">
        <ChampionIcon championId={g.championId} name={g.championName} size={28} />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate">
            {g.championName}
            {g.role && ` · ${roleLabel[g.role]}`}
          </span>
          <span className="block text-12 text-fg-faint">
            {g.kills}/{g.deaths}/{g.assists} · {kda}
          </span>
        </span>
        <span className="flex shrink-0 gap-[3px]">
          {g.items.slice(0, 6).map((id, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: item slots are positional
            <ItemIcon key={i} itemId={id} size={18} />
          ))}
        </span>
      </div>
      <div className="text-12 text-fg-faint">
        CS {g.cs} ({(g.cs / min).toFixed(1)}/min) · {k(g.damage)} damage
      </div>
      <div className="text-12 text-fg-faint">
        {dateTimeLabel(g.playedAt)} · {Math.round(min)}m
      </div>
      {onOpen &&
        (tap ? (
          <button
            type="button"
            onClick={onOpen}
            className="mt-2 h-11 w-full cursor-pointer rounded-fc bg-accent label-caps text-13 text-accent-ink"
          >
            View game
          </button>
        ) : (
          <div className="mt-1.5 text-12 text-accent">Click to open the game</div>
        ))}
    </>
  )
}
