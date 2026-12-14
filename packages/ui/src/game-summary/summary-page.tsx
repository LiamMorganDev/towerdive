import { useRef } from 'react'
import { Panel } from '../components/panel.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import type { OpenProfile } from '../profile/match-detail.tsx'
import { TopNav } from '../profile/nav.tsx'
import { StatsFooter } from '../stats/page-shell.tsx'
import type { Navigate } from '../tiers/parts.tsx'
import { Debrief, type DebriefState } from './debrief.tsx'
import { type GameSummaryRecord, matchIdOf } from './model.ts'
import { type SavePng, ShareActions } from './share-actions.tsx'
import { CARD_H, CARD_W, type CardArt, ShareCard } from './share-card.tsx'

const ANNOUNCE: Record<DebriefState['status'], string> = {
  none: '',
  pending: 'Waiting for Riot’s match data',
  ready: 'Match data loaded',
  failed: 'Couldn’t get the full match',
}

/**
 * End-game summary (SPEC §3.2, approved mock 2026-12-12): the share card on top (it is the page header), the debrief
 * below. While Riot's match data is pending, the card holds a card-sized skeleton and hides the share actions until
 * all stats are ready.
 */
export function GameSummaryPage({
  record,
  art,
  debrief,
  onSave,
  onNavigate,
  onOpenProfile,
}: {
  record: GameSummaryRecord | null
  art: CardArt | null
  debrief: DebriefState
  onSave?: SavePng | undefined
  onNavigate?: Navigate | undefined
  onOpenProfile?: OpenProfile | undefined
}) {
  const card = useRef<HTMLDivElement>(null)
  const matchId = record && matchIdOf(record)
  const pending = debrief.status === 'pending'
  const placement =
    debrief.status === 'ready' ? (debrief.detail.participants.find((p) => p.isPlayer)?.placement ?? null) : null
  const date = record ? new Date(record.eog.endedAt).toISOString().slice(0, 10) : ''
  return (
    <div className="min-h-dvh">
      <TopNav onNavigate={onNavigate} />
      <main className="mx-auto flex max-w-[1200px] flex-col gap-4 px-4 pt-4 pb-8 md:px-10 md:pt-5">
        <h1 className="sr-only">Game summary</h1>
        {record ? (
          <>
            <div className="flex flex-col gap-2.5 md:items-center">
              <div className="w-full md:max-w-[760px]" aria-busy={pending || undefined}>
                {pending ? (
                  <Skeleton className="w-full rounded-fc seam" style={{ aspectRatio: `${CARD_W} / ${CARD_H}` }} />
                ) : (
                  <ShareCard key={record.eog.gameId} record={record} art={art} placement={placement} cardRef={card} />
                )}
              </div>
              {!pending && (
                <ShareActions
                  card={card}
                  fileName={`towerdive-${(art?.id ?? 'game').toLowerCase()}-${date}.png`}
                  onSave={onSave}
                />
              )}
            </div>
            <span role="status" className="sr-only">
              {ANNOUNCE[debrief.status]}
            </span>
            <Debrief state={debrief} matchId={matchId} onOpenProfile={onOpenProfile} onNavigate={onNavigate} />
          </>
        ) : (
          <Panel title="Game summary">
            <p className="px-4 py-3.5 text-13 text-fg-sub">
              No game yet. Finish a game with towerdive open and its summary and share card land here.
            </p>
          </Panel>
        )}
      </main>
      <StatsFooter />
    </div>
  )
}
