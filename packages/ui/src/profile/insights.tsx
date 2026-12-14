import { type Insights, isSummonersRiftQueue, type MatchSummary, type Matchup } from '@towerdive/shared'
import { ChevronDown } from 'lucide-react'
import { Collapsible } from 'radix-ui'
import { type ReactNode, useEffect, useState } from 'react'
import { LowSampleTag } from '../components/low-sample.tsx'
import { Panel } from '../components/panel.tsx'
import { ResultMark } from '../components/result-mark.tsx'
import { ChampionIcon } from '../components/riot-art.tsx'
import { games, pct, record } from '../lib/format.ts'
import { isLowSample } from '../lib/sample.ts'
import { type DayBucket, dayOfWeek, type TimeBucket, timeOfDay } from '../lib/time-of-day.ts'
import { cn } from '../lib/utils.ts'
import { Segmented } from '../tiers/parts.tsx'
import { Columns, SectionHead } from './insight-parts.tsx'
import { ChampionsRoles, PatchDrift, WinConditions } from './insights-more.tsx'
import { PlaystyleRadar } from './playstyle-radar.tsx'
import { ProvingGames } from './win-levers.tsx'

/**
 * Insights sections beyond win levers (SPEC §3.1), in order: playstyle radar, win conditions, lane matchups,
 * champions & roles, side split beside patch drift, habits & form. With no games, one panel explains what fills in.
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
          Insights read your own games for patterns: playstyle shape, what your wins look like, roles and champions,
          lane matchups, side, streaks, sessions and patches. Play a few games and they fill in here.
        </p>
      </Panel>
    )
  }
  const srMatches = matches.filter((m) => isSummonersRiftQueue(m.queue))
  const notice = insights.games < 10 && (
    <p className="bg-warn/8 px-4 py-2.5 text-13 text-fg-sub seam-b">
      Only {games(insights.games)} in, so treat these as a guess for now.
    </p>
  )
  return (
    <>
      <PlaystyleRadar playstyle={insights.playstyle} games={insights.games} notice={notice} />
      <WinConditions conditions={insights.winConditions} notice={notice} />
      <LaneMatchups matchups={insights.matchups} matches={srMatches} asOf={asOf} notice={notice} />
      <ChampionsRoles insights={insights} matches={srMatches} asOf={asOf} notice={notice} />
      <div className="grid items-start gap-4 md:grid-cols-2 lg:gap-5">
        <SideSplit insights={insights} notice={notice} />
        <PatchDrift patches={insights.patches} matches={srMatches} asOf={asOf} notice={notice} />
      </div>
      <HabitsForm insights={insights} matches={srMatches} notice={notice} />
    </>
  )
}

export function LaneMatchups({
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
          <ProvingGames
            proving={proving}
            games={m.games}
            wins={m.wins}
            asOf={asOf}
            champion={{ id: m.championId, name: m.championName }}
          />
        </Collapsible.Content>
      </li>
    </Collapsible.Root>
  )
}

export function SideSplit({ insights, notice }: { insights: Insights; notice: ReactNode }) {
  const { blue, red } = insights.sides
  const total = blue.games + red.games
  const blueWr = blue.games ? (blue.wins / blue.games) * 100 : 0
  const redWr = red.games ? (red.wins / red.games) * 100 : 0
  const blueShare = total ? Math.round((blue.games / total) * 100) : 50
  const redShare = total ? 100 - blueShare : 50
  const diff = blue.games && red.games ? Number((blueWr - redWr).toFixed(1)) : null
  const wrSum = blueWr + redWr
  const blueWrBar = wrSum > 0 ? (blueWr / wrSum) * 100 : 50
  const lowB = isLowSample(blue.games)
  const lowR = isLowSample(red.games)

  return (
    <Panel id="sides-h" title="Side stats" aside={games(insights.games)}>
      {notice}
      <div className="p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2 rounded-full bg-win" />
            <span className="font-semibold text-fg">Blue</span>
            <span className={cn('font-label text-22 leading-none font-bold', lowB ? 'text-fg-sub' : 'text-win')}>
              {blue.games ? `${blueWr.toFixed(1)}%` : '—'}
            </span>
            {lowB && <LowSampleTag short />}
          </span>
          {diff !== null && (
            <span
              className={cn(
                'inline-flex items-center rounded-[3px] px-1.5 py-0.5 font-label text-11 leading-none font-bold',
                diff > 0 && 'bg-win/15 text-win',
                diff < 0 && 'bg-loss/15 text-loss',
                diff === 0 && 'bg-seam text-fg-sub',
              )}
            >
              {diff > 0 ? `Blue +${diff.toFixed(1)}%p` : diff < 0 ? `Red +${Math.abs(diff).toFixed(1)}%p` : 'Even'}
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            {lowR && <LowSampleTag short />}
            <span className={cn('font-label text-22 leading-none font-bold', lowR ? 'text-fg-sub' : 'text-loss')}>
              {red.games ? `${redWr.toFixed(1)}%` : '—'}
            </span>
            <span className="font-semibold text-fg">Red</span>
            <span aria-hidden="true" className="size-[7px] rotate-45 bg-loss" />
          </span>
        </div>

        <div
          className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-[3px] bg-seam"
          role="img"
          aria-label={`Win rate: Blue ${blueWr.toFixed(1)}% (${record(blue.wins, blue.games - blue.wins)}), Red ${redWr.toFixed(1)}% (${record(red.wins, red.games - red.wins)})`}
        >
          <div className="h-full bg-win" style={{ width: `${blueWrBar}%` }} />
          <div className="h-full flex-1 bg-loss" />
        </div>

        <div className="mt-4 mb-1.5 flex items-baseline justify-between gap-2 text-12 text-fg-faint">
          <span>
            Play share · Blue {blueShare}% ({blue.games}G · {record(blue.wins, blue.games - blue.wins)})
          </span>
          <span>
            Red {redShare}% ({red.games}G · {record(red.wins, red.games - red.wins)})
          </span>
        </div>
        <div
          className="flex h-1.5 w-full gap-0.5 overflow-hidden rounded-[3px] bg-seam"
          role="img"
          aria-label={`Play share: Blue ${blueShare}%, Red ${redShare}%`}
        >
          <div className="h-full bg-win/75" style={{ width: `${blueShare}%` }} />
          <div className="h-full flex-1 bg-loss/75" />
        </div>
      </div>
    </Panel>
  )
}

export function HabitsForm({
  insights,
  matches,
  notice,
}: {
  insights: Insights
  matches: MatchSummary[]
  notice: ReactNode
}) {
  const { form } = insights
  const [mode, setMode] = useState<'wr' | 'games'>('wr')
  // Local hours & days depend on the viewer's timezone, so they're bucketed after hydration.
  const [times, setTimes] = useState<TimeBucket[] | null>(null)
  const [days, setDays] = useState<DayBucket[] | null>(null)
  useEffect(() => {
    setTimes(timeOfDay(matches))
    setDays(dayOfWeek(matches))
  }, [matches])
  const s = form.streak
  const maxDayGames = days ? Math.max(...days.map((d) => d.games), 1) : 1
  const maxTimeGames = times ? Math.max(...times.map((t) => t.games), 1) : 1

  return (
    <Panel
      id="form-h"
      title="Activity patterns & form"
      aside={
        <div className="flex flex-wrap items-center gap-3">
          {s && (
            <span className="inline-flex items-center gap-1.5 text-12 text-fg-sub">
              <span>Streak</span>
              <span
                aria-hidden="true"
                className={cn('font-label text-14 font-bold', s.result === 'WIN' ? 'text-win' : 'text-loss')}
              >
                {s.result === 'WIN' ? 'W' : 'L'}
                {s.length}
              </span>
              <span className="sr-only">
                {s.result === 'WIN' ? 'Won' : 'Lost'} the last {s.length === 1 ? 'game' : games(s.length)}
              </span>
            </span>
          )}
          <Segmented
            label="Activity chart metric"
            value={mode}
            options={[
              { value: 'wr', label: 'Win rate' },
              { value: 'games', label: 'Games' },
            ]}
            onChange={(v) => setMode(v as 'wr' | 'games')}
          />
        </div>
      }
    >
      {notice}
      {days && (
        <div className="grid grid-cols-1 md:grid-cols-2">
          <div className="max-md:seam-b md:seam-r">
            <SectionHead>Day of week · local time</SectionHead>
            <ActivityBars
              items={days.map((d) => ({ key: d.id, label: d.label, games: d.games, wins: d.wins }))}
              mode={mode}
              maxGames={maxDayGames}
            />
          </div>
          <div>
            <SectionHead>Time of day · local time</SectionHead>
            {times && times.length > 0 ? (
              <ActivityBars
                items={times.map((t) => ({ key: t.id, label: t.label, sub: t.hours, games: t.games, wins: t.wins }))}
                mode={mode}
                maxGames={maxTimeGames}
              />
            ) : (
              <p className="px-4 py-6 text-center text-12 text-fg-faint">No time-of-day data yet.</p>
            )}
          </div>
        </div>
      )}

      {s && (
        <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 seam-t">
          <span className="flex flex-wrap items-center gap-2" role="img" aria-label={recentLabel(form.recent)}>
            <span className="label-caps text-11 text-fg-faint">Recent {form.recent.length}</span>
            {form.recent.map((r, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed newest-first sequence
              <ResultMark key={i} result={r} />
            ))}
            <span className="text-12 text-fg-faint">newest first</span>
          </span>
          <div className="flex flex-wrap items-center gap-4 text-12 text-fg-faint">
            <span>
              Longest win <strong className="font-label text-14 text-fg">{form.longestWin}</strong>
            </span>
            <span>
              Longest loss <strong className="font-label text-14 text-fg">{form.longestLoss}</strong>
            </span>
            <span>
              Last {games(insights.games)}{' '}
              <strong className="font-label text-14 text-fg">{pct(insightsWins(insights), insights.games)}</strong>
            </span>
          </div>
        </div>
      )}

      <SectionHead className="seam-t">By game in a session</SectionHead>
      <Columns
        cols={form.bySessionGame.map((b) => ({
          key: String(b.game),
          label: b.game === 4 ? 'Game 4+' : `Game ${b.game}`,
          ...b,
        }))}
      />
    </Panel>
  )
}

function ActivityBars({
  items,
  mode,
  maxGames,
}: {
  items: { key: string; label: string; sub?: string; games: number; wins: number }[]
  mode: 'wr' | 'games'
  maxGames: number
}) {
  return (
    <ul className="flex items-end gap-2 px-4 pt-3 pb-3">
      {items.map((item) => {
        const wr = item.games ? Math.round((item.wins / item.games) * 100) : 0
        const heightPct =
          item.games === 0 ? 4 : mode === 'wr' ? Math.max(8, wr * 0.8) : Math.max(8, (item.games / maxGames) * 80)
        const barColor =
          item.games === 0
            ? 'bg-seam opacity-40'
            : mode === 'games'
              ? 'bg-accent'
              : wr >= 55
                ? 'bg-win'
                : wr <= 45
                  ? 'bg-loss'
                  : 'bg-fg-sub'
        return (
          <li key={item.key} className="flex flex-1 flex-col items-center gap-1 text-center">
            <span className="flex h-[96px] w-full flex-col items-center justify-end gap-1">
              <span className={cn('font-label text-13 font-bold', item.games === 0 && 'text-fg-faint')}>
                {item.games === 0 ? '—' : mode === 'wr' ? `${wr}%` : item.games}
              </span>
              <span
                aria-hidden="true"
                className={cn('w-full max-w-9 rounded-t-[3px]', barColor)}
                style={{ height: `${heightPct}%` }}
              />
            </span>
            <span className="text-11 text-fg-faint leading-tight">
              <span className="block font-medium text-fg-sub">{item.label}</span>
              <span className="block">{item.sub ? `${item.sub} · ${item.games}G` : `${item.games}G`}</span>
            </span>
          </li>
        )
      })}
    </ul>
  )
}

const insightsWins = (i: Insights) => i.sides.blue.wins + i.sides.red.wins

function recentLabel(recent: Insights['form']['recent']) {
  return `Last ${recent.length} results, newest first: ${recent.map((r) => (r === 'WIN' ? 'win' : 'loss')).join(', ')}`
}
