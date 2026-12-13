import { type Insights, isSummonersRiftQueue, type MatchSummary, type WinLever } from '@towerdive/shared'
import { ChevronDown } from 'lucide-react'
import { Collapsible } from 'radix-ui'
import { useState } from 'react'
import { LowSampleTag } from '../components/low-sample.tsx'
import { Panel } from '../components/panel.tsx'
import { ResultMark } from '../components/result-mark.tsx'
import { ChampionIcon } from '../components/riot-art.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { ago, games, pct, record } from '../lib/format.ts'
import { isLowSample, LOW_SAMPLE } from '../lib/sample.ts'
import { cn } from '../lib/utils.ts'
import { AppLink, champHref } from '../tiers/parts.tsx'

const PREVIEW = 6

export function WinLevers({
  levers,
  insights,
  matches,
  asOf,
}: {
  levers: WinLever[]
  insights: Insights
  matches: MatchSummary[]
  asOf: string
}) {
  const byId = new Map(matches.filter((m) => isSummonersRiftQueue(m.queue)).map((m) => [m.id, m]))
  const totalGames = insights.games
  const totalWins = insights.sides.blue.wins + insights.sides.red.wins
  return (
    <Panel
      id="levers-h"
      title="Win levers"
      aside={totalGames > 0 && `Last ${games(totalGames)} · ${pct(totalWins, totalGames)} overall`}
    >
      {levers.length === 0 ? (
        <p className="p-4 text-fg-sub">
          No levers yet. They show up once about {LOW_SAMPLE} games back them, so go queue a few.
        </p>
      ) : (
        <>
          {totalGames < LOW_SAMPLE && (
            <p className="bg-warn/8 px-4 py-2.5 text-13 text-fg-sub seam-b">
              Only {games(totalGames)} in, so every lever here is a guess for now.
            </p>
          )}
          <ul>
            {levers.map((l) => (
              <LeverRow key={l.id} lever={l} proving={l.matchIds.flatMap((id) => byId.get(id) ?? [])} asOf={asOf} />
            ))}
          </ul>
        </>
      )}
    </Panel>
  )
}

function LeverRow({ lever, proving, asOf }: { lever: WinLever; proving: MatchSummary[]; asOf: string }) {
  const low = isLowSample(lever.games)
  const losses = lever.games - lever.wins
  return (
    <Collapsible.Root asChild>
      <li className="group/lever seam-b last:border-b-0">
        <Collapsible.Trigger className="grid w-full grid-cols-[minmax(0,1fr)_auto_16px] items-center gap-x-4 px-4 py-3 text-left transition-colors duration-150 hover:bg-raised-2">
          <span className="min-w-0">
            <span className="block font-semibold text-fg">{lever.label}</span>
            {low ? (
              <span className="flex items-center gap-2 text-13 text-fg-faint">
                {games(lever.games)} <LowSampleTag />
              </span>
            ) : (
              <span className="block text-13 text-fg-faint">
                {games(lever.games)} · {lever.note}
              </span>
            )}
          </span>
          <span className="text-right leading-tight">
            <span className={cn('block font-label text-24 font-bold', low ? 'text-fg-sub' : 'text-fg')}>
              {lever.display === 'record' ? record(lever.wins, losses) : pct(lever.wins, lever.games)}
            </span>
            <span className="block text-11 text-fg-faint">{lever.display === 'record' ? 'W–L' : 'win rate'}</span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className="size-4 text-fg-faint transition-transform duration-200 group-data-[state=open]/lever:rotate-180"
          />
        </Collapsible.Trigger>
        <Collapsible.Content className="overflow-hidden data-[state=closed]:animate-[fc-collapse_180ms_ease-out] data-[state=open]:animate-[fc-expand_200ms_cubic-bezier(0.16,1,0.3,1)]">
          <ProvingGames proving={proving} games={lever.games} wins={lever.wins} asOf={asOf} />
        </Collapsible.Content>
      </li>
    </Collapsible.Root>
  )
}

/** The games behind a lever or matchup, newest first: the latest few, then "Show all". */
export function ProvingGames({
  proving,
  games: n,
  wins,
  asOf,
  heading,
  champion,
  className,
}: {
  proving: MatchSummary[]
  games: number
  wins: number
  asOf: string
  /** Prefix for the header line, e.g. "Patch 16.23". */
  heading?: string
  /** The row's champion, linked here because its own icon sits inside the click-to-expand trigger. */
  champion?: { id: string; name: string } | undefined
  className?: string
}) {
  const [all, setAll] = useState(false)
  const losses = n - wins
  const shown = all ? proving : proving.slice(0, PREVIEW)
  return (
    <div className={cn('bg-raised-2 px-4 pt-1 pb-2 seam-t', className)}>
      <div className="flex items-baseline justify-between gap-3 py-1.5 text-12 text-fg-faint">
        <span className="label-caps">
          {heading && `${heading} · `}
          {all || proving.length <= PREVIEW ? 'All' : `Latest ${shown.length} of`} {games(n)}
        </span>
        <span className="flex items-baseline gap-3">
          {champion && (
            <AppLink href={champHref(champion.id)} className="text-accent hover:underline">
              {champion.name} →
            </AppLink>
          )}
          <span>
            {wins}W {losses}L
          </span>
        </span>
      </div>
      <ul>
        {shown.map((m) => (
          <li
            key={m.id}
            className="grid grid-cols-[60px_24px_minmax(0,1fr)_auto] items-center gap-x-3 py-1.5 text-13 seam-t"
          >
            <ResultMark result={m.result} withLabel />
            <ChampionIcon
              championId={m.championId}
              name={m.championName}
              size={24}
              link={{ href: champHref(m.championId, m.role), tabIndex: -1 }}
            />
            <span className="truncate">
              <AppLink href={champHref(m.championId, m.role)} className="hover:underline">
                {m.championName}
              </AppLink>
              {m.laneOpponentId && m.laneOpponentName && (
                <>
                  {' '}
                  <span className="text-fg-faint">
                    vs{' '}
                    <AppLink href={champHref(m.laneOpponentId, m.role)} className="hover:text-fg hover:underline">
                      {m.laneOpponentName}
                    </AppLink>
                  </span>
                </>
              )}
            </span>
            <span className="text-fg-sub">
              {m.kills}/{m.deaths}/{m.assists}
              <span className="ml-3 text-fg-faint max-sm:hidden">{ago(m.playedAt, asOf)}</span>
            </span>
          </li>
        ))}
      </ul>
      {proving.length > PREVIEW && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className="py-1.5 label-caps text-12 text-accent hover:text-fg"
        >
          {all ? 'Show fewer' : `Show all ${proving.length}`}
        </button>
      )}
    </div>
  )
}

export function PanelSkeleton({ title, rows }: { title: string; rows: number }) {
  return (
    <Panel title={title} busy>
      <ul>
        {Array.from({ length: rows }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder rows
          <li key={i} className="flex items-center gap-4 px-4 py-3.5 seam-b last:border-b-0">
            <Skeleton className="size-7" />
            <span className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-3.5 w-2/5" />
              <Skeleton className="h-3 w-3/5" />
            </span>
            <Skeleton className="h-6 w-12" />
          </li>
        ))}
      </ul>
    </Panel>
  )
}
