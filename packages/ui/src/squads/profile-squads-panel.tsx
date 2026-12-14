import type { ProfileSquad } from '@towerdive/shared'
import { Panel } from '../components/panel.tsx'
import { pct, record } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'
import { AppLink, type Navigate } from '../tiers/parts.tsx'
import { SquadIcon } from './squad-icon.tsx'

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
        {squads.map((s, i) => {
          const dim = s.games < 10
          return (
            <li key={s.id} className={cn(i > 0 && 'seam-t')}>
              <AppLink
                href={`/squad/${encodeURIComponent(s.slug)}`}
                onNavigate={onNavigate}
                className="flex items-center gap-2.5 px-4 py-2.5 transition-colors duration-150 hover:bg-raised-2"
              >
                <SquadIcon iconId={s.effectiveIconId} name={s.name} size={28} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-13 font-semibold text-fg">{s.name}</span>
                  <span className="block text-12 text-fg-faint">
                    {s.memberCount} {s.memberCount === 1 ? 'member' : 'members'}
                  </span>
                </span>
                <span
                  className={cn('inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap', dim && 'text-fg-faint')}
                >
                  <span className="text-13 font-semibold">{s.games > 0 ? pct(s.wins, s.games) : '–'}</span>
                  <span className="text-12 text-fg-faint">{record(s.wins, s.losses)}</span>
                </span>
              </AppLink>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}
