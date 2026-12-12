import { FAVOURITES_CAP, type Favourite, type FavouriteInput } from '@towerdive/shared'
import { Button } from '../components/button.tsx'
import { AppDialog } from '../components/dialog.tsx'
import { PlayerIcon } from './avatar.tsx'

/** "added 3w ago": coarse, like the mock. */
export function addedAgo(iso: string, now = Date.now()) {
  const d = Math.max(0, now - Date.parse(iso)) / 86_400_000
  if (d < 1) return 'added today'
  if (d < 7) return `added ${Math.floor(d)}d ago`
  if (d < 60) return `added ${Math.floor(d / 7)}w ago`
  return `added ${Math.floor(d / 30)}mo ago`
}

/** Decision 9 A: at the cap, pick one favourite to swap for the new one. */
export function FavouritesFullDialog({
  favourites,
  target,
  onClose,
  onSwap,
}: {
  favourites: Favourite[]
  target: FavouriteInput
  onClose: () => void
  onSwap: (out: FavouriteInput) => void
}) {
  const name = `${target.riotId.gameName}#${target.riotId.tagLine}`
  return (
    <AppDialog
      open
      wide
      onOpenChange={(o) => !o && onClose()}
      title="Favourites are full"
      description={
        <>
          {FAVOURITES_CAP} is the cap. Pick one to swap for <span className="break-all text-fg">{name}</span>.
        </>
      }
    >
      <ul className="max-h-[260px] overflow-y-auto rounded-fc seam">
        {favourites.map((f) => (
          <li
            key={`${f.platform}:${f.riotId.gameName}#${f.riotId.tagLine}`}
            className="flex min-h-11 items-center gap-2.5 px-3 py-1.5 seam-b last:border-b-0"
          >
            <PlayerIcon iconId={f.profileIconId} name={f.riotId.gameName} size={24} />
            <span className="min-w-0 flex-1 truncate text-13">
              {f.riotId.gameName}
              <span className="text-fg-faint">#{f.riotId.tagLine}</span>
            </span>
            <span className="shrink-0 text-12 text-fg-faint">{addedAgo(f.addedAt)}</span>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 shrink-0 max-md:h-11"
              aria-label={`Swap ${f.riotId.gameName}#${f.riotId.tagLine} for ${name}`}
              onClick={() => onSwap({ platform: f.platform, riotId: f.riotId })}
            >
              Swap
            </Button>
          </li>
        ))}
      </ul>
    </AppDialog>
  )
}
