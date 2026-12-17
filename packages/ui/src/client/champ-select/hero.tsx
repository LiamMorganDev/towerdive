import type { MatchupRow, Role } from '@towerdive/shared'
import type { ReactNode } from 'react'
import { Button } from '../../components/button.tsx'
import { Skeleton } from '../../components/skeleton.tsx'
import { roleLabel } from '../../lib/format.ts'
import { cn } from '../../lib/utils.ts'
import { AppLink, type Navigate, vsHref } from '../../tiers/parts.tsx'
import { type LaneBand, laneVerdict } from './model.ts'
import { NUM, Rec, Slot } from './parts.tsx'

type Champ = { key: number; id: string; name: string }
type WL = { games: number; wins: number } | null | undefined

export const HERO_COPY = {
  down: 'Stats are napping. Your client is untouched.',
  noLane: (role: Role) => `Their ${roleLabel[role].toLowerCase()} isn't out yet. Counters land when they lock.`,
}

const pct = (v: number) => `${(v * 100).toFixed(1)}%`
const VERDICT_TONE: Record<LaneBand, { glyph: string; className: string }> = {
  ahead: { glyph: '▲', className: 'text-win' },
  even: { glyph: '●', className: '' },
  behind: { glyph: '▼', className: 'text-loss' },
}
/** @15 figures: label, row field, the lead that fills half the track. */
const AT15 = [
  ['Gold @15', 'goldAt15', 500],
  ['XP @15', 'xpAt15', 400],
  ['CS @15', 'csAt15', 20],
] as const

/**
 * One diverging bar (decision 2): a zero line in the middle, the fill grows right (▲, win blue) when you're ahead and
 * left (▼, loss pink) when behind, the signed value at the end. `v` undefined = loading (skeleton), null = no figure.
 */
function DivergingBar({ label, v, full }: { label: string; v: number | null | undefined; full: number }) {
  const r = v == null ? 0 : Math.round(v)
  const w = Math.min(50, (Math.abs(r) / full) * 50)
  const tone = r > 0 ? 'text-win' : r < 0 ? 'text-loss' : ''
  return (
    <div className="grid grid-cols-[64px_minmax(0,1fr)_56px] items-center gap-2">
      <span className="label-caps text-12 whitespace-nowrap text-fg-faint">{label}</span>
      <span aria-hidden="true" className="relative h-2 rounded-[2px] bg-raised-2">
        <span className="absolute -inset-y-[3px] left-1/2 w-(--seam) bg-seam-strong" />
        {r !== 0 && (
          <span
            className={cn('absolute inset-y-0 rounded-[2px] bg-current', tone, r > 0 ? 'left-1/2' : 'right-1/2')}
            style={{ width: `${w}%` }}
          />
        )}
      </span>
      {v === undefined ? (
        <Skeleton className="ml-auto h-[1em] w-[2.8em] text-15" />
      ) : (
        <b
          className={cn(
            'text-right font-label text-15 leading-none font-bold tabular-nums',
            v == null ? 'text-fg-faint' : tone,
          )}
        >
          {v == null ? (
            '–'
          ) : (
            <>
              <span aria-hidden="true">{r > 0 ? '▲' : r < 0 ? '▼' : '●'}</span> {r >= 0 ? '+' : '−'}
              {Math.abs(r)}
            </>
          )}
        </b>
      )}
    </div>
  )
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="grid justify-items-center gap-1">
      <span className="label-caps text-12 whitespace-nowrap text-fg-faint">{label}</span>
      <span className="flex h-[17px] items-center">{children}</span>
    </span>
  )
}

/**
 * The duel hero (decisions 1–10): you left, the lane opponent right, the gold @15 verdict biggest in the centre with
 * your record, the matchup win rate, Gold / XP / CS @15 bars, the sample and the tip. Team rails at both edges ≥1000px.
 */
export function LaneHero({
  me,
  lane,
  role,
  hovering,
  allies,
  enemies,
  row,
  rowLoading,
  laneYou,
  meYou,
  meWr,
  personalLoading,
  down,
  scope,
  onRetry,
  onNavigate,
}: {
  me: Champ | undefined
  lane: Champ | undefined
  role: Role
  hovering: boolean
  allies: (Champ | undefined)[]
  enemies: (Champ | undefined)[]
  /** Your champion vs the lane opponent; undefined when none is stored. */
  row: MatchupRow | undefined
  rowLoading: boolean
  laneYou: WL
  /** Your record on your champion in this role, and its global win rate (no opponent yet). */
  meYou: WL
  meWr: number | undefined
  personalLoading: boolean
  down: boolean
  scope: string
  onRetry: () => void
  onNavigate: Navigate
}) {
  const roleName = roleLabel[role]
  const loading = !!lane && !!me && rowLoading && !down
  const v = lane && !loading && !down ? laneVerdict(lane.name, row?.goldAt15, personalLoading ? null : laneYou) : null
  const tone = v?.band ? VERDICT_TONE[v.band] : null
  const tile = (c: Champ | undefined, dim?: boolean) => (
    <span className="block size-[72px] shrink-0 max-[999px]:size-14 max-sm:size-12 [&>*]:!size-full">
      <Slot champ={c} size={72} dim={dim} />
    </span>
  )
  const rail = (cs: (Champ | undefined)[]) => (
    <div className="flex flex-col gap-1.5 max-[999px]:hidden" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <Slot key={cs[i]?.key ?? `empty-${i}`} champ={cs[i]} size={24} />
      ))}
    </div>
  )
  const name = 'font-label text-40 leading-none font-bold max-[999px]:text-30 max-sm:text-24'

  let centre: ReactNode
  if (!lane) {
    centre = (
      <>
        <p className="m-0 font-label text-30 leading-none font-bold text-fg-sub">
          Waiting on their {roleName.toLowerCase()}
        </p>
        {me && (
          <div className="flex flex-wrap justify-center gap-x-5 gap-y-2">
            <Stat label={`You on ${me.name}`}>
              <Rec r={meYou} loading={personalLoading} failed={down} />
            </Stat>
            <Stat label={`${me.name} ${roleName.toLowerCase()} win rate`}>
              <span className={cn(NUM, meWr === undefined && 'text-fg-faint')}>
                {meWr === undefined ? '–' : pct(meWr)}
              </span>
            </Stat>
          </div>
        )}
        <p className="m-0 text-fg">{HERO_COPY.noLane(role)}</p>
      </>
    )
  } else {
    const bars = loading || down || row?.goldAt15 != null
    const wr = row?.games ? row.wins / row.games : undefined
    const nap = personalLoading && v && !v.band
    centre = (
      <>
        {(loading || down) && <p className="m-0 font-label text-30 leading-none font-bold text-fg-faint">–</p>}
        {tone && v?.verdict && (
          <p className={cn('m-0 flex items-center gap-2 font-label text-30 leading-none font-bold', tone.className)}>
            <span aria-hidden="true">{tone.glyph}</span>
            {v.verdict}
          </p>
        )}
        {me && (
          <div className="flex flex-wrap justify-center gap-x-5 gap-y-2">
            <Stat label={`You vs ${lane.name}`}>
              <Rec r={laneYou} loading={personalLoading && !down} failed={down} />
            </Stat>
            <Stat label={`${me.name} win rate`}>
              {loading ? (
                <Skeleton className="h-[1em] w-[3em] text-17" />
              ) : (
                <span className={cn(NUM, wr === undefined && 'text-fg-faint')}>{wr === undefined ? '–' : pct(wr)}</span>
              )}
            </Stat>
          </div>
        )}
        {me && bars && (
          <div className="grid w-[300px] max-w-full gap-1.5">
            {AT15.map(([label, k, full]) => (
              <DivergingBar key={k} label={label} full={full} v={loading ? undefined : down ? null : row?.[k]} />
            ))}
          </div>
        )}
        {me && row && !loading && !down && (
          <p className="m-0 text-12 text-fg-faint tabular-nums">
            {row.games.toLocaleString('en-GB')} games · {scope}
          </p>
        )}
        {down ? (
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <p className="m-0 text-fg-sub">{HERO_COPY.down}</p>
            <Button variant="outline" size="sm" onClick={onRetry}>
              Retry
            </Button>
          </div>
        ) : (
          <p className="m-0 text-fg">{loading || nap || !v ? `${lane.name}'s your lane.` : v.tip}</p>
        )}
      </>
    )
  }

  const them = (
    <>
      <span className="min-w-0">
        <span className={cn('block truncate', name, !lane && 'text-fg-sub')}>{lane?.name ?? 'Not out yet'}</span>
        <span className="mt-1 block text-12 text-fg-faint">Their {roleName.toLowerCase()}</span>
      </span>
      {tile(lane)}
    </>
  )
  return (
    <section aria-label="Your lane" aria-busy={loading || undefined} className="rounded-fc bg-raised p-4 seam">
      <div className="flex items-center gap-4 max-sm:flex-wrap">
        {rail(allies)}
        <div className="flex min-w-0 flex-1 items-center gap-3.5 max-sm:order-1">
          {tile(me, hovering)}
          <span className="min-w-0">
            <span className={cn('block truncate', name, !me && 'text-fg-sub')}>{me?.name ?? 'Not picked yet'}</span>
            <span className="mt-1 block text-12 text-fg-faint">
              You · {roleName}
              {hovering && ' · hovering'}
            </span>
          </span>
        </div>
        <div className="flex max-w-[420px] flex-none flex-col items-center gap-2.5 text-center max-[999px]:max-w-[340px] max-sm:order-3 max-sm:max-w-none max-sm:basis-full max-sm:pt-3.5 max-sm:seam-t">
          {centre}
        </div>
        <span className="sr-only">versus</span>
        <div className="flex min-w-0 flex-1 justify-end text-right max-sm:order-2">
          {lane && me ? (
            <AppLink
              href={vsHref(me.id, lane.id, role)}
              onNavigate={onNavigate}
              aria-label={`${me.name} vs ${lane.name} matchup`}
              className="group flex min-w-0 items-center gap-3.5 rounded-fc focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&:hover_.font-label]:text-accent"
            >
              {them}
            </AppLink>
          ) : (
            <div className="flex min-w-0 items-center gap-3.5">{them}</div>
          )}
        </div>
        {rail(enemies)}
      </div>
      {lane && me && (
        <div className="mt-3.5 flex justify-end pt-3 seam-t">
          <AppLink
            href={vsHref(me.id, lane.id, role)}
            onNavigate={onNavigate}
            className="inline-flex min-h-6 items-center gap-1 text-13 text-accent underline-offset-[.2em] hover:underline"
          >
            {me.name} vs {lane.name}
            <span aria-hidden="true">→</span>
          </AppLink>
        </div>
      )}
    </section>
  )
}
