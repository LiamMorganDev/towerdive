import type { AuthProvider, FavouriteInput } from '@towerdive/shared'
import { AppDialog } from '../components/dialog.tsx'
import { PROVIDER_NAME, ProviderMark } from './provider-marks.tsx'

const PROVIDERS: AuthProvider[] = ['discord', 'google']

/** Two big provider tiles side by side (decision 2 D): the real mark above the name. */
export function ProviderTiles({
  onPick,
  providers = PROVIDERS,
}: {
  onPick: (p: AuthProvider) => void
  /** Only the ones the server has keys for; one left fills the row. */
  providers?: AuthProvider[] | undefined
}) {
  const shown = PROVIDERS.filter((p) => providers.includes(p))
  return (
    <div className={shown.length > 1 ? 'grid grid-cols-2 gap-2' : 'grid gap-2'}>
      {shown.map((p) => (
        <button
          key={p}
          type="button"
          onClick={() => onPick(p)}
          className="grid h-[110px] cursor-pointer place-content-center justify-items-center gap-2 rounded-fc bg-ground text-14 font-semibold text-fg seam transition-colors duration-150 hover:border-accent focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <ProviderMark provider={p} size={28} />
          <span>{PROVIDER_NAME[p]}</span>
        </button>
      ))}
    </div>
  )
}

const FINE = 'We never ask for your Riot password. Link your League account later through the towerdive app.'

/**
 * Sign in (decision 1 A: centred dialog, stays on the page). With `target` it's the signed-out star (decision 8):
 * named after the profile, and the favourite is applied once signed in.
 */
export function SignInDialog({
  open,
  onOpenChange,
  target,
  onPick,
  providers,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  target?: FavouriteInput | undefined
  onPick: (p: AuthProvider) => void
  providers?: AuthProvider[] | undefined
}) {
  return (
    <AppDialog
      open={open}
      onOpenChange={onOpenChange}
      title={
        target ? (
          <>
            Sign in to save <span className="break-all">{`${target.riotId.gameName}#${target.riotId.tagLine}`}</span>
          </>
        ) : (
          'Sign in'
        )
      }
      description={
        target
          ? "Your favourites follow you to every device. We'll star them as soon as you're in."
          : 'Favourites and settings on every device.'
      }
    >
      <ProviderTiles onPick={onPick} providers={providers} />
      <p className="mt-2 text-12 text-fg-faint">{FINE}</p>
    </AppDialog>
  )
}
