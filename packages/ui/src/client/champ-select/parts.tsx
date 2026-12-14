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

const pt = (v: number, i: number, r = 80) => {
  const a = -Math.PI / 2 + (i * 2 * Math.PI) / COMP_AXES.length
  return `${(100 + Math.cos(a) * r * v).toFixed(1)},${(100 + Math.sin(a) * r * v).toFixed(1)}`
}
const pct = (v: number) => `${Math.round(v * 100)}`

/** Decision 11: one pentagon, your team solid accent fill, the enemy a dashed outline. No win prediction. */
export function CompRadar({ you, enemy }: { you: number[]; enemy: number[] | null }) {
  const label = [
    `Your team: ${COMP_AXES.map((a, i) => `${a} ${pct(you[i] ?? 0)}`).join(', ')}.`,
    enemy ? `Enemy: ${COMP_AXES.map((a, i) => `${a} ${pct(enemy[i] ?? 0)}`).join(', ')}.` : '',
  ].join(' ')
  return (
    <figure className="m-0">
      <svg
        viewBox="0 0 200 200"
        role="img"
        aria-label={label}
        className="mx-auto block w-full max-w-[220px] overflow-visible"
      >
        {[1, 0.5].map((s) => (
          <polygon
            key={s}
            points={COMP_AXES.map((_, i) => pt(s, i)).join(' ')}
            fill="none"
            stroke="var(--color-seam-strong)"
            strokeOpacity={s === 1 ? 1 : 0.5}
          />
        ))}
        {COMP_AXES.map((a, i) => {
          const [x, y] = pt(1.2, i).split(',')
          return (
            <text
              key={a}
              x={x}
              y={y}
              fill="var(--color-fg-faint)"
              fontSize="10"
              textAnchor="middle"
              dominantBaseline="middle"
            >
              {a}
            </text>
          )
        })}
        <polygon
          points={you.map((v, i) => pt(v, i)).join(' ')}
          fill="color-mix(in oklab, var(--color-accent) 20%, transparent)"
          stroke="var(--color-accent)"
          strokeWidth="1.5"
        />
        {enemy && (
          <polygon
            points={enemy.map((v, i) => pt(v, i)).join(' ')}
            fill="none"
            stroke="var(--color-fg-sub)"
            strokeWidth="1.5"
            strokeDasharray="4 3"
          />
        )}
      </svg>
      <figcaption className="mt-1 flex flex-wrap justify-center gap-x-3 text-12 text-fg-sub">
        <span>— You (solid)</span>
        {enemy && <span>- - Enemy (dashed)</span>}
      </figcaption>
    </figure>
  )
}
