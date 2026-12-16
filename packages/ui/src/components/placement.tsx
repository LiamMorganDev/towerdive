import type { MatchParticipant } from '@towerdive/shared'
import { ordinal } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'

export function Placement({ player }: { player: Pick<MatchParticipant, 'placement' | 'award'> }) {
  const { placement: n, award } = player
  return award ? (
    <span
      title={award === 'MVP' ? 'MVP: best on the winning team' : 'VALOR: best on the losing team'}
      className={cn(
        'rounded-[3px] px-1 label-caps text-11 leading-[16px]',
        award === 'MVP' ? 'bg-warn/15 text-warn' : 'bg-valor/15 text-valor',
      )}
    >
      {award}
    </span>
  ) : (
    <span
      title={`${ordinal(n)} best of 10 players`}
      className="rounded-[3px] bg-seam px-1 text-11 leading-[16px] text-fg-sub"
    >
      {ordinal(n)}
    </span>
  )
}
