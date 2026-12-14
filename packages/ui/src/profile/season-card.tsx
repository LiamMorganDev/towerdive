import type { Profile, Rank, SeasonCard as Season } from '@towerdive/shared'
import { type ReactNode, useState } from 'react'
import { Panel } from '../components/panel.tsx'
import { pct, rankName, shortDate } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'
import { Segmented } from '../tiers/parts.tsx'

type SeasonQueue = 'solo' | 'flex'
const QUEUES: { value: SeasonQueue; label: string }[] = [
  { value: 'solo', label: 'Solo/Duo' },
  { value: 'flex', label: 'Flex' },
]

/**
 * Season card (SPEC §3.1 Insights): per ranked queue, current rank and season record, peak and LP movement since
 * towerdive started tracking, last season's final rank. Own rank facts only (SPEC §5).
 */
export function SeasonCard({ profile }: { profile: Pick<Profile, 'rank' | 'flexRank' | 'season' | 'flexSeason'> }) {
  const [queue, setQueue] = useState<SeasonQueue>('solo')
  const rank = queue === 'solo' ? profile.rank : profile.flexRank
  const season = queue === 'solo' ? profile.season : profile.flexSeason
  return (
    <Panel
      id="season-h"
      title="Season"
      aside={<Segmented label="Season queue" value={queue} onChange={setQueue} options={QUEUES} />}
    >
      <SeasonStats rank={rank} season={season} queueName={queue === 'solo' ? 'Solo/Duo' : 'Flex'} />
    </Panel>
  )
}

function SeasonStats({ rank, season, queueName }: { rank: Rank | null; season: Season; queueName: string }) {
  const games = rank ? rank.wins + rank.losses : 0
  // Peak and movement need two snapshots; with fewer they stay dashes.
  const tracked = season.snapshots >= 2
  const note =
    rank && !tracked
      ? `${season.start ? `Tracking since ${shortDate(season.start.at)}. ` : ''}Peak and LP movement fill in as you play ranked.`
      : !rank && !season.peak
        ? `Peak and LP movement start once you play ranked ${queueName}.`
        : null
  return (
    <>
      <div className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-3">
        <Stat label="Current">
          {rank ? (
            <>
              <Figure>{rankName(rank)}</Figure> <span className="text-fg-sub">{rank.lp} LP</span>
            </>
          ) : (
            <Figure className="text-fg-sub">Unranked</Figure>
          )}
        </Stat>
        <Stat label="Season">
          <Figure>{rank ? `${rank.wins}W ${rank.losses}L · ${pct(rank.wins, games)}` : '0 games'}</Figure>
        </Stat>
        <Stat label="Peak">{tracked && season.peak ? <Figure>{rankName(season.peak)}</Figure> : <Dash />}</Stat>
        <Stat label="Last season">{season.lastSeason ? <Figure>{rankName(season.lastSeason)}</Figure> : <Dash />}</Stat>
        <Stat label="Since tracking">
          {tracked && season.lpChange !== null ? (
            <Figure className={season.lpChange >= 0 ? 'text-win' : 'text-loss'}>
              <span aria-hidden="true">{season.lpChange >= 0 ? '▲' : '▼'} </span>
              {season.lpChange >= 0 ? '+' : '−'}
              {Math.abs(season.lpChange)} LP
            </Figure>
          ) : (
            <Dash />
          )}
        </Stat>
      </div>
      {note && <p className="px-4 py-2.5 text-13 text-fg-faint seam-t">{note}</p>}
    </>
  )
}

const Stat = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="min-w-0">
    <div className="text-11 text-fg-faint">{label}</div>
    {children}
  </div>
)
const Figure = ({ children, className }: { children: ReactNode; className?: string }) => (
  <span className={cn('font-label text-20 leading-tight font-bold', className)}>{children}</span>
)
const Dash = () => (
  <Figure className="text-fg-faint">
    —<span className="sr-only">Not tracked yet</span>
  </Figure>
)
