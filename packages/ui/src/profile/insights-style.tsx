import {
  type Insights,
  isSummonersRiftQueue,
  type MatchSummary,
  type Profile,
  queueFilterOf,
  type Rank,
  type Role,
  type SeasonCard as Season,
  type SrQueueFilter,
  type SrQueueSliceKey,
  type TopChampion,
} from '@towerdive/shared'
import { ChevronDown } from 'lucide-react'
import { Collapsible } from 'radix-ui'
import { type ReactNode, useState } from 'react'
import { Panel } from '../components/panel.tsx'
import { ChampionIcon, RankEmblem } from '../components/riot-art.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { duration, games as fmtGames, pct, queueFilterLabel, rankName, record, roleLabel } from '../lib/format.ts'
import { isLowSample } from '../lib/sample.ts'
import { cn } from '../lib/utils.ts'
import { Segmented } from '../tiers/parts.tsx'
import { HabitsForm, LaneMatchups, SideSplit } from './insights.tsx'
import { COLLAPSE, PatchDrift, WinConditions } from './insights-more.tsx'
import { PlaystyleRadar } from './playstyle-radar.tsx'
import { SeasonCard } from './season-card.tsx'
import { ProvingGames, WinLevers } from './win-levers.tsx'

const SR_FILTER_ORDER: SrQueueSliceKey[] = ['RANKED_SOLO', 'RANKED_FLEX', 'NORMAL', 'CLASH']
const ROLE_ORDER: Role[] = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']
const TOP_CHAMPS_LIMIT = 5

const ROLE_BAR_BG: Record<Role, string> = {
  TOP: 'bg-loss',
  JUNGLE: 'bg-win',
  MIDDLE: 'bg-accent',
  BOTTOM: 'bg-warn',
  UTILITY: 'bg-fg-sub',
}

function playTimeLabel(totalSec: number): string {
  const mins = Math.round(totalSec / 60)
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

function signedPoints(delta: number, suffix: string): { text: string; dir: 'up' | 'down' | 'flat' } {
  const r = Math.round(delta)
  if (r > 0) return { text: `+${r}${suffix}`, dir: 'up' }
  if (r < 0) return { text: `\u2212${Math.abs(r)}${suffix}`, dir: 'down' }
  return { text: `0${suffix}`, dir: 'flat' }
}

function signedFloat(delta: number): { text: string; dir: 'up' | 'down' | 'flat' } {
  const r = Number(delta.toFixed(2))
  if (r > 0) return { text: `+${r.toFixed(2)}`, dir: 'up' }
  if (r < 0) return { text: `\u2212${Math.abs(r).toFixed(2)}`, dir: 'down' }
  return { text: '0.00', dir: 'flat' }
}

function signedDuration(deltaSec: number): string {
  const s = Math.round(deltaSec)
  if (s === 0) return '0:00'
  return `${s > 0 ? '+' : '\u2212'}${duration(Math.abs(s))}`
}

/**
 * Full OP.GG Style-inspired Insights tab (1200px bento grid):
 * queue filter bar → Radar-First Bento Hero → Role & Class Share | Top Champions →
 * Side Stats | Patch Drift → Activity Patterns & Form → 7-Metric Strip → Win Levers | Win Conditions → Lane Matchups.
 */
export function InsightsTab({ profile }: { profile: Profile }) {
  const [queue, setQueue] = useState<SrQueueFilter>('ALL')
  const slices = profile.insightsByQueue
  const queueOptions: { value: SrQueueFilter; label: string }[] = slices
    ? [
        { value: 'ALL', label: 'All SR' },
        ...SR_FILTER_ORDER.filter((k) => Boolean(slices[k])).map((k) => ({
          value: k as SrQueueFilter,
          label: queueFilterLabel[k],
        })),
      ]
    : []

  const activeQueue: SrQueueFilter = queue !== 'ALL' && slices?.[queue] ? queue : 'ALL'
  const activeInsights: Insights =
    activeQueue === 'ALL' ? profile.insights : (slices?.[activeQueue]?.insights ?? profile.insights)
  const activeLevers = activeQueue === 'ALL' ? profile.levers : (slices?.[activeQueue]?.levers ?? profile.levers)

  const srMatches = profile.matches.filter((m) => {
    if (!isSummonersRiftQueue(m.queue)) return false
    return activeQueue === 'ALL' ? true : queueFilterOf(m.queue) === activeQueue
  })

  if (profile.insights.games === 0) {
    return (
      <>
        <SeasonCard profile={profile} />
        <Panel title="Play style">
          <p className="p-4 text-fg-sub">
            Insights read your own games for patterns: playstyle shape, recent form, roles and champions, side split,
            activity patterns, lane matchups, win levers and patches. Play a few Summoner's Rift games and they fill in
            here.
          </p>
        </Panel>
      </>
    )
  }

  const notice = activeInsights.games < 10 && (
    <p className="bg-warn/8 px-4 py-2 text-13 text-fg-sub seam-b">
      Only {fmtGames(activeInsights.games)} in, so treat these as a guess for now.
    </p>
  )

  return (
    <>
      <SeasonCard profile={profile} />

      {queueOptions.length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented
            label="Filter insights by queue"
            value={activeQueue}
            options={queueOptions}
            onChange={(v) => setQueue(v as SrQueueFilter)}
          />
          <span className="text-12 text-fg-faint">Summoner's Rift queues · up to 100 stored games</span>
        </div>
      )}

      <StyleHeroBento insights={activeInsights} rank={profile.rank} season={profile.season} notice={notice} />

      <RoleClassAndChampions insights={activeInsights} matches={srMatches} asOf={profile.asOf} notice={notice} />

      <div className="grid items-start gap-4 md:grid-cols-2 lg:gap-5">
        <SideSplit insights={activeInsights} notice={notice} />
        <PatchDrift patches={activeInsights.patches} matches={srMatches} asOf={profile.asOf} notice={notice} />
      </div>

      <HabitsForm insights={activeInsights} matches={srMatches} notice={notice} />

      <PerformanceMetricsStrip insights={activeInsights} />

      <div className="grid items-start gap-4 md:grid-cols-2 lg:gap-5">
        <WinLevers levers={activeLevers} insights={activeInsights} matches={srMatches} asOf={profile.asOf} />
        <WinConditions conditions={activeInsights.winConditions} notice={notice} />
      </div>

      <LaneMatchups matchups={activeInsights.matchups} matches={srMatches} asOf={profile.asOf} notice={notice} />
    </>
  )
}

/** A strip of `n` stat tiles (label, big figure, sub line), as in Play style / Recent performance / Performance metrics. */
function SkeletonTiles({ n, className }: { n: number; className: string }) {
  return (
    <div className={cn('grid', className)}>
      {Array.from({ length: n }, (_, i) => `t-${i}`).map((k, i) => (
        <div key={k} className={cn('flex flex-col gap-2 px-4 py-3', i > 0 && 'seam-l')}>
          <Skeleton className="h-2.5 w-12" />
          <Skeleton className="h-6 w-14" />
          <Skeleton className="h-2.5 w-16" />
        </div>
      ))}
    </div>
  )
}

/** A bar chart's columns: value on top, bar, label under. */
function SkeletonBars({ heights }: { heights: number[] }) {
  return (
    <div className="flex h-[124px] items-end justify-around gap-2 px-4 pb-3">
      {heights.map((h, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder bars
        <span key={i} className="flex flex-col items-center gap-1.5">
          <Skeleton className="h-3 w-7" />
          <Skeleton className="w-9 rounded-[3px]" style={{ height: h }} />
          <Skeleton className="h-2.5 w-10" />
        </span>
      ))}
    </div>
  )
}

/** Rows led by an optional champion icon, a title over a sub line, and a big figure right. */
function SkeletonRowList({ n, icon }: { n: number; icon?: boolean }) {
  return (
    <ul>
      {Array.from({ length: n }, (_, i) => `r-${i}`).map((k, i) => (
        <li key={k} className={cn('flex items-center gap-3 px-4 py-3', i > 0 && 'seam-t')}>
          {icon && <Skeleton className="size-7 shrink-0 rounded-[4px]" />}
          <span className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-2.5 w-36" />
          </span>
          <Skeleton className="h-6 w-12" />
        </li>
      ))}
    </ul>
  )
}

/** Loading: the Insights tab's own panels in their real grid, each body shaped like its content. */
export function InsightsSkeleton() {
  const pair = 'grid items-start gap-4 md:grid-cols-2 lg:gap-5'
  return (
    <>
      <Panel title="Season" busy>
        <div className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-3">
          {['Current', 'Season', 'Peak', 'Last season', 'Since tracking'].map((l) => (
            <div key={l}>
              <div className="text-11 text-fg-faint">{l}</div>
              <Skeleton className="mt-1.5 h-[18px] w-28" />
            </div>
          ))}
        </div>
      </Panel>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-[30px] w-60 rounded-fc" />
        <Skeleton className="h-3 w-56" />
      </div>
      <div className="grid items-stretch gap-4 md:grid-cols-2 lg:gap-5">
        <div className="flex flex-col gap-4 lg:gap-5">
          <Panel title="Play style" busy>
            <SkeletonTiles n={4} className="grid-cols-2 sm:grid-cols-4" />
          </Panel>
          <Panel title="Recent performance" busy className="flex-1">
            <SkeletonTiles n={4} className="grid-cols-2 sm:grid-cols-4" />
          </Panel>
        </div>
        <Panel title="Playstyle shape" busy className="flex h-full flex-col">
          <div className="grid flex-1 place-items-center gap-4 p-6">
            {/* The radar is a hexagon. */}
            <Skeleton
              className="aspect-[1.15] w-full max-w-[240px] rounded-none"
              style={{ clipPath: 'polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)' }}
            />
            <Skeleton className="h-11 w-full rounded-fc" />
          </div>
        </Panel>
      </div>
      <div className={pair}>
        <Panel title="Role & class share" busy>
          <div className="flex flex-col gap-4 p-4">
            <Skeleton className="h-2.5 w-full" />
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="flex flex-col gap-1.5 rounded-fc p-2.5 seam">
                  <Skeleton className="h-2.5 w-10" />
                  <Skeleton className="h-5 w-9" />
                  <Skeleton className="h-2.5 w-12" />
                </div>
              ))}
            </div>
            {['w-4/5', 'w-1/4', 'w-[6%]', 'w-[4%]'].map((w) => (
              <div key={w} className="flex items-center gap-3">
                <Skeleton className="h-3 w-16 shrink-0" />
                <span className="flex-1">
                  <Skeleton className={cn('h-1.5', w)} />
                </span>
                <Skeleton className="h-3 w-7" />
              </div>
            ))}
          </div>
        </Panel>
        <Panel title="Top champions" busy>
          <SkeletonRowList n={5} icon />
          <div className="px-4 py-3 seam-t">
            <Skeleton className="h-2.5 w-20" />
          </div>
        </Panel>
      </div>
      <div className={pair}>
        <Panel title="Side stats" busy>
          <div className="flex flex-col gap-3 p-4">
            <div className="flex justify-between">
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-5 w-24" />
            </div>
            <Skeleton className="h-2 w-full" />
            <div className="flex justify-between">
              <Skeleton className="h-2.5 w-36" />
              <Skeleton className="h-2.5 w-36" />
            </div>
            <Skeleton className="h-1 w-full" />
          </div>
        </Panel>
        <Panel title="Patch drift" busy>
          <SkeletonBars heights={[52, 36]} />
        </Panel>
      </div>
      <Panel title="Activity patterns & form" busy>
        <div className="grid md:grid-cols-[7fr_4fr]">
          <SkeletonBars heights={[44, 40, 30, 38, 22, 24, 30]} />
          <div className="max-md:seam-t md:seam-l">
            <SkeletonBars heights={[32, 40, 30, 22]} />
          </div>
        </div>
        <div className="flex items-center gap-3 px-4 py-3 seam-t seam-b">
          <Skeleton className="h-2.5 w-16" />
          <Skeleton className="h-2.5 w-40" />
          <Skeleton className="ml-auto h-2.5 w-56 max-sm:hidden" />
        </div>
        <SkeletonBars heights={[30, 40, 40, 30]} />
      </Panel>
      <Panel title="Performance metrics" busy>
        <SkeletonTiles n={7} className="grid-cols-2 sm:grid-cols-4 lg:grid-cols-7" />
      </Panel>
      <div className={pair}>
        <Panel title="Win levers" busy>
          <SkeletonRowList n={5} />
        </Panel>
        <Panel title="Win conditions" busy>
          <ul>
            {[0, 1, 2, 3, 4].map((i) => (
              <li key={i} className="flex items-center gap-6 px-4 py-2.5 not-first:seam-t">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="ml-auto h-4 w-10" />
                <Skeleton className="h-4 w-10" />
                <Skeleton className="h-3 w-8" />
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      <Panel title="Lane matchups" busy>
        <div className="grid md:grid-cols-2">
          <SkeletonRowList n={3} icon />
          <div className="max-md:seam-t md:seam-l">
            <SkeletonRowList n={3} icon />
          </div>
        </div>
      </Panel>
    </>
  )
}

function StyleHeroBento({
  insights,
  rank,
  season,
  notice,
}: {
  insights: Insights
  rank: Rank | null
  season: Season
  notice: ReactNode
}) {
  const { summary, recent20 } = insights
  const totalWins = insights.sides.blue.wins + insights.sides.red.wins
  const totalLosses = insights.games - totalWins
  const overallWr = insights.games ? (totalWins / insights.games) * 100 : 0
  const avgSec = insights.games ? Math.round(summary.totalDurationSec / insights.games) : 0
  const low = isLowSample(insights.games)

  const recentWr = recent20 ? (recent20.wins / recent20.games) * 100 : overallWr
  const wrDelta = recent20 ? signedPoints(recentWr - overallWr, '%p') : { text: '0%p', dir: 'flat' as const }
  const kdaDelta = recent20 ? signedFloat(recent20.kda - summary.kda) : { text: '0.00', dir: 'flat' as const }
  const kpDelta = recent20 ? signedPoints(recent20.kp - summary.kp, '%p') : { text: '0%p', dir: 'flat' as const }
  const lenDelta = recent20 ? signedDuration(recent20.avgDurationSec - avgSec) : '0:00'

  const showMove = !!rank && season.snapshots >= 2 && season.lpChange !== null

  const seasonChip = rank ? (
    <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-seam bg-ground px-2 py-0.5 text-12 text-fg">
      <RankEmblem tier={rank.tier} size={16} />
      <span className="font-semibold">{rankName(rank)}</span>
      <span className="text-fg-faint">{rank.lp} LP</span>
      {showMove && season.lpChange !== null && (
        <span className={cn('font-semibold', season.lpChange >= 0 ? 'text-win' : 'text-loss')}>
          <span aria-hidden="true">{season.lpChange >= 0 ? '▲' : '▼'} </span>
          {season.lpChange >= 0 ? '+' : '\u2212'}
          {Math.abs(season.lpChange)} LP
        </span>
      )}
    </span>
  ) : (
    <span className="rounded-[4px] border border-seam bg-ground px-2 py-0.5 text-12 text-fg-faint">Unranked</span>
  )

  return (
    <div className="grid items-stretch gap-4 md:grid-cols-2 lg:gap-5">
      <div className="flex flex-col gap-4 lg:gap-5">
        <Panel
          id="style-hero-h"
          title="Play style"
          aside={<span className="inline-flex items-center gap-2">{seasonChip}</span>}
        >
          {notice}
          <div className="grid grid-cols-2 sm:grid-cols-4">
            <KpiCell
              label="Games"
              value={String(insights.games)}
              sub={
                <>
                  <span className="text-win">{totalWins}W</span> <span className="text-loss">{totalLosses}L</span>
                </>
              }
              className="seam-r max-sm:seam-b"
            />
            <KpiCell
              label="Win rate"
              value={pct(totalWins, insights.games)}
              valueClass={low ? 'text-fg-sub' : overallWr >= 50 ? 'text-win' : 'text-loss'}
              sub={recent20 && insights.games >= 20 ? `Recent ${pct(recent20.wins, recent20.games)}` : 'All stored SR'}
              className="max-sm:seam-b sm:seam-r"
            />
            <KpiCell
              label="KDA"
              value={summary.kda.toFixed(2)}
              sub={
                recent20 && insights.games >= 20
                  ? `Recent ${recent20.kda.toFixed(2)}`
                  : `${summary.avgKills.toFixed(1)}/${summary.avgDeaths.toFixed(1)}/${summary.avgAssists.toFixed(1)}`
              }
              className="seam-r"
            />
            <KpiCell
              label="Play time"
              value={playTimeLabel(summary.totalDurationSec)}
              sub={`Avg ${duration(avgSec)}`}
            />
          </div>
        </Panel>

        <Panel
          id="recent-perf-h"
          title="Recent performance"
          aside={
            insights.games >= 20
              ? `Last 20 games vs overall ${insights.games}`
              : `All ${fmtGames(insights.games)} · compares at 20+`
          }
          className="flex-1"
        >
          <div className="grid grid-cols-2 sm:grid-cols-4">
            <DeltaCell
              label="Win rate"
              value={recent20 ? pct(recent20.wins, recent20.games) : '—'}
              delta={wrDelta.text}
              dir={insights.games >= 20 ? wrDelta.dir : 'flat'}
              sub={`Overall ${pct(totalWins, insights.games)}`}
              className="seam-r max-sm:seam-b"
            />
            <DeltaCell
              label="Avg. KDA"
              value={recent20 ? recent20.kda.toFixed(2) : '—'}
              delta={kdaDelta.text}
              dir={insights.games >= 20 ? kdaDelta.dir : 'flat'}
              sub={`Overall ${summary.kda.toFixed(2)}`}
              className="sm:seam-r max-sm:seam-b"
            />
            <DeltaCell
              label="Kill part."
              value={recent20 ? `${recent20.kp}%` : '—'}
              delta={kpDelta.text}
              dir={insights.games >= 20 ? kpDelta.dir : 'flat'}
              sub={`Overall ${summary.kp}%`}
              className="seam-r"
            />
            <DeltaCell
              label="Avg. length"
              value={recent20 ? duration(recent20.avgDurationSec) : '—'}
              delta={lenDelta}
              dir="flat"
              sub={`Overall ${duration(avgSec)}`}
            />
          </div>
        </Panel>
      </div>

      <PlaystyleRadar playstyle={insights.playstyle} games={insights.games} notice={notice} compact />
    </div>
  )
}

function KpiCell({
  label,
  value,
  valueClass,
  sub,
  className,
}: {
  label: string
  value: string
  valueClass?: string
  sub: ReactNode
  className?: string
}) {
  return (
    <div className={cn('min-w-0 px-4 py-3', className)}>
      <div className="label-caps text-11 text-fg-faint">{label}</div>
      <div className={cn('mt-0.5 font-label text-24 leading-tight font-bold text-fg', valueClass)}>{value}</div>
      <div className="mt-0.5 truncate text-12 text-fg-faint">{sub}</div>
    </div>
  )
}

function DeltaCell({
  label,
  value,
  delta,
  dir,
  sub,
  className,
}: {
  label: string
  value: string
  delta: string
  dir: 'up' | 'down' | 'flat'
  sub: string
  className?: string
}) {
  return (
    <div className={cn('min-w-0 px-4 py-3', className)}>
      <div className="label-caps text-11 text-fg-faint">{label}</div>
      <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5">
        <span className="font-label text-24 leading-tight font-bold text-fg">{value}</span>
        <span
          className={cn(
            'inline-flex items-center rounded-[3px] px-1.5 py-0.5 font-label text-11 leading-none font-bold',
            dir === 'up' && 'bg-win/15 text-win',
            dir === 'down' && 'bg-loss/15 text-loss',
            dir === 'flat' && 'bg-seam text-fg-sub',
          )}
        >
          {dir === 'up' && <span aria-hidden="true">▲ </span>}
          {dir === 'down' && <span aria-hidden="true">▼ </span>}
          {delta}
        </span>
      </div>
      <div className="mt-0.5 truncate text-12 text-fg-faint">{sub}</div>
    </div>
  )
}

function RoleClassAndChampions({
  insights,
  matches,
  asOf,
  notice,
}: {
  insights: Insights
  matches: MatchSummary[]
  asOf: string
  notice: ReactNode
}) {
  const [showAll, setShowAll] = useState(false)
  const byId = new Map(matches.map((m) => [m.id, m]))
  const byRole = new Map(insights.roles.map((r) => [r.role, r]))
  const roleStats = ROLE_ORDER.map((role) => {
    const r = byRole.get(role)
    const g = r?.games ?? 0
    const w = r?.wins ?? 0
    const share = insights.games ? Math.round((g / insights.games) * 100) : 0
    return { role, games: g, wins: w, share }
  })

  const { pool } = insights
  const shownChamps = showAll ? pool.topChampions : pool.topChampions.slice(0, TOP_CHAMPS_LIMIT)

  return (
    <div className="grid items-start gap-4 md:grid-cols-2 lg:gap-5">
      <Panel id="roles-h" title="Role & class share" aside={`${pool.championsPlayed} champions played`}>
        {notice}
        <div className="p-4">
          <div
            className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-[3px] bg-seam"
            role="img"
            aria-label={`Role share: ${roleStats
              .filter((r) => r.games > 0)
              .map((r) => `${roleLabel[r.role]} ${r.share}%`)
              .join(', ')}`}
          >
            {roleStats
              .filter((r) => r.games > 0)
              .map((r) => (
                <div
                  key={r.role}
                  className={cn('h-full', ROLE_BAR_BG[r.role])}
                  style={{ width: `${(r.games / insights.games) * 100}%` }}
                  title={`${roleLabel[r.role]} · ${r.share}% (${r.games}G)`}
                />
              ))}
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
            {roleStats.map((r) => (
              <div
                key={r.role}
                className={cn(
                  'rounded-[4px] border border-seam bg-raised-2 px-2.5 py-2',
                  r.games === 0 && 'opacity-45',
                )}
              >
                <div className="flex items-center gap-1.5 label-caps text-11 text-fg-faint">
                  <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-[2px]', ROLE_BAR_BG[r.role])} />
                  <span className="truncate">{roleLabel[r.role]}</span>
                </div>
                <div className="mt-0.5 font-label text-20 leading-tight font-bold text-fg">{r.share}%</div>
                <div className="truncate text-11 text-fg-faint">
                  {r.games > 0 ? `${r.games}G · ${pct(r.wins, r.games)}` : '0G'}
                </div>
              </div>
            ))}
          </div>

          {pool.classes.length > 0 && (
            <div className="mt-4 pt-3 seam-t">
              <div className="mb-2 flex items-baseline justify-between">
                <span className="label-caps text-11 text-fg-faint">Preferred classes</span>
                <span className="text-11 text-fg-faint">Primary archetype</span>
              </div>
              <ul className="flex flex-col gap-1.5">
                {pool.classes.slice(0, 5).map((c, i) => (
                  <li key={c.name} className="grid grid-cols-[76px_minmax(0,1fr)_40px] items-center gap-2.5">
                    <span className="truncate text-13 font-semibold text-fg">{c.name}</span>
                    <div className="h-[7px] w-full overflow-hidden rounded-[3px] bg-seam">
                      <div
                        className="h-full rounded-[3px] bg-accent"
                        style={{ width: `${c.pct}%`, opacity: Math.max(0.35, 1 - i * 0.16) }}
                      />
                    </div>
                    <span className="text-right font-label text-14 font-bold text-fg">{c.pct}%</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </Panel>

      <Panel
        id="top-champs-h"
        title="Top champions"
        aside={`Top-3 focus ${pool.top3FocusPct}% · Main ${pool.mainFocusPct}%`}
      >
        {notice}
        <ul>
          {shownChamps.map((c) => (
            <TopChampionRow
              key={c.championId}
              champ={c}
              proving={c.matchIds.flatMap((id) => byId.get(id) ?? [])}
              asOf={asOf}
            />
          ))}
        </ul>
        {pool.topChampions.length > TOP_CHAMPS_LIMIT && (
          <div className="px-4 py-2 seam-t">
            <button
              type="button"
              onClick={() => setShowAll(!showAll)}
              className="label-caps text-12 text-accent hover:text-fg"
            >
              {showAll ? 'Show fewer' : `Show all ${pool.topChampions.length}`}
            </button>
          </div>
        )}
      </Panel>
    </div>
  )
}

function TopChampionRow({ champ, proving, asOf }: { champ: TopChampion; proving: MatchSummary[]; asOf: string }) {
  const low = isLowSample(champ.games)
  return (
    <Collapsible.Root asChild>
      <li className="group/champ seam-b last:border-b-0">
        <Collapsible.Trigger className="grid w-full grid-cols-[28px_minmax(0,1fr)_auto_auto_16px] items-center gap-x-3 px-4 py-2.5 text-left transition-colors duration-150 hover:bg-raised-2">
          <ChampionIcon championId={champ.championId} name={champ.championName} size={28} />
          <span className="min-w-0">
            <span className="block truncate font-semibold text-fg">{champ.championName}</span>
            <span className="flex flex-wrap items-center gap-1.5 text-12 text-fg-faint">
              {champ.role && <span>{roleLabel[champ.role]} ·</span>}
              <span>{fmtGames(champ.games)}</span>
            </span>
          </span>
          <span className="text-right text-12 text-fg-sub whitespace-nowrap">
            <span className="font-semibold text-fg">{champ.kda.toFixed(2)}</span> KDA
          </span>
          <span className="min-w-[48px] text-right leading-tight">
            <span className={cn('block font-label text-20 font-bold', low ? 'text-fg-sub' : 'text-fg')}>
              {pct(champ.wins, champ.games)}
            </span>
            <span className="block text-11 text-fg-faint">{record(champ.wins, champ.games - champ.wins)}</span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className="size-4 text-fg-faint transition-transform duration-200 group-data-[state=open]/champ:rotate-180"
          />
        </Collapsible.Trigger>
        <Collapsible.Content className={COLLAPSE}>
          <ProvingGames
            proving={proving}
            games={champ.games}
            wins={champ.wins}
            asOf={asOf}
            champion={{ id: champ.championId, name: champ.championName }}
          />
        </Collapsible.Content>
      </li>
    </Collapsible.Root>
  )
}

function PerformanceMetricsStrip({ insights }: { insights: Insights }) {
  const { summary } = insights
  const metrics = [
    { label: 'KDA', value: summary.kda.toFixed(2) },
    { label: 'Kill part.', value: `${summary.kp}%` },
    { label: 'Dmg share', value: summary.dmgShare !== null ? `${summary.dmgShare.toFixed(1)}%` : '—' },
    { label: 'DPM', value: summary.dpm.toLocaleString('en-US') },
    { label: 'CS/min', value: summary.csPerMin.toFixed(1) },
    { label: 'Gold/min', value: summary.gpm.toLocaleString('en-US') },
    { label: 'Vis/min', value: summary.vspm.toFixed(2) },
  ]
  return (
    <Panel id="metrics-h" title="Performance metrics" aside={`Per-game averages · ${fmtGames(insights.games)}`}>
      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-7">
        {metrics.map((m, i) => (
          <div
            key={m.label}
            className={cn('min-w-0 px-4 py-3', i < metrics.length - 1 && 'md:seam-r', 'max-md:seam-b max-md:seam-r')}
          >
            <div className="label-caps text-11 text-fg-faint">{m.label}</div>
            <div className="mt-0.5 font-label text-22 leading-tight font-bold text-fg">{m.value}</div>
          </div>
        ))}
      </div>
    </Panel>
  )
}
