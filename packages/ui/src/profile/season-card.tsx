import type { Rank, SeasonCard as Season } from '@towerdive/shared'
import { ShieldQuestion } from 'lucide-react'
import type { ReactNode } from 'react'
import { LowSampleTag } from '../components/low-sample.tsx'
import { Panel } from '../components/panel.tsx'
import { RankEmblem } from '../components/riot-art.tsx'
import { pct, rankName, shortDate } from '../lib/format.ts'
import { isLowSample } from '../lib/sample.ts'
import { cn } from '../lib/utils.ts'

/**
 * Season card (SPEC §3.1 Insights): current Solo/Duo rank and season record, then peak and LP movement since
 * towerdive started tracking, then last season's final rank. Own rank facts only (SPEC §5).
 */
export function SeasonCard({ rank, season }: { rank: Rank | null; season: Season }) {
  const games = rank ? rank.wins + rank.losses : 0
  // Ranked but under 2 snapshots: Peak and Movement keep their place as dashes until a second snapshot lands.
  const thin = !!rank && season.snapshots < 2
  const showPeak = thin || !!season.peak
  const showMove = thin || season.lpChange !== null
  const note = thin
    ? `${season.start ? `Tracking since ${shortDate(season.start.at)}. ` : ''}Peak and LP movement fill in as you play ranked.`
    : !rank && !season.peak
      ? 'Peak and LP movement start once you play ranked Solo/Duo.'
      : null
  return (
    <Panel
      id="season-h"
      title="Season"
      aside={season.start ? `Solo/Duo · since ${shortDate(season.start.at)}` : 'Solo/Duo'}
    >
      <div className="flex flex-wrap items-center gap-4 p-4">
        {rank ? (
          <>
            <span className="grid size-18 shrink-0 place-items-center rounded-full bg-raised-2">
              <RankEmblem tier={rank.tier} size={56} />
            </span>
            <div className="min-w-0 flex-1">
              <Caps>Now</Caps>
              <div className="font-label text-24 leading-tight font-bold">{rankName(rank)}</div>
              <div className="text-13 text-fg-sub">{rank.lp} LP</div>
            </div>
            <div className="text-right">
              <Caps>This season</Caps>
              <div className="flex items-center justify-end gap-1.5 font-label text-20 leading-tight font-bold">
                {pct(rank.wins, games)}
                {isLowSample(games) && <LowSampleTag />}
              </div>
              <div className="text-13 text-fg-sub">
                {rank.wins}W {rank.losses}L · {games} games
              </div>
            </div>
          </>
        ) : (
          <>
            <span className="grid size-18 shrink-0 place-items-center rounded-full bg-raised-2 text-fg-faint">
              <ShieldQuestion aria-hidden="true" className="size-7 stroke-[1.5]" />
            </span>
            <div className="min-w-0">
              <div className="font-label text-24 leading-tight font-bold text-fg-sub">Unranked</div>
              <div className="text-12 text-fg-faint">No ranked Solo/Duo games this season yet</div>
            </div>
          </>
        )}
      </div>
      {(showPeak || showMove) && (
        <div className={cn('grid seam-t', showPeak && showMove && 'sm:grid-cols-2')}>
          {showPeak && (
            <Cell>
              <Caps>Peak</Caps>
              {season.peak && !thin ? (
                <div className="flex items-center gap-2">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-raised-2">
                    <RankEmblem tier={season.peak.tier} size={26} />
                  </span>
                  <div className="min-w-0">
                    <Figure>{rankName(season.peak)}</Figure>
                    <div className="text-12 text-fg-faint">
                      {season.peak.lp} LP · {shortDate(season.peak.at)}
                    </div>
                  </div>
                </div>
              ) : (
                <Dash />
              )}
            </Cell>
          )}
          {showMove && (
            <Cell className={cn(showPeak && 'max-sm:seam-t sm:border-l sm:border-seam')}>
              <Caps>Movement</Caps>
              {rank && season.start && season.lpChange !== null && !thin ? (
                <Movement rank={rank} start={season.start} lpChange={season.lpChange} />
              ) : (
                <Dash />
              )}
            </Cell>
          )}
        </div>
      )}
      {note && <p className="px-4 py-2.5 text-13 text-fg-faint seam-t">{note}</p>}
      {season.lastSeason && (
        <p className="flex items-center gap-1.5 px-4 py-2.5 text-13 text-fg-faint seam-t">
          <RankEmblem tier={season.lastSeason.tier} size={20} />
          <span>
            Last season:{' '}
            <span className="font-semibold text-fg-sub">
              {rankName(season.lastSeason)} · {season.lastSeason.lp} LP
            </span>{' '}
            (final rank)
          </span>
        </p>
      )}
    </Panel>
  )
}

function Movement({ rank, start, lpChange }: { rank: Rank; start: NonNullable<Season['start']>; lpChange: number }) {
  const up = lpChange >= 0
  const since = rank.wins + rank.losses - (start.wins + start.losses)
  const wins = rank.wins - start.wins
  return (
    <>
      <Figure className={up ? 'text-win' : 'text-loss'}>
        <span aria-hidden="true">{up ? '▲' : '▼'} </span>
        {up ? '+' : '−'}
        {Math.abs(lpChange)} LP
      </Figure>
      <div className="text-12 text-fg-faint">
        since {shortDate(start.at)} · {since} games, {wins}W {since - wins}L
      </div>
    </>
  )
}

const Caps = ({ children }: { children: ReactNode }) => (
  <div className="label-caps text-11 text-fg-faint">{children}</div>
)
const Figure = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cn('font-label text-20 leading-tight font-bold', className)}>{children}</div>
)
const Cell = ({ children, className }: { children: ReactNode; className?: string | undefined }) => (
  <div className={cn('min-w-0 px-4 py-3', className)}>{children}</div>
)
const Dash = () => (
  <div className="font-label text-20 leading-tight font-bold text-fg-faint">
    —<span className="sr-only">Not tracked yet</span>
  </div>
)
