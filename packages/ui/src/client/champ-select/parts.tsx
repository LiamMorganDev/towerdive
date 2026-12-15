import type { Role } from '@towerdive/shared'
import { Check } from 'lucide-react'
import type { ReactNode } from 'react'
import { ChampionIcon } from '../../components/riot-art.tsx'
import { Skeleton } from '../../components/skeleton.tsx'
import { roleLabel } from '../../lib/format.ts'
import { cn } from '../../lib/utils.ts'
import { COMP_AXES, type CsStage, stepOf } from './model.ts'
import { ROLES } from './roles.ts'

/** Every stat on the page: condensed bold, tabular (decision 13; 18px → the nearest token, 17). */
export const NUM = 'font-label text-17 leading-none font-bold tabular-nums'

/** A record "3–5", a skeleton while your games load, "No games yet" when none are stored. */
export function Rec({
  r,
  loading,
  failed,
}: {
  r: { games: number; wins: number } | null | undefined
  loading: boolean
  failed?: boolean
}) {
  if (loading) return <Skeleton className="inline-block h-2.5 w-12 align-middle" />
  if (failed)
    return (
      <span className="text-12 text-fg-faint" title="Couldn't load your games">
        –
      </span>
    )
  if (!r?.games) return <span className="text-12 text-fg-faint">No games yet</span>
  return (
    <span className={NUM}>
      {r.wins}–{r.games - r.wins}
    </span>
  )
}

/** Phase stepper (decision 12): Bans → Picks → Finalize, current filled accent, done ones ✓. No seconds. */
export function PhaseStepper({ stage }: { stage: CsStage }) {
  const at = stepOf(stage)
  return (
    <ol aria-label="Champ select phase" className="m-0 flex list-none gap-1 p-0">
      {['Bans', 'Picks', 'Finalize'].map((s, i) => (
        <li
          key={s}
          aria-current={i === at ? 'step' : undefined}
          className={cn(
            'flex flex-1 items-center justify-center gap-1 rounded-[3px] px-1.5 py-1.5 label-caps text-12',
            i === at ? 'bg-accent text-accent-ink' : i < at ? 'bg-raised text-fg-sub' : 'bg-raised text-fg-faint',
          )}
        >
          {i < at && <Check aria-hidden="true" className="size-3.5" />}
          {s}
          {i < at && <span className="sr-only"> (done)</span>}
        </li>
      ))}
    </ol>
  )
}

/** A champion icon, or the dashed "?" slot. `dim` = not locked yet (hover / intent). */
export function Slot({
  champ,
  size,
  dim,
  link,
}: {
  champ: { id: string; name: string } | undefined
  size: number
  dim?: boolean | undefined
  link?: { href: string; onNavigate?: ((href: string) => void) | undefined } | undefined
}) {
  if (!champ)
    return (
      <span
        aria-hidden="true"
        className="grid shrink-0 place-items-center rounded-[4px] border border-dashed border-seam-strong font-label text-fg-faint"
        style={{ width: size, height: size }}
      >
        ?
      </span>
    )
  return (
    <ChampionIcon
      championId={champ.id}
      name={champ.name}
      size={size}
      className={cn(dim && 'border-dashed opacity-60')}
      link={link}
    />
  )
}

/**
 * Team panel with the side tint (decision 4, approved DESIGN.md exception): your team blue-tinted, the enemy pink, each
 * header keeping its ◆ / ● label so side never rests on colour alone.
 */
export function TeamPanel({
  side,
  aside,
  children,
}: {
  side: 'ally' | 'enemy'
  aside?: ReactNode
  children: ReactNode
}) {
  const ally = side === 'ally'
  return (
    <section
      aria-label={ally ? 'Your team' : 'Enemy team'}
      className="overflow-hidden rounded-fc bg-raised seam"
      data-side={side}
    >
      <div
        className={cn(
          'flex min-h-10 items-center gap-2 px-3.5 seam-b',
          ally
            ? 'bg-[color-mix(in_oklab,var(--color-win)_14%,var(--color-raised-2))]'
            : 'bg-[color-mix(in_oklab,var(--color-loss)_14%,var(--color-raised-2))]',
        )}
      >
        <h2 className="label-caps text-13 text-fg">
          <span aria-hidden="true">{ally ? '◆ ' : '● '}</span>
          {ally ? 'Your team' : 'Enemy team'}
        </h2>
        {aside && <span className="ml-auto text-12 text-fg-faint">{aside}</span>}
      </div>
      <div
        className={cn(
          'px-3.5 py-1.5',
          ally
            ? 'shadow-[inset_3px_0_0_color-mix(in_oklab,var(--color-win)_40%,transparent)]'
            : 'shadow-[inset_3px_0_0_color-mix(in_oklab,var(--color-loss)_40%,transparent)]',
        )}
      >
        {children}
      </div>
    </section>
  )
}

/** Decision 10: a role select per enemy, pre-set to the guess; your role makes it "Your lane". */
export function RoleSelect({ name, role, onRole }: { name: string; role: Role; onRole: (r: Role) => void }) {
  return (
    <select
      aria-label={`${name}'s role`}
      value={role}
      onChange={(e) => onRole(e.target.value as Role)}
      className="h-6 cursor-pointer rounded-[4px] bg-ground px-1 text-12 text-fg seam hover:border-seam-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      {ROLES.map((r) => (
        <option key={r} value={r}>
          {roleLabel[r]}
        </option>
      ))}
    </select>
  )
}

const pct = (v: number) => `${Math.round(v * 100)}%`
const level = (v: number) => (v >= 0.6 ? 'High' : v >= 0.35 ? 'Mid' : 'Low')

/** Five-step signal meter for one comp axis (0–1). */
function Meter({ v, tone }: { v: number | null; tone: 'ally' | 'enemy' }) {
  const on = v == null ? 0 : Math.round(v * 5)
  return (
    <span aria-hidden="true" className="flex gap-0.5">
      {[0, 1, 2, 3, 4].map((i) => (
        <i
          key={i}
          className={cn('size-2.5 rounded-[2px] bg-raised', i < on && (tone === 'ally' ? 'bg-accent' : 'bg-loss'))}
        />
      ))}
    </span>
  )
}

type CompTeam = { id: string; name: string }[]

/** Team comp scoreboard (approved mock J): each team's icons, then AD · AP · Frontline · CC · Engage meters. No win prediction. */
export function CompBand({
  ally,
  enemy,
  you,
  them,
}: {
  ally: CompTeam
  enemy: CompTeam
  you: number[]
  them: number[] | null
}) {
  const team = (cs: CompTeam) => (
    <span className="flex gap-0.5">
      {[0, 1, 2, 3, 4].map((i) => (
        <Slot key={cs[i]?.id ?? `empty-${i}`} champ={cs[i]} size={24} />
      ))}
    </span>
  )
  const label = [
    `Your team: ${COMP_AXES.map((a, i) => `${a} ${pct(you[i] ?? 0)}`).join(', ')}.`,
    them
      ? `Enemy: ${COMP_AXES.map((a, i) => `${a} ${pct(them[i] ?? 0)}`).join(', ')}.`
      : 'Enemy read starts at their first pick.',
  ].join(' ')
  return (
    <section
      aria-label={`Team comp. ${label}`}
      className="grid grid-cols-[170px_repeat(5,minmax(0,1fr))] overflow-hidden rounded-fc bg-raised-2 seam max-[999px]:grid-cols-3"
    >
      <div className="grid content-center gap-1.5 px-3.5 py-2.5 max-[999px]:col-span-3 max-[999px]:seam-b">
        <span className="label-caps text-11 text-fg-faint">Team comp</span>
        {team(ally)}
        {team(enemy)}
      </div>
      {COMP_AXES.map((a, i) => {
        const y = you[i] ?? 0
        const e = them ? (them[i] ?? 0) : null
        return (
          <div key={a} aria-hidden="true" className="grid content-center gap-1.5 px-3.5 py-2.5 min-[1000px]:seam-l">
            <span className="label-caps text-11 text-fg-faint">{a}</span>
            <span className="flex h-6 items-center gap-1.5 text-12" title={`Your team ${pct(y)}`}>
              <Meter v={y} tone="ally" />
              {level(y)}
            </span>
            <span
              className="flex h-6 items-center gap-1.5 text-12 text-fg-faint"
              title={e == null ? 'No enemy picks yet' : `Enemy ${pct(e)}`}
            >
              <Meter v={e} tone="enemy" />
              {e == null ? '–' : level(e)}
            </span>
          </div>
        )
      })}
    </section>
  )
}
