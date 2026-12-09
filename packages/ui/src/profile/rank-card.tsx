import type { Rank } from '@facecheck/shared'
import { ShieldQuestion } from 'lucide-react'
import { Panel } from '../components/panel.tsx'
import { RankEmblem } from '../components/riot-art.tsx'
import { pct, rankName } from '../lib/format.ts'

export function RankCard({ rank }: { rank: Rank | null }) {
  const games = rank ? rank.wins + rank.losses : 0
  return (
    <Panel title="Ranked Solo/Duo">
      {rank ? (
        <div className="flex items-center gap-4 p-4">
          <span className="grid size-18 shrink-0 place-items-center rounded-full bg-raised-2">
            <RankEmblem tier={rank.tier} size={64} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="font-label text-[24px] leading-tight font-bold">{rankName(rank)}</div>
            <div className="text-fg-sub">{rank.lp} LP</div>
          </div>
          <div className="text-right">
            <div className="text-fg-sub">
              {rank.wins}W {rank.losses}L
            </div>
            <div className="text-[13px] text-fg-faint">{pct(rank.wins, games)} win rate</div>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-4 p-4">
          <span className="grid size-18 shrink-0 place-items-center rounded-full bg-raised-2 text-fg-faint">
            <ShieldQuestion aria-hidden="true" className="size-7 stroke-[1.5]" />
          </span>
          <div>
            <div className="font-label text-[24px] leading-tight font-bold text-fg-sub">Unranked</div>
            <div className="text-[13px] text-fg-faint">No ranked solo games this season yet</div>
          </div>
        </div>
      )}
    </Panel>
  )
}
