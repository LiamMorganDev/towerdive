import { ProfileIcon } from '../components/riot-art.tsx'
import { cn } from '../lib/utils.ts'

/**
 * Squad emblem: square with the theme corner (`rounded-fc`), showing the resolved Riot profile icon
 * (explicit choice, else owner's primary icon, else first member's icon) or an initial fallback.
 */
export function SquadIcon({
  iconId,
  name,
  size = 40,
  className,
}: {
  iconId: number | null
  name: string
  size?: number | undefined
  className?: string | undefined
}) {
  if (iconId != null) {
    return <ProfileIcon iconId={iconId} size={size} className={cn('rounded-fc', className)} />
  }
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.42)) }}
      className={cn(
        'inline-grid shrink-0 place-items-center rounded-fc bg-seam font-label font-bold text-fg',
        className,
      )}
    >
      {name.trim().charAt(0).toUpperCase() || 'S'}
    </span>
  )
}
