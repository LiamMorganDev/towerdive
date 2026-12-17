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
  // Sized like the figure it stands in for (17px, ~3 digits), so nothing moves when it lands.
  if (loading) return <Skeleton className="inline-block h-[1em] w-[2.4em] align-middle text-17" />
  if (failed)
    return (
      <span className={cn(NUM, 'text-fg-faint')} title="Couldn't load your games">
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
        className="grid shrink-0 place-items-center rounded-sm border border-dashed border-fg-faint font-label text-fg-faint"
        style={{ width: size, height: size, fontSize: size / 2 }}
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
            ? 'bg-[color-mix(in_oklab,var(--color-win)_14%,var(--color-raised-2))] shadow-[inset_3px_0_0_color-mix(in_oklab,var(--color-win)_40%,transparent)]'
            : 'bg-[color-mix(in_oklab,var(--color-loss)_14%,var(--color-raised-2))] shadow-[inset_3px_0_0_color-mix(in_oklab,var(--color-loss)_40%,transparent)]',
        )}
      >
        <h2 className="label-caps text-13 text-fg">
          <span aria-hidden="true">{ally ? '◆ ' : '● '}</span>
          {ally ? 'Your team' : 'Enemy team'}
        </h2>
        {aside && <span className="ml-auto text-12 text-fg-faint">{aside}</span>}
      </div>
      <div>{children}</div>
    </section>
  )
}

/**
 * An enemy's role as dotted-underline text (decision 15): a native select dressed as text, so a click or the keyboard
 * opens the same role list. Pre-set to the guess; once you pick, "Reset to guess" hands it back to the guess.
 */
export function RoleSelect({
  name,
  role,
  guessed,
  onRole,
}: {
  name: string
  role: Role
  guessed: boolean
  onRole: (r: Role | null) => void
}) {
  return (
    <select
      aria-label={`${name}'s role${guessed ? ' (our guess)' : ''}`}
      value={role}
      onChange={(e) => onRole((e.target.value || null) as Role | null)}
      className="-mx-0.5 h-6 cursor-pointer appearance-none rounded-sm bg-transparent px-0.5 text-12 text-fg-sub underline decoration-dotted underline-offset-[3px] transition-colors duration-150 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent [&>option]:bg-raised [&>option]:text-fg"
    >
      {ROLES.map((r) => (
        <option key={r} value={r}>
          {roleLabel[r]}
        </option>
      ))}
      {!guessed && <option value="">Reset to guess</option>}
    </select>
  )
}

const pct = (v: number) => `${Math.round(v * 100)}%`

/** Five-step signal meter for one comp axis (0–1): your team in win blue, theirs in loss pink. */
function Meter({ v, tone }: { v: number; tone: 'ally' | 'enemy' }) {
  const on = Math.round(v * 5)
  return (
    <span aria-hidden="true" className="flex gap-[3px]">
      {[0, 1, 2, 3, 4].map((i) => (
        <i
          key={i}
          className={cn('h-[7px] w-2.5 rounded-[2px] bg-seam', i < on && (tone === 'ally' ? 'bg-win' : 'bg-loss'))}
        />
      ))}
    </span>
  )
}

/**
 * Team comp band (decision 11): AD · AP · Frontline · CC · Engage, a ◆ meter for you and a ● meter for them under
 * each (shape + colour, same tints as the team panels). No levels, no icons, never a win prediction.
 */
export function CompBand({ you, them }: { you: number[]; them: number[] | null }) {
  const label = [
    `Your team: ${COMP_AXES.map((a, i) => `${a} ${pct(you[i] ?? 0)}`).join(', ')}.`,
    them
      ? `Enemy: ${COMP_AXES.map((a, i) => `${a} ${pct(them[i] ?? 0)}`).join(', ')}.`
      : 'Enemy read starts at their first pick.',
  ].join(' ')
  return (
    <section
      aria-label={`Team comp. ${label}`}
      className="grid grid-cols-5 overflow-hidden rounded-fc bg-raised seam max-sm:grid-cols-3"
    >
      {COMP_AXES.map((a, i) => {
        const y = you[i] ?? 0
        const e = them ? (them[i] ?? 0) : null
        return (
          <div
            key={a}
            aria-hidden="true"
            className="grid content-start gap-1.5 px-3.5 py-2.5 sm:not-first:seam-l max-sm:not-nth-[3n+1]:seam-l max-sm:nth-[n+4]:seam-t"
          >
            <span className="label-caps text-12 text-fg-faint">{a}</span>
            <span className="flex items-center gap-1.5" title={`Your team ${pct(y)}`}>
              <span className="w-3 text-12 text-fg-faint">◆</span>
              <Meter v={y} tone="ally" />
            </span>
            <span className="flex items-center gap-1.5" title={e == null ? 'No enemy picks yet' : `Enemy ${pct(e)}`}>
              <span className="w-3 text-12 text-fg-faint">●</span>
              {e == null ? <span className="text-12 text-fg-faint">–</span> : <Meter v={e} tone="enemy" />}
            </span>
          </div>
        )
      })}
    </section>
  )
}
