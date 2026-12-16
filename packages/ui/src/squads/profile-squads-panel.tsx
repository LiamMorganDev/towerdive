import type { ProfileSquad } from '@towerdive/shared'
import type { ComponentProps } from 'react'
import { Panel } from '../components/panel.tsx'
import { pct, record } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'
import { AppLink, type Navigate } from '../tiers/parts.tsx'
import { SquadIcon, SquadSplash, SquadTag } from './squad-icon.tsx'

type SquadCardData = Pick<
  ProfileSquad,
  | 'slug'
  | 'name'
  | 'tag'
  | 'theme'
  | 'effectiveIcon'
  | 'splashChampion'
  | 'splashSkin'
  | 'memberCount'
  | 'games'
  | 'wins'
  | 'losses'
>

/**
 * One stylised squad row: the squad's theme, [TAG] and a faint right-side splash fade (D7 B). Shared by the profile
 * Squads panel and the navbar Squads dropdown; extra props (Radix `asChild` handlers, className) land on the link.
 */
export function SquadCardRow({
  squad: s,
  onNavigate,
  className,
  ...rest
}: Omit<ComponentProps<'a'>, 'href'> & { squad: SquadCardData; onNavigate?: Navigate | undefined }) {
  const dim = s.games < 10
  return (
    <AppLink
      {...rest}
      href={`/squad/${encodeURIComponent(s.slug)}`}
      onNavigate={onNavigate}
      data-theme={s.theme ?? undefined}
      className={cn(
        'relative isolate flex items-center gap-2.5 overflow-hidden bg-raised px-4 py-2.5 text-fg transition-colors duration-150 hover:bg-raised-2',
        className,
      )}
    >
      {s.splashChampion != null && s.splashSkin != null && (
        <SquadSplash
          championId={s.splashChampion}
          skinNum={s.splashSkin}
          className="inset-y-0 right-0 h-full w-[56%] opacity-28 [mask-image:linear-gradient(90deg,transparent,black_75%)]"
        />
      )}
      <SquadIcon icon={s.effectiveIcon} name={s.name} size={28} />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <SquadTag tag={s.tag} className="h-[17px] px-1 text-10" />
          <span className="truncate text-13 font-semibold text-fg">{s.name}</span>
        </span>
        <span className="block text-12 text-fg-faint">
          {s.memberCount} {s.memberCount === 1 ? 'member' : 'members'}
        </span>
      </span>
      <span className={cn('inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap', dim && 'text-fg-faint')}>
        <span className="text-13 font-semibold">{s.games > 0 ? pct(s.wins, s.games) : '–'}</span>
        <span className="text-12 text-fg-faint">{record(s.wins, s.losses)}</span>
      </span>
    </AppLink>
  )
}

/** Sidebar/mobile "Squads" panel on a player's profile (Decision 23). Hidden when the player is in no squads. */
export function ProfileSquadsPanel({
  squads,
  onNavigate,
}: {
  squads: readonly ProfileSquad[]
  onNavigate?: Navigate | undefined
}) {
  if (squads.length === 0) return null
  return (
    <Panel title="Squads" aside={String(squads.length)}>
      <ul>
        {squads.map((s, i) => (
          <li key={s.id} className={cn(i > 0 && 'seam-t')}>
            <SquadCardRow squad={s} onNavigate={onNavigate} />
          </li>
        ))}
      </ul>
    </Panel>
  )
}
