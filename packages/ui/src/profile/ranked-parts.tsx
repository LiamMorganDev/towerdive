import type { LpPoint, PastRank, Rank } from '@towerdive/shared'
import type { ReactNode } from 'react'
import { Panel } from '../components/panel.tsx'
import { ChampionIcon } from '../components/riot-art.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { TIER_COLOUR } from '../lib/tier-colour.ts'
import { cn } from '../lib/utils.ts'
import {
  arrow,
  byChampion,
  type ChampionLp,
  type Day,
  dayLabel,
  form,
  type LpSide,
  perWinLoss,
  QUEUE_NAME,
  type RangeStats,
  type RankedQueue,
  type RankedRange,
  rankLabel,
  signed,
} from './ranked-model.ts'

const cap = 'label-caps text-11 text-fg-faint'
const fig = 'font-label text-20 leading-tight font-bold'

/** ▲ +21 / ▼ −18 in win/loss colour; the arrow is decoration, the sign carries it for screen readers. */
export function DeltaFigure({ n, suffix = '', className }: { n: number; suffix?: string; className?: string }) {
  return (
    <span className={cn(n >= 0 ? 'text-win' : 'text-loss', className)}>
      <span aria-hidden="true">{arrow(n)} </span>
      {signed(n)}
      {suffix}
    </span>
  )
}

/** A queue toggle card (decision 3 B): tier disc, caps queue label, rank + LP or Unranked. */
export function QueueCard({
  queue,
  rank,
  selected,
  onSelect,
}: {
  queue: RankedQueue
  rank: Rank | null
  selected: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        'flex min-h-14 cursor-pointer items-center gap-2.5 rounded-fc bg-raised py-2 pr-3.5 pl-2.5 text-left seam transition-colors duration-150 hover:bg-raised-2',
        selected && 'border-accent shadow-[inset_0_0_0_1px_var(--color-accent)]',
      )}
    >
      <span
        aria-hidden="true"
        style={rank ? { background: TIER_COLOUR[rank.tier] } : undefined}
        className={cn(
          'grid size-[34px] shrink-0 place-items-center rounded-full font-label text-14 font-bold',
          rank ? 'text-accent-ink' : 'bg-seam text-fg-faint',
        )}
      >
        {rank ? rank.tier.charAt(0) : '–'}
      </span>
      <span className="min-w-0 leading-tight">
        <span className={cn('block', cap)}>{QUEUE_NAME[queue]}</span>
        {/* Wraps before "· LP" on narrow phones rather than truncating the LP away. */}
        <span className="block">
          {rank ? (
            <>
              {rankLabel(rank)} <span className="whitespace-nowrap">· {rank.lp} LP</span>
            </>
          ) : (
            'Unranked'
          )}
        </span>
      </span>
    </button>
  )
}

/** Decision 4 A: big tier-coloured rank, LP, net LP chip, record. */
export function Headline({
  rank,
  queue,
  range,
  stats,
}: {
  rank: Rank | null
  queue: RankedQueue
  range: RankedRange
  stats: RangeStats
}) {
  if (!rank)
    return (
      <div className="flex flex-wrap items-end gap-x-4 gap-y-1.5">
        <span className="font-label text-40 leading-[0.95] font-bold text-fg-sub">Unranked</span>
        <span className="font-label text-20 font-semibold text-fg-sub">{QUEUE_NAME[queue]}</span>
      </div>
    )
  const games = stats.wins + stats.losses
  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-1.5">
      <span className="font-label text-40 leading-[0.95] font-bold" style={{ color: TIER_COLOUR[rank.tier] }}>
        {rankLabel(rank)}
      </span>
      <span className="font-label text-20 font-semibold text-fg-sub">{rank.lp} LP</span>
      {stats.net !== null && (
        <span className="inline-flex items-center rounded-[4px] px-2 py-0.5 text-13 font-semibold seam">
          <DeltaFigure n={stats.net} suffix={` LP ${range === '30d' ? 'in 30 days' : 'this season'}`} />
        </span>
      )}
      {games > 0 && (
        <span className="text-fg-sub">
          {stats.wins}W {stats.losses}L · {Math.round((100 * stats.wins) / games)}%
        </span>
      )}
    </div>
  )
}

const Cell = ({ label, children, sub }: { label: string; children: ReactNode; sub?: ReactNode }) => (
  <div className="min-w-0">
    <div className={cap}>{label}</div>
    <div className={fig}>{children}</div>
    {sub && <div className="text-12 text-fg-faint">{sub}</div>}
  </div>
)
const Dash = () => (
  <span className="text-fg-faint">
    —<span className="sr-only">Not tracked yet</span>
  </span>
)

/** Without a past rank, Current leads a two-column grid on every screen. */
export function SeasonPanel({
  rank,
  queue,
  stats,
  points,
  lastSeason,
}: {
  rank: Rank | null
  queue: RankedQueue
  stats: RangeStats
  points: number
  lastSeason: PastRank | null
}) {
  const tracked = points >= 2
  const games = stats.wins + stats.losses
  return (
    <Panel title="Season" aside={QUEUE_NAME[queue]}>
      <div className={cn('grid grid-cols-2 gap-4 p-4', lastSeason ? 'sm:grid-cols-3' : '[&>:first-child]:col-span-2')}>
        <Cell label="Current">
          {rank ? (
            <>
              <span style={{ color: TIER_COLOUR[rank.tier] }}>{rankLabel(rank)}</span>{' '}
              <span className="text-fg-sub">{rank.lp} LP</span>
            </>
          ) : (
            <span className="text-fg-sub">Unranked</span>
          )}
        </Cell>
        <Cell label="Record" sub={games ? `${Math.round((100 * stats.wins) / games)}% win rate` : undefined}>
          {games ? `${stats.wins}W ${stats.losses}L` : '0 games'}
        </Cell>
        <Cell label="Peak" sub={tracked && stats.peak ? dayLabel(stats.peak.at) : undefined}>
          {tracked && stats.peak ? rankLabel(stats.peak) : <Dash />}
        </Cell>
        {lastSeason && <Cell label="Last season">{rankLabel(lastSeason)}</Cell>}
        <Cell label="Since start" sub={stats.start && rank ? `since ${dayLabel(stats.start.at)}` : undefined}>
          {tracked && rank && stats.net !== null ? <DeltaFigure n={stats.net} suffix=" LP" /> : <Dash />}
        </Cell>
        <Cell label="Tracked" sub={rank && points ? `${stats.games.length} games` : undefined}>
          {rank && points ? `${points} ${points === 1 ? 'point' : 'points'}` : <Dash />}
        </Cell>
      </div>
    </Panel>
  )
}

/** Rolling average, drawn into a 130×44 box. */
function Spark({ values, colour }: { values: number[]; colour: string }) {
  if (values.length < 2) return <div className="h-11" />
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const pts = values
    .map((v, i) => `${(i * 128) / (values.length - 1) + 1},${40 - ((v - lo) / (hi - lo || 1)) * 36}`)
    .join(' ')
  return (
    <svg width="130" height="44" aria-hidden="true" className="block">
      <polyline points={pts} fill="none" stroke={colour} strokeWidth={2} strokeLinejoin="round" />
    </svg>
  )
}

function SideFigure({ label, side, colour }: { label: string; side: LpSide; colour: string }) {
  return (
    <div className="min-w-0">
      <div className={cap}>{label}</div>
      {side.avg === null ? (
        <div className="font-label text-[calc(34px*var(--fs))] leading-none font-bold text-fg-faint">—</div>
      ) : (
        <DeltaFigure n={side.avg} className="font-label text-[calc(34px*var(--fs))] leading-none font-bold" />
      )}
      <Spark values={side.trend} colour={colour} />
      <div className="text-12 text-fg-faint">{side.note}</div>
    </div>
  )
}

/** Decision 14 A: per win / per loss, exact per-game LP only. */
export function WinLossPanel({ points }: { points: LpPoint[] }) {
  const { win, loss, games } = perWinLoss(points)
  return (
    <Panel title="LP per win / loss" aside={`${games} ${games === 1 ? 'game' : 'games'} with exact LP`}>
      <div className="grid grid-cols-2 gap-4 p-4">
        <SideFigure label="Per win" side={win} colour="var(--color-win)" />
        <SideFigure label="Per loss" side={loss} colour="var(--color-loss)" />
      </div>
    </Panel>
  )
}

function ChampColumn({ title, rows, empty }: { title: string; rows: ChampionLp[]; empty: string }) {
  return (
    <div className="min-w-0">
      <h3 className={cn(cap, 'mb-1.5')}>{title}</h3>
      {rows.length === 0 && <p className="py-1.5 text-13 text-fg-faint seam-t">{empty}</p>}
      <ul>
        {rows.map((c) => (
          <li key={c.championId} className="flex items-center gap-2 py-1.5 seam-t">
            <ChampionIcon championId={c.championId} name={c.championName} size={28} />
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate">{c.championName}</span>
              <span className="block text-12 text-fg-faint">
                {c.games} {c.games === 1 ? 'game' : 'games'}
              </span>
            </span>
            <DeltaFigure n={c.net} className={fig} />
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Decision 15 C: climbing / dropping, top 3 each. */
export function ChampionLpPanel({ points }: { points: LpPoint[] }) {
  const { climbing, dropping } = byChampion(points)
  return (
    <Panel title="LP by champion" aside="exact LP only">
      <div className="grid gap-4 p-4 sm:grid-cols-2">
        <ChampColumn title="Climbing on" rows={climbing} empty="No champion up yet" />
        <ChampColumn title="Dropping on" rows={dropping} empty="No champion down" />
      </div>
    </Panel>
  )
}

function DayCard({ title, day }: { title: string; day: Day }) {
  return (
    <div className="grid justify-items-start gap-1 rounded-fc bg-raised-2 p-2.5">
      <span className={cap}>{title}</span>
      <DeltaFigure n={day.net} suffix=" LP" className="font-label text-[calc(26px*var(--fs))] leading-none font-bold" />
      <span className="text-12 text-fg-faint">
        {dayLabel(day.at)} · {day.wins}W {day.games - day.wins}L
      </span>
    </div>
  )
}

/** Decision 16 D: streak, last 10, best and worst local day. */
export function FormPanel({ points }: { points: LpPoint[] }) {
  const f = form(points)
  const games = points.reduce((a, p) => a + p.games.length, 0)
  if (!f.streak) return null
  const win = f.streak.result === 'WIN'
  return (
    <Panel title="Ranked form" aside={`${games} ranked ${games === 1 ? 'game' : 'games'}`}>
      <div className="p-4">
        <div className="flex flex-wrap items-center gap-4">
          <span className={cn('font-label text-30 leading-none font-bold', win ? 'text-win' : 'text-loss')}>
            {win ? 'W' : 'L'}
            {f.streak.length}
          </span>
          <span className="text-fg-sub">
            {f.streak.length}-{win ? 'win' : 'loss'} streak
          </span>
          <span
            role="img"
            aria-label={`Last ${f.last10.length}: ${f.last10.map((r) => (r === 'WIN' ? 'W' : 'L')).join(' ')}`}
            className="flex items-center gap-1"
          >
            {f.last10.map((r, i) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: results are positional
                key={i}
                className={cn(
                  'inline-block size-2.5',
                  r === 'WIN' ? 'rounded-full bg-win' : 'scale-[.85] rotate-45 bg-loss',
                )}
              />
            ))}
          </span>
        </div>
        {f.best && f.worst && (
          <div className="mt-3 grid grid-cols-2 gap-4">
            <DayCard title="Best day" day={f.best} />
            <DayCard title="Worst day" day={f.worst} />
          </div>
        )}
      </div>
    </Panel>
  )
}

/** Decision 20 A: every panel keeps its shape while loading. */
export function RankedTabSkeleton() {
  const panel = (title: string, h: number) => (
    <Panel title={title} busy>
      <div className="p-4">
        <Skeleton style={{ height: h }} />
      </div>
    </Panel>
  )
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex gap-2.5">
          <Skeleton className="h-14 w-40 rounded-fc" />
          <Skeleton className="h-14 w-40 rounded-fc" />
        </div>
        <Skeleton className="h-7 w-40" />
      </div>
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start">
        <div className="contents lg:flex lg:flex-col lg:gap-4">
          <Skeleton className="h-10 w-64 max-lg:order-1" />
          <div className="max-lg:order-3">{panel('Season', 118)}</div>
          <div className="max-lg:order-4">{panel('LP per win / loss', 118)}</div>
        </div>
        <div className="contents lg:flex lg:flex-col lg:gap-4">
          <div className="max-lg:order-2">{panel('LP history', 288)}</div>
          <div className="max-lg:order-5">{panel('LP by champion', 150)}</div>
          <div className="max-lg:order-6">{panel('Ranked form', 120)}</div>
        </div>
      </div>
    </div>
  )
}
