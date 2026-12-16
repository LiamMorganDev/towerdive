import type { LpGame, LpPoint, MatchDetail, MatchSummary, Profile } from '@towerdive/shared'
import { lazy, type ReactNode, Suspense, useEffect, useState } from 'react'
import { useAccount } from '../account/account-context.tsx'
import { DOWNLOAD_URL } from '../account/download-app.tsx'
import { AppDialog } from '../components/dialog.tsx'
import { Panel } from '../components/panel.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { cn } from '../lib/utils.ts'
import { AppLink, Segmented } from '../tiers/parts.tsx'
import { MatchDetailView, type OpenProfile } from './match-detail.tsx'
import type { LoadMatchDetail } from './match-history.tsx'
import {
  defaultQueue,
  inRange,
  QUEUE_NAME,
  type RankedQueue,
  type RankedRange,
  rangeStats,
  rankLabel,
  signed,
} from './ranked-model.ts'
import { ChampionLpPanel, FormPanel, Headline, QueueCard, SeasonPanel, WinLossPanel } from './ranked-parts.tsx'

const LpChart = lazy(() => import('./lp-chart.tsx'))

const RANGES: { value: RankedRange; label: string }[] = [
  { value: '30d', label: '30 days' },
  { value: 'season', label: 'Season' },
]

/**
 * Ranked tab (SPEC §3.1, approved mock 2026-12-16): queue cards + 30 days/Season drive every panel; LP history chart
 * beside the headline, season stats, LP per win/loss, LP by champion and ranked form. Own facts only (SPEC §5).
 */
export function RankedTab({
  profile,
  loadDetail,
  onOpenProfile,
}: {
  profile: Profile
  loadDetail?: LoadMatchDetail | undefined
  onOpenProfile?: OpenProfile | undefined
}) {
  const [queue, setQueue] = useState<RankedQueue>(() => defaultQueue(profile.rank, profile.flexRank))
  const [range, setRange] = useState<RankedRange>('season')
  const [game, setGame] = useState<{ game: LpGame; point: LpPoint } | null>(null)
  const rank = queue === 'solo' ? profile.rank : profile.flexRank
  const all = profile.lpHistory[queue]
  const points = inRange(all, range, profile.asOf)
  const stats = rangeStats(points)
  const season = queue === 'solo' ? profile.season : profile.flexSeason
  const exact = points.some((p) => p.kind === 'game')

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <fieldset
          aria-label="Queue"
          className="m-0 grid min-w-0 grid-cols-2 gap-2.5 border-0 p-0 max-sm:w-full sm:flex sm:flex-wrap"
        >
          {(['solo', 'flex'] as const).map((q) => (
            <QueueCard
              key={q}
              queue={q}
              rank={q === 'solo' ? profile.rank : profile.flexRank}
              selected={queue === q}
              onSelect={() => setQueue(q)}
            />
          ))}
        </fieldset>
        <Segmented label="Range" value={range} onChange={setRange} options={RANGES} />
      </div>
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start">
        {/* Two columns from lg; below it one column in the mock's order (contents + order). */}
        <div className="contents lg:flex lg:flex-col lg:gap-4">
          <div className="max-lg:order-1">
            <Headline rank={rank} queue={queue} range={range} stats={stats} />
          </div>
          <div className="max-lg:order-3">
            <SeasonPanel
              rank={rank}
              queue={queue}
              stats={stats}
              points={points.length}
              lastSeason={season.lastSeason}
            />
          </div>
          {exact && (
            <div className="max-lg:order-4">
              <WinLossPanel points={points} />
            </div>
          )}
        </div>
        <div className="contents lg:flex lg:flex-col lg:gap-4">
          <div className="max-lg:order-2">
            <HistoryPanel
              rank={!!rank}
              queue={queue}
              range={range}
              all={all}
              points={points}
              onOpen={loadDetail ? (g, p) => setGame({ game: g, point: p }) : undefined}
            />
          </div>
          {exact && (
            <div className="max-lg:order-5">
              <ChampionLpPanel points={points} />
            </div>
          )}
          {rank && points.length >= 2 && (
            <div className="max-lg:order-6">
              <FormPanel points={points} />
            </div>
          )}
        </div>
      </div>
      {loadDetail && (
        <GameDialog
          open={game}
          queue={queue}
          onClose={() => setGame(null)}
          matches={profile.matches}
          loadDetail={loadDetail}
          onOpenProfile={onOpenProfile}
        />
      )}
    </div>
  )
}

function HistoryPanel({
  rank,
  queue,
  range,
  all,
  points,
  onOpen,
}: {
  rank: boolean
  queue: RankedQueue
  range: RankedRange
  all: LpPoint[]
  points: LpPoint[]
  onOpen?: ((g: LpGame, p: LpPoint) => void) | undefined
}) {
  const name = QUEUE_NAME[queue]
  if (!rank)
    return (
      <Panel title="LP history">
        <Empty title={`No ${name} rank yet`} body={`Your LP line starts with your first ranked ${name} game.`} />
      </Panel>
    )
  if (all.length < 2) return <ThinPanel point={all[0]} />
  if (points.length === 0)
    return (
      <Panel title="LP history">
        <Empty title="No ranked games in the last 30 days" body="Switch to Season to see the whole line." />
      </Panel>
    )
  const games = points.reduce((a, p) => a + p.games.length, 0)
  return (
    <Panel
      title="LP history"
      aside={`${points.length} ${points.length === 1 ? 'point' : 'points'} · ${games} ${games === 1 ? 'game' : 'games'}`}
    >
      <Legend />
      <Suspense fallback={<Skeleton className="m-4 h-[288px] max-sm:h-[188px]" />}>
        <LpChart points={points} queueName={name} drawKey={`${queue}-${range}`} onOpen={onOpen} />
      </Suspense>
    </Panel>
  )
}

function Legend() {
  const sample = 'inline-flex items-center gap-[5px]'
  return (
    <div aria-hidden="true" className="flex flex-wrap gap-x-3.5 gap-y-1.5 px-4 pt-2.5 text-12 text-fg-faint">
      <span className={sample}>
        <i className="inline-block size-2.5 rounded-full bg-win" /> Win
      </span>
      <span className={sample}>
        <i className="inline-block size-2.5 scale-[.85] rotate-45 bg-loss" /> Loss
      </span>
      <span className={sample}>
        <svg width="12" height="12" aria-hidden="true">
          <rect x="1.5" y="1.5" width="9" height="9" fill="none" stroke="var(--color-fg-sub)" strokeWidth="1.5" />
        </svg>
        Several games, no app
        <svg width="22" height="6" aria-hidden="true">
          <path d="M0 3H22" stroke="var(--color-fg-sub)" strokeDasharray="3 3" />
        </svg>
      </span>
      <span className={sample}>
        <svg width="12" height="12" aria-hidden="true">
          <circle cx="6" cy="6" r="4" fill="none" stroke="var(--color-fg-faint)" strokeWidth="1.5" />
        </svg>
        LP change, no game
      </span>
    </div>
  )
}

function Empty({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-2.5 px-4 py-7 text-center">
      <h3 className="font-label text-22 font-bold">{title}</h3>
      <p className="max-w-[440px] text-fg-sub">{body}</p>
      {children}
    </div>
  )
}

/** Decision 17 D: one point so far; web nudges the desktop app, the app itself says the statement alone. */
function ThinPanel({ point }: { point: LpPoint | undefined }) {
  const { surface } = useAccount()
  const web = surface === 'web'
  return (
    <Panel title="LP history">
      <Empty
        title={point ? 'One point so far' : 'Not tracked yet'}
        body={`Your line starts after your next ranked game. ${web ? 'Play with the desktop app open and every game gets its exact LP.' : 'Keep the app open while you play and every game gets its exact LP.'}`}
      >
        {web && (
          <AppLink
            href={DOWNLOAD_URL}
            className="inline-flex h-11 items-center rounded-fc bg-accent px-4 label-caps text-13 text-accent-ink sm:h-9"
          >
            Get the desktop app
          </AppLink>
        )}
      </Empty>
    </Panel>
  )
}

/** A stored history row when the game is in it; else a summary from the LP game (detail still loads by id). */
function summaryOf(g: LpGame, matches: MatchSummary[], queue: RankedQueue): MatchSummary {
  return (
    matches.find((m) => m.id === g.matchId) ?? {
      ...g,
      id: g.matchId,
      queue: queue === 'solo' ? 'RANKED_SOLO' : 'RANKED_FLEX',
      visionScore: 0,
      laneOpponentId: null,
      laneOpponentName: '',
      teamFirstDragon: null,
      spells: null,
      keystone: null,
      subStyle: null,
      placement: 1,
      sessionGame: 1,
    }
  )
}

/** Click a point: the match history's own detail in the house dialog (a bottom sheet on phones). */
function GameDialog({
  open,
  queue,
  onClose,
  matches,
  loadDetail,
  onOpenProfile,
}: {
  open: { game: LpGame; point: LpPoint } | null
  queue: RankedQueue
  onClose: () => void
  matches: MatchSummary[]
  loadDetail: LoadMatchDetail
  onOpenProfile?: OpenProfile | undefined
}) {
  const [detail, setDetail] = useState<{ id: string; d: MatchDetail | null; failed: boolean } | null>(null)
  const g = open?.game
  const m = g ? summaryOf(g, matches, queue) : null
  const load = (match: MatchSummary) => {
    setDetail({ id: match.id, d: null, failed: false })
    loadDetail(match).then(
      (d) => setDetail((s) => (s?.id === match.id ? { ...s, d } : s)),
      () => setDetail((s) => (s?.id === match.id ? { ...s, failed: true } : s)),
    )
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: load once per opened game
  useEffect(() => {
    if (m) load(m)
  }, [m?.id])
  const known = !!g && matches.some((x) => x.id === g.matchId)
  const delta = open?.point.delta ?? 0
  return (
    <AppDialog
      open={!!open}
      onOpenChange={(o) => !o && onClose()}
      title={g ? `${g.result === 'WIN' ? 'Victory' : 'Defeat'} · ${g.championName} · ${signed(delta)} LP` : ''}
      description={open ? `${rankLabel(open.point)} ${open.point.lp} LP after this game` : undefined}
      className={cn(
        'max-w-[760px]',
        'max-md:inset-x-0 max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:max-h-[85dvh] max-md:w-full max-md:translate-x-0 max-md:rounded-b-none max-md:motion-safe:animate-[fc-sheet-up_200ms_ease-out]',
      )}
    >
      {m && detail?.id === m.id && (
        <div className="-mx-5 -mb-5" aria-busy={(!detail.d && !detail.failed) || undefined}>
          <span role="status" className="sr-only">
            {detail.failed ? "Couldn't load this match" : detail.d ? 'Match loaded' : 'Loading match'}
          </span>
          {detail.failed ? (
            <p className="p-4 text-13 text-fg-sub">
              Couldn't load this match.{' '}
              <button type="button" onClick={() => load(m)} className="cursor-pointer text-accent underline">
                Try again
              </button>
            </p>
          ) : (
            <MatchDetailView match={m} detail={detail.d} window={known ? matches : []} onOpenProfile={onOpenProfile} />
          )}
        </div>
      )}
    </AppDialog>
  )
}
