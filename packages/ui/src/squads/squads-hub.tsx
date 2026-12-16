import {
  type MySquads,
  type Platform,
  SQUADS_CAP,
  type SquadInput,
  type SquadSuggestion,
  type SquadSummary,
} from '@towerdive/shared'
import { CloudOff, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { signInUnavailable, useAccount } from '../account/account-context.tsx'
import { PlayerIcon, regionOf } from '../account/avatar.tsx'
import { Button } from '../components/button.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { pct, record } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'
import { TopNav } from '../profile/nav.tsx'
import { AppLink, type Navigate, NavigateContext } from '../tiers/parts.tsx'
import { SquadEditor, type SquadSaveResult } from './squad-editor.tsx'
import { SquadIcon, SquadSplash, SquadTag } from './squad-icon.tsx'

export type SquadsHubState =
  | { status: 'loading' }
  | { status: 'signedout' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: MySquads }

export type SquadsHubProps = {
  state: SquadsHubState
  /** Opens the New squad drawer right away (e.g. `/squads?new=1`). */
  initialCreate?: boolean | undefined
  onRetry?: (() => void) | undefined
  onCreate: (input: SquadInput) => Promise<SquadSaveResult>
  loadSuggestions?:
    | ((params: { squadId?: string | undefined; platform: Platform }) => Promise<SquadSuggestion[]>)
    | undefined
  onNavigate?: Navigate | undefined
}

const SAMPLE_SQUAD: SquadSummary = {
  id: 'sample',
  slug: 'thursday-flex-stack',
  name: 'Thursday Flex Stack',
  tagline: 'Flex every Thursday. Tilt every Friday.',
  tag: '',
  iconId: null,
  effectiveIconId: null,
  icon: null,
  effectiveIcon: null,
  theme: null,
  splashChampion: null,
  splashSkin: null,
  signatureChampions: [],
  defaultQueue: null,
  defaultSeason: null,
  platform: 'EUW1',
  ownerId: 'sample',
  ownerName: 'Nightlane',
  memberCount: 5,
  memberIcons: [null, null, null, null, null],
  games: 86,
  wins: 53,
  losses: 33,
  winRate: 62,
  createdAt: '2026-12-12T00:00:00Z',
  updatedAt: '2026-12-14T00:00:00Z',
}

/** "My squads" hub page (Decisions 16 & 17). */
export function SquadsHub({ state, initialCreate, onRetry, onCreate, loadSuggestions, onNavigate }: SquadsHubProps) {
  const { state: accountState, openSignIn } = useAccount()
  const [creating, setCreating] = useState(Boolean(initialCreate))
  const noSignIn = signInUnavailable(accountState)

  const owned = state.status === 'ready' ? state.data.owned : []
  const memberOf = state.status === 'ready' ? state.data.memberOf : []
  const cap = state.status === 'ready' ? state.data.cap : SQUADS_CAP
  const atCap = owned.length >= cap
  const emptySlots = Math.max(0, cap - owned.length)

  useEffect(() => {
    if (initialCreate && !atCap) setCreating(true)
  }, [initialCreate, atCap])

  return (
    <NavigateContext value={onNavigate}>
      <div className="flex min-h-dvh flex-col">
        <TopNav current="squads" onNavigate={onNavigate} />
        <main className="mx-auto w-full min-w-0 max-w-[1440px] flex-1 px-4 py-4 md:px-10 md:py-6">
          {state.status === 'loading' && <HubSkeleton />}

          {state.status === 'signedout' && (
            <div className="grid items-center gap-6 py-6 md:grid-cols-2 md:py-12">
              <div className="flex flex-col items-start gap-3">
                <h1 className="font-label text-30 leading-[0.95] font-bold md:text-40">Squads</h1>
                <p className="max-w-[46ch] text-16 text-fg-sub">
                  Add your duo or your five-stack. See who you win with, which lineups work and which champs click
                  together. Shareable by link.
                </p>
                <div className="mt-1">
                  <Button disabled={noSignIn} onClick={() => openSignIn()}>
                    Sign in to make one
                  </Button>
                </div>
              </div>
              <div className="pointer-events-none opacity-60 select-none" aria-hidden="true">
                <SquadCard squad={SAMPLE_SQUAD} showOwner={false} decorative />
              </div>
            </div>
          )}

          {state.status === 'error' && (
            <div role="alert" className="flex flex-col items-start gap-3 py-10">
              <CloudOff aria-hidden="true" className="size-6 text-fg-faint" />
              <h1 className="font-label text-24 leading-tight font-bold">Couldn't load your squads</h1>
              <p className="max-w-[60ch] text-fg-sub">{state.message}</p>
              {onRetry && (
                <Button variant="outline" onClick={onRetry}>
                  Try again
                </Button>
              )}
            </div>
          )}

          {state.status === 'ready' && (
            <div className="grid gap-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h1 className="font-label text-30 leading-[0.95] font-bold md:text-40">My squads</h1>
                  {owned.length === 0 && (
                    <p className="mt-1.5 text-14 text-fg-sub">
                      Group 2 to 10 friends in the same region and see how you do together.
                    </p>
                  )}
                </div>
                <div className="flex flex-col items-end gap-1">
                  <Button
                    disabled={atCap}
                    title={atCap ? `You've got ${cap} squads. Delete one to make another.` : undefined}
                    onClick={() => setCreating(true)}
                  >
                    <Plus aria-hidden="true" />
                    New squad
                  </Button>
                  {atCap && (
                    <span className="text-12 text-fg-faint">You've got {cap} squads. Delete one to make another.</span>
                  )}
                </div>
              </div>

              <section aria-label="Your squads" className="grid gap-3">
                <div className="flex items-center justify-between label-caps text-11 text-fg-faint">
                  <span>Your squads</span>
                  <span>
                    {owned.length}/{cap}
                  </span>
                </div>
                <div className="grid gap-4 md:grid-cols-3">
                  {owned.map((s) => (
                    <SquadCard key={s.id} squad={s} showOwner={false} onNavigate={onNavigate} />
                  ))}
                  {Array.from({ length: emptySlots }, (_, n) => n + owned.length + 1).map((slotNum) => (
                    <button
                      key={`slot-${slotNum}`}
                      type="button"
                      onClick={() => setCreating(true)}
                      className="flex min-h-[104px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-fc border border-dashed border-seam-strong p-3 text-12 text-fg-faint transition-colors duration-150 hover:border-accent hover:text-fg"
                    >
                      <Plus aria-hidden="true" className="size-5" />
                      <span>New squad</span>
                    </button>
                  ))}
                </div>
              </section>

              {memberOf.length > 0 && (
                <section aria-label="Squads you're in" className="grid gap-3">
                  <div className="label-caps text-11 text-fg-faint">You're in</div>
                  <div className="grid gap-4 md:grid-cols-3">
                    {memberOf.map((s) => (
                      <SquadCard key={s.id} squad={s} showOwner onNavigate={onNavigate} />
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </main>

        {state.status === 'ready' && (
          <SquadEditor
            open={creating && !atCap}
            onClose={() => setCreating(false)}
            mode="create"
            loadSuggestions={loadSuggestions}
            onSave={async (payload) => {
              if (payload.mode !== 'create') return { ok: false, code: 'bad' }
              const res = await onCreate(payload.input)
              if (res.ok && onNavigate) {
                onNavigate(`/squad/${encodeURIComponent(res.squad.slug)}`)
              }
              return res
            }}
          />
        )}
      </div>
    </NavigateContext>
  )
}

function SquadCard({
  squad,
  showOwner,
  decorative,
  onNavigate,
}: {
  squad: SquadSummary
  showOwner: boolean
  decorative?: boolean | undefined
  onNavigate?: Navigate | undefined
}) {
  const dim = squad.games < 10
  const shownIcons = squad.memberIcons
    .slice(0, 6)
    .map((iconId, n) => ({ id: `${squad.id}-${n}-${iconId ?? 'x'}`, iconId, offset: n > 0 }))
  const extra = Math.max(0, squad.memberCount - shownIcons.length)
  // D7 B: the card wears the squad's theme, its splash under a dark scrim, an accent-tinted border and the [TAG].
  const inner = (
    <div
      data-theme={squad.theme ?? undefined}
      className="relative isolate flex h-full min-h-[118px] flex-col justify-between gap-3 overflow-hidden rounded-fc border border-[color-mix(in_oklab,var(--color-accent)_48%,var(--color-seam))] bg-raised p-3.5 text-fg panel-rim transition-colors duration-150 group-hover:border-accent"
    >
      {squad.splashChampion != null && squad.splashSkin != null && (
        <>
          <SquadSplash
            championId={squad.splashChampion}
            skinNum={squad.splashSkin}
            className="inset-0 size-full opacity-62"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(110deg,color-mix(in_oklab,var(--color-ground)_90%,transparent)_12%,color-mix(in_oklab,var(--color-ground)_52%,transparent)_100%)]"
          />
        </>
      )}
      <div className="flex items-center gap-2.5">
        <SquadIcon icon={squad.effectiveIcon} name={squad.name} size={40} />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <SquadTag tag={squad.tag} />
            <span className="truncate font-label text-18 leading-tight font-bold text-fg">{squad.name}</span>
          </div>
          <div className="truncate text-12 text-fg-faint">
            {squad.memberCount} members · {regionOf(squad.platform)}
            {showOwner ? ` · by ${squad.ownerName}` : ''}
          </div>
        </div>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center" aria-hidden="true">
          {shownIcons.map((item) => (
            <span key={item.id} className={cn('inline-flex rounded-full ring-2 ring-raised', item.offset && '-ml-1.5')}>
              <PlayerIcon iconId={item.iconId} name={squad.name} size={24} />
            </span>
          ))}
          {extra > 0 && <span className="ml-1.5 text-12 text-fg-faint">+{extra}</span>}
        </span>
        <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap', dim && 'text-fg-faint')}>
          <span className="text-13 font-semibold">{squad.games > 0 ? pct(squad.wins, squad.games) : '–'}</span>
          <span className="text-12 text-fg-faint">{record(squad.wins, squad.losses)}</span>
        </span>
      </div>
    </div>
  )

  if (decorative) return inner
  return (
    <AppLink
      href={`/squad/${encodeURIComponent(squad.slug)}`}
      onNavigate={onNavigate}
      className="group block rounded-fc"
    >
      {inner}
    </AppLink>
  )
}

/** Loading: the ready hub's heading row, "Your squads" label and squad cards (icon, name, member faces, record). */
function HubSkeleton() {
  return (
    <div aria-busy="true" className="grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Skeleton className="h-[29px] w-44 md:h-[38px] md:w-56" />
        <Skeleton className="h-9 w-32 rounded-fc" />
      </div>
      <div className="grid gap-3">
        <div className="flex items-center justify-between">
          <Skeleton className="h-2.5 w-20" />
          <Skeleton className="h-2.5 w-6" />
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex min-h-[118px] flex-col justify-between gap-3 rounded-fc bg-raised p-3.5 seam">
              <div className="flex items-center gap-2.5">
                <Skeleton className="size-10 shrink-0 rounded-fc" />
                <div className="grid flex-1 gap-1.5">
                  <Skeleton className="h-[18px] w-3/5" />
                  <Skeleton className="h-3 w-2/5" />
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex">
                  {[0, 1, 2, 3].map((n) => (
                    <Skeleton key={n} className={cn('size-6 rounded-full ring-2 ring-raised', n > 0 && '-ml-1.5')} />
                  ))}
                </span>
                <Skeleton className="h-3.5 w-20" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
