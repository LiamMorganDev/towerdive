import {
  type Account,
  type AuthProvider,
  authProviderSchema,
  FAVOURITES_CAP,
  type LinkedAccount,
  type MergePreview,
} from '@towerdive/shared'
import { Plus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '../components/button.tsx'
import { Panel } from '../components/panel.tsx'
import { showToast } from '../components/toast.tsx'
import { rankName } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'
import { LinkSwitches } from '../profile/customise-form.tsx'
import { favouriteKey, useAccount } from './account-context.tsx'
import { AccountAvatar, PlayerIcon, regionOf } from './avatar.tsx'
import { DeleteAccountDialog } from './delete-dialog.tsx'
import { GripIcon } from './favourites-list.tsx'
import { ROW_KEY, useFavouriteReorder, useRowGlide } from './favourites-reorder.ts'
import { MergeDialog } from './merge-dialog.tsx'
import { PROVIDER_NAME, ProviderMark } from './provider-marks.tsx'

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
      showToast({ id: 'links', tone: 'error', title: "Couldn't change that account", meta: 'Try again in a moment' })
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
              {/* Switches + Unlink wrap as one group, right-aligned, when the row is narrow. */}
              <span className="ml-auto flex items-center gap-2.5">
                <LinkSwitches link={l} />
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
              </span>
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

/** Decision 14 B: one row per provider: connected handle + Disconnect (never the last), or Connect. */
function SignInMethods({ account }: { account: Account }) {
  const { connect, disconnect } = useAccount()
  const [busy, setBusy] = useState(false)
  const only = account.providers.length <= 1
  const off = async (p: AuthProvider) => {
    setBusy(true)
    try {
      const r = await disconnect(p)
      showToast(
        r === 'last'
          ? { id: 'connect', tone: 'error', title: "You can't disconnect your only sign-in" }
          : { id: 'connect', title: `${PROVIDER_NAME[p]} disconnected` },
      )
    } catch {
      showToast({ id: 'connect', tone: 'error', title: `Couldn't disconnect ${PROVIDER_NAME[p]}`, meta: 'Try again' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <div>
      {authProviderSchema.options.map((p) => {
        const on = account.signIns.filter((s) => s.provider === p)
        const handle = on.find((s) => s.handle)?.handle
        return (
          <div key={p} className={row}>
            <span className="grid size-7 shrink-0 place-items-center">
              <ProviderMark provider={p} size={22} />
            </span>
            <span className="min-w-[120px] flex-1">
              <span className="block text-14 text-fg">{PROVIDER_NAME[p]}</span>
              <span className={cn('block truncate', meta)}>
                {on.length ? (handle ?? 'Connected') : 'Not connected'}
              </span>
            </span>
            {on.length ? (
              <Button
                variant="ghost"
                size="sm"
                className="max-md:h-11"
                disabled={only || busy}
                aria-describedby={only ? 'only-sign-in' : undefined}
                onClick={() => void off(p)}
              >
                Disconnect
              </Button>
            ) : (
              <Button variant="outline" size="sm" className="max-md:h-11" disabled={busy} onClick={() => connect(p)}>
                <Plus aria-hidden="true" />
                Connect
              </Button>
            )}
          </div>
        )
      })}
      {only && (
        <p id="only-sign-in" className={cn(row, meta, 'min-h-0')}>
          You can't disconnect your only sign-in. Connect another first.
        </p>
      )}
    </div>
  )
}

/**
 * The Connect round trip comes back to /settings?section=account with `connected=<provider|already>`,
 * `connectError=1` or `merge=<token>` (the merge dialog). Toasts, opens the dialog, then drops the flags.
 */
function useConnectReturn() {
  const { mergePreview, merge } = useAccount()
  const [offer, setOffer] = useState<{ token: string; preview: MergePreview } | null>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per page load
  useEffect(() => {
    const u = new URL(window.location.href)
    const connected = u.searchParams.get('connected')
    const token = u.searchParams.get('merge')
    if (connected === 'already') showToast({ id: 'connect', title: 'Already connected' })
    else if (connected) {
      const p = authProviderSchema.safeParse(connected)
      if (p.success) showToast({ id: 'connect', title: `${PROVIDER_NAME[p.data]} connected` })
    } else if (u.searchParams.has('connectError'))
      showToast({ id: 'connect', tone: 'error', title: "Couldn't connect that login", meta: 'Nothing was changed' })
    if (token)
      mergePreview(token).then(
        (preview) => setOffer({ token, preview }),
        (e) =>
          showToast({
            id: 'connect',
            tone: 'error',
            title:
              e instanceof Error && e.message === 'protected' ? "That account can't be merged" : 'That merge expired',
            meta: e instanceof Error && e.message === 'protected' ? undefined : 'Connect the login again to retry',
          }),
      )
    for (const k of ['connected', 'connectError', 'merge']) u.searchParams.delete(k)
    window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash)
  }, [])
  return {
    preview: offer?.preview ?? null,
    cancel: () => setOffer(null),
    merge: async () => {
      if (!offer) return
      try {
        await merge(offer.token)
        setOffer(null)
        showToast({
          id: 'connect',
          title: 'Accounts merged',
          meta: `${offer.preview.other.displayName} is now part of this account`,
        })
      } catch (e) {
        setOffer(null)
        showToast({
          id: 'connect',
          tone: 'error',
          title: e instanceof Error && e.message === 'protected' ? "That account can't be merged" : "Couldn't merge",
          meta: 'Nothing was changed',
        })
      }
    },
  }
}

/** Settings → Favourites: the manual order (no presence sort); ⋮⋮ grip at the row end drags, Alt+↑/↓ on it moves. */
function Favourites({ account }: { account: Account }) {
  const { removeFavourite, reorderFavourites } = useAccount()
  const [all, setAll] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const keys = account.favourites.map(favouriteKey)
  const byKey = new Map(account.favourites.map((f) => [favouriteKey(f), f]))
  const reorder = useFavouriteReorder({
    keys,
    list,
    save: (k) => void reorderFavourites(k),
    nameOf: (k) => byKey.get(k)?.riotId.gameName ?? '',
  })
  useRowGlide(list)
  const favs = reorder.order.flatMap((k) => byKey.get(k) ?? [])
  if (favs.length === 0) return <p className={cn(row, 'text-13 text-fg-sub')}>Star a profile to pin it here.</p>
  return (
    <div ref={list}>
      {(all ? favs : favs.slice(0, SHOWN)).map((f, i) => (
        <div
          key={favouriteKey(f)}
          {...{ [ROW_KEY]: favouriteKey(f) }}
          className={cn(row, 'relative bg-raised', reorder.draggingKey === favouriteKey(f) && 'z-10 bg-seam')}
        >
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
          <button
            type="button"
            aria-label={`Reorder ${f.riotId.gameName}#${f.riotId.tagLine}, ${i + 1} of ${favs.length}. Alt+Up or Alt+Down to move`}
            title="Drag, or Alt+↑/↓"
            className="-ml-1 grid h-8 w-6 shrink-0 cursor-grab max-md:h-11 place-items-center rounded-[3px] text-fg-faint outline-none hover:text-fg-sub focus-visible:outline-2 focus-visible:outline-accent active:cursor-grabbing"
            {...reorder.gripProps(favouriteKey(f))}
          >
            <GripIcon />
          </button>
        </div>
      ))}
      <span className="sr-only" aria-live="polite">
        {reorder.said}
      </span>
      <p className={cn(row, meta, 'min-h-0')}>
        {favs.length} of {FAVOURITES_CAP}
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
 * Settings → Account (decision 12 C): Account panel, then Sign-in methods | League accounts side by side from lg,
 * then Favourites. Only while signed in.
 */
export function AccountSection({ account }: { account: Account }) {
  const { signOut } = useAccount()
  const merging = useConnectReturn()
  const providers = account.providers.map((p) => PROVIDER_NAME[p]).join(' and ')
  return (
    <div className="flex flex-col gap-4">
      <Panel title="Account">
        <div className={row}>
          <AccountAvatar account={account} size={36} />
          <span className="min-w-[140px] flex-1">
            <b className="block truncate font-semibold text-fg">{account.displayName}</b>
            <span className={cn('block', meta)}>Signed in with {providers}</span>
          </span>
          <Button variant="outline" size="sm" className="max-md:h-11" onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Sign-in methods">
          <SignInMethods account={account} />
        </Panel>
        <Panel title="League accounts" aside={`${account.linked.length} linked`}>
          <LeagueAccounts account={account} />
        </Panel>
      </div>
      <Panel title="Favourites" aside={`${account.favourites.length}/${FAVOURITES_CAP}`}>
        <Favourites account={account} />
      </Panel>
      <MergeDialog preview={merging.preview} onCancel={merging.cancel} onMerge={merging.merge} />
    </div>
  )
}

/** Settings → Danger zone (last section while signed in). */
export function DangerZone({ account }: { account: Account }) {
  const { deleteAccount } = useAccount()
  const [deleting, setDeleting] = useState(false)
  return (
    <>
      <Panel title="Danger zone" className="border-[color-mix(in_oklab,var(--color-loss)_40%,var(--color-seam))]">
        <div className={row}>
          <span className="min-w-[140px] flex-1">
            <span className="block text-14 text-fg">Delete account</span>
            <span className={cn('block', meta)}>
              Removes sign-in, links, favourites and synced settings. Public profiles stay.
            </span>
          </span>
          <Button variant="danger" size="sm" className="max-md:h-11" onClick={() => setDeleting(true)}>
            Delete account
          </Button>
        </div>
      </Panel>
      <DeleteAccountDialog account={account} open={deleting} onOpenChange={setDeleting} onDelete={deleteAccount} />
    </>
  )
}
