import type { Rank } from '@towerdive/shared'
import { Panel } from '../components/panel.tsx'
import { RankEmblem } from '../components/riot-art.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { pct, rankName } from '../lib/format.ts'

/** One "Ranked" panel, a column per ranked queue; unranked queues stay listed. Ranked 5s has no rank source yet. */
export function RankCard({ rank, flexRank }: { rank: Rank | null; flexRank: Rank | null }) {
  return (
    <Panel title="Ranked">
      <div className="grid grid-cols-2 gap-px bg-seam">
        <QueueRank label="Solo/Duo" rank={rank} />
        <QueueRank label="Flex" rank={flexRank} />
      </div>
    </Panel>
  )
}

/** RankCard's two queue columns with the emblem, tier and LP lines still to come. */
export function RankCardSkeleton() {
  return (
    <Panel title="Ranked" busy>
      <div className="grid grid-cols-2 gap-px bg-seam">
        {['Solo/Duo', 'Flex'].map((label) => (
          <div key={label} className="grid justify-items-center gap-1 bg-raised px-2 py-3 text-center">
            <Skeleton className="size-21 rounded-full" />
            <span className="label-caps text-12 text-fg-faint">{label}</span>
            <Skeleton className="my-1 h-[18px] w-24" />
            <Skeleton className="my-[3px] h-3 w-20" />
          </div>
        ))}
      </div>
    </Panel>
  )
}

function QueueRank({ label, rank }: { label: string; rank: Rank | null }) {
  return (
    <div className="grid justify-items-center gap-1 bg-raised px-2 py-3 text-center">
      <span className="grid size-21 place-items-center rounded-full bg-raised-2 text-fg-faint">
        {rank ? (
          <RankEmblem tier={rank.tier} size={72} />
        ) : (
          <span aria-hidden="true" className="font-label text-30 font-bold">
            ?
          </span>
        )}
      </span>
      <span className="label-caps text-12 text-fg-faint">{label}</span>
      {rank ? (
        <>
          <span className="font-label text-20 leading-tight font-bold">{rankName(rank)}</span>
          <span className="text-13 text-fg-sub">
            {rank.lp} LP · {pct(rank.wins, rank.wins + rank.losses)}
            <span className="sr-only">
              {' '}
              win rate, {rank.wins}W {rank.losses}L
            </span>
          </span>
        </>
      ) : (
        <>
          <span className="font-label text-20 leading-tight font-bold text-fg-sub">Unranked</span>
          <span className="text-13 text-fg-sub">
            <span aria-hidden="true">—</span>
            <span className="sr-only">No games this season yet</span>
          </span>
        </>
      )}
    </div>
  )
}
