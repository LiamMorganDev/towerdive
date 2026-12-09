import type { GameRecord, Insights, MatchSummary, Matchup } from '@towerdive/shared'
import { ChevronDown } from 'lucide-react'
import { Collapsible } from 'radix-ui'
import { type ReactNode, useEffect, useState } from 'react'
import { LowSampleTag } from '../components/low-sample.tsx'
import { Panel } from '../components/panel.tsx'
import { ResultMark } from '../components/result-mark.tsx'
import { ChampionIcon } from '../components/riot-art.tsx'
import { games, pct, record } from '../lib/format.ts'
import { isLowSample } from '../lib/sample.ts'
import { type TimeBucket, timeOfDay } from '../lib/time-of-day.ts'
import { cn } from '../lib/utils.ts'
import { ProvingGames } from './win-levers.tsx'

/**
 * Insights sections beyond win levers (SPEC §3.1): lane matchups full width, then side split beside habits & form.
 * With no games, one panel explains what fills in.
 */
export function InsightSections({
  insights,
  matches,
  asOf,
}: {
  insights: Insights
  matches: MatchSummary[]
  asOf: string
}) {
  if (insights.games === 0) {
    return (
      <Panel title="Insights">
        <p className="p-4 text-fg-sub">
          Insights read your own games for patterns: side, lane matchups, streaks and sessions. Play a few games and
          they fill in here.
        </p>
      </Panel>
    )
  }
  const notice = insights.games < 10 && (
    <p className="bg-warn/8 px-4 py-2.5 text-13 text-fg-sub seam-b">
      Only {games(insights.games)} in, so treat these as a guess for now.
    </p>
  )
  return (
    <>
      <LaneMatchups matchups={insights.matchups} matches={matches} asOf={asOf} notice={notice} />
      <div className="grid items-start gap-4 md:grid-cols-2 lg:gap-5">
        <SideSplit insights={insights} notice={notice} />
        <HabitsForm insights={insights} matches={matches} notice={notice} />
      </div>
    </>
  )
}

const SectionHead = ({ children, className }: { children: ReactNode; className?: string }) => (
  <h3 className={cn('px-4 pt-2.5 label-caps text-11 text-fg-faint', className)}>{children}</h3>
)

function LaneMatchups({
  matchups,
  matches,
  asOf,
  notice,
}: {
  matchups: Insights['matchups']
  matches: MatchSummary[]
  asOf: string
  notice: ReactNode
}) {
  const any = matchups.best.length + matchups.worst.length > 0
  const byId = new Map(matches.map((m) => [m.id, m]))
  const list = (title: string, ms: Matchup[], className?: string) => (
    <div className={className}>
      <SectionHead>{title}</SectionHead>
      <ul>
        {ms.map((m) => (
          <MatchupRow key={m.championId} m={m} proving={m.matchIds.flatMap((id) => byId.get(id) ?? [])} asOf={asOf} />
        ))}
      </ul>
    </div>
  )
  return (
    <Panel id="matchups-h" title="Lane matchups" aside={any && 'Opponents faced 3+ times'}>
      {notice}
      {any ? (
        <div className={cn('grid', matchups.worst.length > 0 && 'md:grid-cols-2')}>
          {list('Best', matchups.best)}
          {matchups.worst.length > 0 && list('Worst', matchups.worst, 'max-md:seam-t md:border-l md:border-seam')}
        </div>
      ) : (
        <p className="p-4 text-fg-sub">
          No lane opponent faced 3+ times yet. Matchups fill in as you meet the same champions again.
        </p>
      )}
    </Panel>
  )
}

function MatchupRow({ m, proving, asOf }: { m: Matchup; proving: MatchSummary[]; asOf: string }) {
  const low = isLowSample(m.games)
  return (
    <Collapsible.Root asChild>
      <li className="group/mu seam-b last:border-b-0">
        <Collapsible.Trigger className="grid w-full grid-cols-[28px_minmax(0,1fr)_auto_16px] items-center gap-x-3 px-4 py-2.5 text-left transition-colors duration-150 hover:bg-raised-2">
          <ChampionIcon championId={m.championId} name={m.championName} size={28} />
          <span className="min-w-0">
            <span className="block truncate font-semibold text-fg">vs {m.championName}</span>
            <span className="flex items-center gap-2 text-13 text-fg-faint">
              {games(m.games)} {low && <LowSampleTag />}
            </span>
          </span>
          <span className="text-right leading-tight">
            <span className={cn('block font-label text-24 font-bold', low ? 'text-fg-sub' : 'text-fg')}>
              {pct(m.wins, m.games)}
            </span>
            <span className="block text-11 text-fg-faint">{record(m.wins, m.games - m.wins)}</span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className="size-4 text-fg-faint transition-transform duration-200 group-data-[state=open]/mu:rotate-180"
          />
        </Collapsible.Trigger>
        <Collapsible.Content className="overflow-hidden data-[state=closed]:animate-[fc-collapse_180ms_ease-out] data-[state=open]:animate-[fc-expand_200ms_cubic-bezier(0.16,1,0.3,1)]">
          <ProvingGames proving={proving} games={m.games} wins={m.wins} asOf={asOf} />
        </Collapsible.Content>
      </li>
    </Collapsible.Root>
  )
}

function SideSplit({ insights, notice }: { insights: Insights; notice: ReactNode }) {
  const side = (label: string, mark: string, r: GameRecord, className?: string) => {
    const low = isLowSample(r.games)
    return (
      <div className={cn('px-4 py-3', className)}>
        <span className="inline-flex items-center gap-1.5 label-caps text-11">
          <span aria-hidden="true" className={cn('size-2 rounded-[2px]', mark)} />
          {label}
        </span>
        <span className={cn('my-1 block font-label text-30 leading-none font-bold', low && 'text-fg-faint')}>
          {pct(r.wins, r.games)}
        </span>
        <span className="flex flex-wrap items-center gap-2 text-13 text-fg-faint">
          {record(r.wins, r.games - r.wins)} · {games(r.games)} {low && <LowSampleTag />}
        </span>
      </div>
    )
  }
  return (
    <Panel id="sides-h" title="Side split" aside={games(insights.games)}>
      {notice}
      <div className="grid grid-cols-2">
        {side('Blue side', 'bg-win', insights.sides.blue, 'seam-r')}
        {side('Red side', 'bg-loss', insights.sides.red)}
      </div>
    </Panel>
  )
}

function HabitsForm({ insights, matches, notice }: { insights: Insights; matches: MatchSummary[]; notice: ReactNode }) {
  const { form } = insights
  // Local hours depend on the viewer's timezone, so they're bucketed after hydration (the server can't know it).
  const [times, setTimes] = useState<TimeBucket[] | null>(null)
  useEffect(() => setTimes(timeOfDay(matches)), [matches])
  const s = form.streak
  return (
    <Panel id="form-h" title="Habits & form">
      {notice}
      {s && (
        <div className="flex flex-wrap items-center gap-4 px-4 py-3">
          <span>
            <span className="block label-caps text-11 text-fg-faint">Streak</span>
            <span
              aria-hidden="true"
              className={cn('font-label text-30 leading-none font-bold', s.result === 'WIN' ? 'text-win' : 'text-loss')}
            >
              {s.result === 'WIN' ? 'W' : 'L'}
              {s.length}
            </span>
            <span className="sr-only">
              {s.result === 'WIN' ? 'Won' : 'Lost'} the last {s.length === 1 ? 'game' : games(s.length)}
            </span>
          </span>
          <span className="flex flex-wrap items-center gap-2" role="img" aria-label={recentLabel(form.recent)}>
            {form.recent.map((r, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed newest-first sequence
              <ResultMark key={i} result={r} />
            ))}
            <span className="ml-1 text-12 text-fg-faint">newest first</span>
          </span>
        </div>
      )}
      <div className="grid grid-cols-3 seam-t">
        <Stat value={String(form.longestWin)} label="Longest win run" className="seam-r" />
        <Stat value={String(form.longestLoss)} label="Longest loss run" className="seam-r" />
        <Stat value={pct(insightsWins(insights), insights.games)} label={`Last ${games(insights.games)}`} />
      </div>
      <SectionHead className="seam-t">By game in a session</SectionHead>
      <Columns
        cols={form.bySessionGame.map((b) => ({
          key: String(b.game),
          label: b.game === 4 ? 'Game 4+' : `Game ${b.game}`,
          ...b,
        }))}
      />
      {times && times.length > 0 && (
        <>
          <SectionHead className="seam-t">
            By time of day <span className="font-sans font-normal normal-case tracking-normal">· your local time</span>
          </SectionHead>
          <Columns cols={times.map((t) => ({ key: t.id, sub: t.hours, ...t }))} />
        </>
      )}
    </Panel>
  )
}

const insightsWins = (i: Insights) => i.sides.blue.wins + i.sides.red.wins

function recentLabel(recent: Insights['form']['recent']) {
  return `Last ${recent.length} results, newest first: ${recent.map((r) => (r === 'WIN' ? 'win' : 'loss')).join(', ')}`
}

function Stat({ value, label, className }: { value: string; label: string; className?: string }) {
  return (
    <div className={cn('px-4 py-2.5', className)}>
      <span className="block font-label text-20 font-bold">{value}</span>
      <span className="text-11 text-fg-faint">{label}</span>
    </div>
  )
}

/** Win rate per bucket as columns to scale (0–100%), labels and sample size underneath. */
function Columns({ cols }: { cols: (GameRecord & { key: string; label: string; sub?: string })[] }) {
  return (
    <ul className="flex gap-3 px-4 pt-3 pb-2.5">
      {cols.map((c) => {
        const low = isLowSample(c.games)
        return (
          <li key={c.key} className="flex flex-1 flex-col items-center gap-1 text-center">
            <span className="flex h-[108px] w-full flex-col items-center justify-end gap-1">
              <span className={cn('font-label text-14 font-bold', low && 'text-fg-faint')}>{pct(c.wins, c.games)}</span>
              <span
                aria-hidden="true"
                className="w-full max-w-12 rounded-t-[3px] bg-fg-sub"
                style={{ height: `${(c.wins / c.games) * 80}%` }}
              />
            </span>
            <span className="text-12 text-fg-faint">
              {c.label}
              <br />
              {c.sub ? <span className="text-11">{`${c.sub} · ${games(c.games)}`}</span> : games(c.games)}
            </span>
            {low && <LowSampleTag short />}
          </li>
        )
      })}
    </ul>
  )
}
