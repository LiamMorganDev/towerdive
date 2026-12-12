import { type Account, FAVOURITES_CAP, type LinkedAccount } from '@towerdive/shared'
import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '../components/button.tsx'
import { Panel } from '../components/panel.tsx'
import { rankName } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'
import { favouriteKey, useAccount } from './account-context.tsx'
import { AccountAvatar, PlayerIcon, regionOf } from './avatar.tsx'
import { DeleteAccountDialog } from './delete-dialog.tsx'
import { PROVIDER_NAME } from './provider-marks.tsx'

const row = 'flex min-h-13 flex-wrap items-center gap-2.5 px-4 py-2.5 not-last:seam-b'
const meta = 'text-12 text-fg-faint'
const rankText = (r: Account['favourites'][number]['rank']) => (r ? rankName(r) : 'Unranked')

/** "seen today" / "seen 3d ago" / "seen 2 months ago". */
function seen(iso: string, now: number) {
  const d = Math.floor(Math.max(0, now - Date.parse(iso)) / 86_400_000)
  if (d < 1) return 'seen today'
  if (d < 45) return `seen ${d}d ago`
  const m = Math.round(d / 30)
  return `seen ${m} month${m === 1 ? '' : 's'} ago`
}

/** Client clock after mount (server renders "today"-free text the same: the effect only refines it). */
function useNow() {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => setNow(Date.now()), [])
  return now
}

function LeagueAccounts({ account }: { account: Account }) {
  const { setPrimary, unlink } = useAccount()
  const [busy, setBusy] = useState<string | null>(null)
  const now = useNow()
  const run = async (puuid: string, f: (p: string) => Promise<void>) => {
    setBusy(puuid)
    try {
      await f(puuid)
    } catch {
    } finally {
      setBusy(null)
    }
  }
  return (
    <div>
      {account.linked.length === 0 ? (
        <p className={cn(row, 'text-13 text-fg-sub')}>No League account linked yet.</p>
      ) : (
        <fieldset>
          <legend className="sr-only">Which League account is "me"</legend>
          {account.linked.map((l: LinkedAccount) => (
            <div key={l.puuid} className={row}>
              <label className="-m-3 grid size-11 shrink-0 cursor-pointer place-items-center has-disabled:cursor-default">
                <input
                  type="radio"
                  name="primary-link"
                  checked={l.primary}
                  disabled={busy !== null}
                  aria-label={`${l.riotId.gameName}#${l.riotId.tagLine} is me`}
                  onChange={() => !l.primary && run(l.puuid, setPrimary)}
                  className="peer sr-only"
                />
                <span
                  aria-hidden="true"
                  className={cn(
                    'size-[18px] rounded-full border-2 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent',
                    l.primary
                      ? 'border-accent bg-[radial-gradient(var(--color-accent)_40%,transparent_45%)]'
                      : 'border-seam-strong',
                  )}
                />
              </label>
              <PlayerIcon iconId={l.profileIconId} name={l.riotId.gameName} size={28} />
              <span className="min-w-[140px] flex-1">
                <span className="block truncate text-14">
                  {l.riotId.gameName}
                  <span className="text-fg-faint">#{l.riotId.tagLine}</span>
                </span>
                <span className={cn('block', meta)}>
                  {regionOf(l.platform)} · {rankText(l.rank)}
                  {now !== null && ` · ${seen(l.lastSeenAt, now)}`}
                </span>
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="max-md:h-11"
                disabled={busy !== null}
                aria-label={`Unlink ${l.riotId.gameName}#${l.riotId.tagLine}`}
                onClick={() => run(l.puuid, unlink)}
              >
                Unlink
              </Button>
            </div>
          ))}
        </fieldset>
      )}
      <p className={cn(row, meta, 'min-h-0')}>
        The selected account is "me". Accounts link when you sign in on the towerdive app with League open.
      </p>
    </div>
  )
}

const SHOWN = 4

function Favourites({ account }: { account: Account }) {
  const { removeFavourite } = useAccount()
  const [all, setAll] = useState(false)
  const favs = account.favourites
  if (favs.length === 0) return <p className={cn(row, 'text-13 text-fg-sub')}>Star a profile to pin it here.</p>
  return (
    <div>
      {(all ? favs : favs.slice(0, SHOWN)).map((f) => (
        <div key={favouriteKey(f)} className={row}>
          <PlayerIcon iconId={f.profileIconId} name={f.riotId.gameName} size={28} />
          <span className="min-w-[140px] flex-1">
            <span className="block truncate text-14">
              {f.riotId.gameName}
              <span className="text-fg-faint">#{f.riotId.tagLine}</span>
            </span>
            <span className={cn('block', meta)}>
              {regionOf(f.platform)} · {rankText(f.rank)}
            </span>
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="max-md:h-11"
            aria-label={`Remove ${f.riotId.gameName}#${f.riotId.tagLine}`}
            onClick={() => void removeFavourite({ platform: f.platform, riotId: f.riotId })}
          >
            <X aria-hidden="true" />
            Remove
          </Button>
        </div>
      ))}
      <p className={cn(row, meta, 'min-h-0')}>
        {favs.length} of {FAVOURITES_CAP} · newest first
        {favs.length > SHOWN && (
          <>
            {' · '}
            <button
              type="button"
              aria-expanded={all}
              onClick={() => setAll(!all)}
              className="cursor-pointer text-accent hover:underline"
            >
              {all ? 'Show fewer' : 'Show all'}
            </button>
          </>
        )}
      </p>
    </div>
  )
}

/**
 * Settings → Account (decision 12 C): Account panel, then League accounts | Favourites side by side from lg, then
 * the Danger zone. Only while signed in.
 */
export function AccountSection({ account }: { account: Account }) {
  const { signOut, deleteAccount } = useAccount()
  const [deleting, setDeleting] = useState(false)
  const providers = account.providers.map((p) => PROVIDER_NAME[p]).join(' and ')
  return (
    <div className="flex flex-col gap-4">
      <Panel title="Account">
        <div className={row}>
          <AccountAvatar account={account} size={36} />
          <span className="min-w-[140px] flex-1">
            <b className="block truncate font-semibold text-fg">{account.displayName}</b>
            <span className={cn('block', meta)}>
              Signed in with {providers}
              {account.providers.length > 1 && ' (same email)'}
            </span>
          </span>
          <Button variant="outline" size="sm" className="max-md:h-11" onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="League accounts" aside={`${account.linked.length} linked`}>
          <LeagueAccounts account={account} />
        </Panel>
        <Panel title="Favourites" aside={`${account.favourites.length}/${FAVOURITES_CAP}`}>
          <Favourites account={account} />
        </Panel>
      </div>
      <Panel title="Danger zone" className="border-[color-mix(in_oklab,var(--color-loss)_40%,var(--color-seam))]">
        <div className={row}>
          <span className="min-w-[140px] flex-1">
            <span className="block text-14 text-fg">Delete account</span>
            <span className={cn('block', meta)}>
              Removes sign-in, links, favourites and synced settings. Public profiles stay.
            </span>
          </span>
          <Button
            variant="outline"
            size="sm"
            className="border-[color-mix(in_oklab,var(--color-loss)_50%,var(--color-seam))] text-loss hover:border-loss hover:text-loss max-md:h-11"
            onClick={() => setDeleting(true)}
          >
            Delete account
          </Button>
        </div>
      </Panel>
      <DeleteAccountDialog account={account} open={deleting} onOpenChange={setDeleting} onDelete={deleteAccount} />
    </div>
  )
}
