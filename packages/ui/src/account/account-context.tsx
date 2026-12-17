import type {
  Account,
  AuthProvider,
  Favourite,
  FavouriteInput,
  FavouritePresence,
  LinkVisibility,
  MergePreview,
  MyChampSelect,
  Platform,
  ProfileCustomisationPatch,
  RiotId,
  UserSettings,
} from '@towerdive/shared'
import { FAVOURITES_CAP, favouriteKey } from '@towerdive/shared'
import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CsChampion } from '../client/champ-select/champ-select-page.tsx'
import { showToast } from '../components/toast.tsx'
import type { LoadLiveStatus } from '../live/in-game-button.tsx'
import {
  DEFAULTS_VERSION,
  mergeSettings,
  readLocalSettings,
  resetAccountDefaults,
  resetToDefaultsOnce,
  setSettingsSink,
  writeLocalSettings,
} from '../settings/sync.ts'
import { isThemeId } from '../themes/registry.ts'
import { useTheme } from '../themes/theme.tsx'
import { AccountAvatar } from './avatar.tsx'
import { FavouritesFullDialog } from './favourites-full-dialog.tsx'
import { markHomeSignIn } from './home-sign-in.ts'
import { PROVIDER_NAME } from './provider-marks.tsx'
import { SignInDialog } from './sign-in-dialog.tsx'

/** Where the account is, as the navbar and every account surface show it. */
export type AccountState =
  | { status: 'loading' }
  /**
   * `down` = the api can't be reached (Sign in disabled). `providers` = sign-in options the server has keys for
   * (undefined = unknown, show all; empty = Sign in disabled).
   */
  | { status: 'out'; down?: boolean | undefined; providers?: AuthProvider[] | undefined }
  | { status: 'in'; account: Account }

/**
 * What the app shell (web root, desktop App) gives the account UI. Every call talks to the api with the session the
 * shell holds (web: httpOnly cookie via server fns; desktop: Credential Manager). A rejected session throws
 * `signedOut` errors the shell turns into the signed-out state.
 */
export type AccountBackend = {
  surface: 'web' | 'desktop'
  initial: AccountState
  signIn: (provider: AuthProvider) => void
  signOut: () => Promise<void>
  addFavourite: (input: FavouriteInput) => Promise<Favourite[] | 'full'>
  removeFavourite: (input: FavouriteInput) => Promise<Favourite[]>
  /** Every favourite in the new order; returns the saved list. */
  setFavouriteOrder: (order: FavouriteInput[]) => Promise<Favourite[]>
  /** Favourite key → desktop presence (null = offline). */
  favouritePresence: () => Promise<FavouritePresence>
  setPrimary: (puuid: string) => Promise<Account>
  unlink: (puuid: string) => Promise<Account>
  deleteAccount: () => Promise<void>
  getSettings: () => Promise<UserSettings>
  patchSettings: (patch: UserSettings) => Promise<unknown>
  /** Desktop: bring the League client up (the not-linked card's "Open League"). */
  openLeague?: (() => void) | undefined
  /** Settings → Connect: OAuth in link mode (web: this tab; desktop: the system browser with a one-time link code). */
  connect: (provider: AuthProvider) => void | Promise<void>
  /** "last" = refused, it's the only sign-in. */
  disconnect: (provider: AuthProvider) => Promise<Account | 'last'>
  setLinkVisibility: (puuid: string, v: LinkVisibility) => Promise<Account>
  /** One linked account's look. Rejects with the api's error code as the message ("bio_link", "bio_blocked") when the bio is refused. */
  saveCustomisation: (puuid: string, patch: ProfileCustomisationPatch) => Promise<Account>
  /** Rejects with "protected" (admin into non-admin) or "merge expired". */
  mergePreview: (token: string) => Promise<MergePreview>
  merge: (token: string) => Promise<Account>
  /** A champion's skins with their own splash, default first (the Background picker). */
  championSkins: (championId: string) => Promise<{ num: number; name: string }[]>
  /** Web: cached spectator-v5 status check for the navbar's Live game dot (desktop uses LCU). */
  liveStatus?: LoadLiveStatus | undefined
  /** Web: your champ select as your desktop app syncs it (owner-only); null = not in champ select. Desktop reads the LCU. */
  myChampSelect?: (() => Promise<MyChampSelect | null>) | undefined
  /** Web: every champion (Data Dragon) for the champ select banner and read-only page. */
  csChampions?: (() => Promise<CsChampion[]>) | undefined
}

/** The desktop app's GitHub releases (the not-linked card and the You column prompt on the web). */
export const APP_URL = 'https://github.com/LiamMorganDev/towerdive/releases/latest'
const PENDING_KEY = 'towerdive:pendingFavourite'

type Ctx = {
  state: AccountState
  surface: 'web' | 'desktop'
  account: Account | null
  /** Opens the sign-in dialog; `target` names the profile to favourite once signed in (decision 8). */
  openSignIn: (target?: FavouriteInput) => void
  signIn: (provider: AuthProvider) => void
  signOut: () => Promise<void>
  isFavourite: (platform: Platform, id: RiotId) => boolean
  /** Star/unstar; signed out opens the named sign-in dialog, at the cap the pick-one-to-swap dialog. */
  toggleFavourite: (input: FavouriteInput) => Promise<void>
  removeFavourite: (input: FavouriteInput) => Promise<void>
  /** Saves a new manual order (`favouriteKey`s, exactly the current set): optimistic, reverted with a toast on failure. */
  reorderFavourites: (keys: string[]) => Promise<void>
  favouritePresence: () => Promise<FavouritePresence>
  setPrimary: (puuid: string) => Promise<void>
  unlink: (puuid: string) => Promise<void>
  deleteAccount: () => Promise<void>
  openLeague?: (() => void) | undefined
  /** The shell's state changed (sign-in finished, session expired). */
  setState: (s: AccountState) => void
  connect: (provider: AuthProvider) => void
  disconnect: (provider: AuthProvider) => Promise<'done' | 'last'>
  setLinkVisibility: (puuid: string, v: LinkVisibility) => Promise<void>
  saveCustomisation: (puuid: string, patch: ProfileCustomisationPatch) => Promise<void>
  mergePreview: (token: string) => Promise<MergePreview>
  merge: (token: string) => Promise<void>
  championSkins: (championId: string) => Promise<{ num: number; name: string }[]>
  liveStatus?: LoadLiveStatus | undefined
  myChampSelect?: (() => Promise<MyChampSelect | null>) | undefined
  csChampions?: (() => Promise<CsChampion[]>) | undefined
}

/** Signed out with no way in: api down, or no OAuth provider configured on the server. */
export const signInUnavailable = (s: AccountState) => s.status === 'out' && (!!s.down || s.providers?.length === 0)

const AccountContext = createContext<Ctx | null>(null)
const OUT: AccountState = { status: 'out' }
const noop = async () => {}
const FALLBACK: Ctx = {
  state: OUT,
  surface: 'web',
  account: null,
  openSignIn: () => {},
  signIn: () => {},
  signOut: noop,
  isFavourite: () => false,
  toggleFavourite: noop,
  removeFavourite: noop,
  reorderFavourites: noop,
  favouritePresence: async () => ({}),
  setPrimary: noop,
  unlink: noop,
  deleteAccount: noop,
  setState: () => {},
  connect: () => {},
  disconnect: async () => 'done',
  setLinkVisibility: noop,
  saveCustomisation: () => Promise.reject(new Error('signed out')),
  mergePreview: () => Promise.reject(new Error('signed out')),
  merge: noop,
  championSkins: async () => [{ num: 0, name: 'Default' }],
}

/** Signed-out outside a provider (tests, previews). */
export function useAccount(): Ctx {
  return use(AccountContext) ?? FALLBACK
}

const keyOf = (platform: Platform, riotId: RiotId) => favouriteKey({ platform, riotId })

export { favouriteKey }

function readPending(): FavouriteInput | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null') as FavouriteInput | null
    return v?.platform && v.riotId?.gameName && v.riotId.tagLine ? v : null
  } catch {
    return null
  }
}
function writePending(v: FavouriteInput | null) {
  try {
    if (v) sessionStorage.setItem(PENDING_KEY, JSON.stringify(v))
    else sessionStorage.removeItem(PENDING_KEY)
  } catch {}
}

/** Account state + the sign-in and favourites-full dialogs, for everything under it. */
export function AccountProvider({ backend, children }: { backend: AccountBackend; children: ReactNode }) {
  const [state, setState] = useState<AccountState>(backend.initial)
  useEffect(() => setState(backend.initial), [backend.initial])
  const account = state.status === 'in' ? state.account : null
  const [signIn, setSignIn] = useState<{ open: boolean; target?: FavouriteInput | undefined }>({ open: false })
  const [full, setFull] = useState<FavouriteInput | null>(null)
  const { theme, setTheme } = useTheme()
  const b = useRef(backend)
  b.current = backend

  const setFavs = useCallback((favourites: Favourite[]) => {
    setState((s) => (s.status === 'in' ? { status: 'in', account: { ...s.account, favourites } } : s))
  }, [])
  const isOwnAccount = useCallback(
    (platform: Platform, id: RiotId) => !!account?.linked.some((l) => favouriteKey(l) === keyOf(platform, id)),
    [account],
  )
  const isFavourite = useCallback(
    (platform: Platform, id: RiotId) => !!account?.favourites.some((f) => favouriteKey(f) === keyOf(platform, id)),
    [account],
  )
  const add = useCallback(
    async (input: FavouriteInput) => {
      try {
        const r = await b.current.addFavourite(input)
        if (r === 'full') setFull(input)
        else setFavs(r)
      } catch (err) {
        if (err instanceof Error && err.message === 'own profile') return
        showToast({ id: 'fav', tone: 'error', title: "Couldn't save that favourite", meta: 'Try again in a moment' })
      }
    },
    [setFavs],
  )
  const removeFavourite = useCallback(
    async (input: FavouriteInput) => {
      try {
        setFavs(await b.current.removeFavourite(input))
      } catch {
        showToast({ id: 'fav', tone: 'error', title: "Couldn't remove that favourite", meta: 'Try again in a moment' })
      }
    },
    [setFavs],
  )
  const reorderFavourites = useCallback(
    async (keys: string[]) => {
      const before = account?.favourites
      if (!before) return
      const byKey = new Map(before.map((f) => [favouriteKey(f), f]))
      const next = keys.flatMap((k) => byKey.get(k) ?? [])
      if (next.length !== before.length) return
      setFavs(next)
      try {
        setFavs(await b.current.setFavouriteOrder(next.map((f) => ({ platform: f.platform, riotId: f.riotId }))))
      } catch {
        setFavs(before)
        showToast({ id: 'fav', tone: 'error', title: "Couldn't save the new order", meta: 'Try again in a moment' })
      }
    },
    [account, setFavs],
  )
  const toggleFavourite = useCallback(
    async (input: FavouriteInput) => {
      if (!account) {
        if (!signInUnavailable(state)) setSignIn({ open: true, target: input })
        return
      }
      if (isOwnAccount(input.platform, input.riotId)) return
      if (isFavourite(input.platform, input.riotId)) await removeFavourite(input)
      else if (account.favourites.length >= FAVOURITES_CAP) setFull(input)
      else await add(input)
    },
    [account, state, isOwnAccount, isFavourite, removeFavourite, add],
  )

  // Signed in: apply a favourite starred before the OAuth round trip, once.
  const signedIn = account !== null
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once per sign-in, not on every favourites change
  useEffect(() => {
    if (!signedIn) return
    const pending = readPending()
    writePending(null)
    if (pending && !isOwnAccount(pending.platform, pending.riotId) && !isFavourite(pending.platform, pending.riotId))
      void add(pending)
  }, [signedIn])

  // Signed in: the account's settings win, local fills gaps (recents merge); later local writes push to the account.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per sign-in; theme is read at that moment only
  useEffect(() => {
    if (!signedIn) {
      setSettingsSink(null)
      return
    }
    let live = true
    void b.current
      .getSettings()
      .then((remote) => {
        if (!live) return
        // One-time defaults reset (settings/sync.ts): this device first, then the account takes its values.
        resetToDefaultsOnce()
        const local = { ...readLocalSettings(), theme }
        const { account, reset } = resetAccountDefaults(remote)
        const { merged, patch } = mergeSettings(account, local)
        if (reset) patch.defaultsVersion = DEFAULTS_VERSION
        writeLocalSettings(merged)
        if (merged.theme && merged.theme !== theme && isThemeId(merged.theme)) setTheme(merged.theme)
        if (Object.keys(patch).length) void b.current.patchSettings(patch).catch(() => {})
      })
      .catch(() => {})
      .finally(() => {
        if (live) setSettingsSink((p) => void b.current.patchSettings(p).catch(() => {}))
      })
    return () => {
      live = false
      setSettingsSink(null)
    }
  }, [signedIn])

  const value = useMemo<Ctx>(
    () => ({
      state,
      surface: backend.surface,
      account,
      openSignIn: (target) => {
        if (!signInUnavailable(state)) setSignIn({ open: true, target })
      },
      signIn: (provider) => b.current.signIn(provider),
      signOut: async () => {
        await b.current.signOut()
        setState(OUT)
        showToast({ id: 'auth', title: 'Signed out' })
      },
      isFavourite,
      toggleFavourite,
      removeFavourite,
      reorderFavourites,
      favouritePresence: () => b.current.favouritePresence(),
      setPrimary: async (puuid) => {
        const a = await b.current.setPrimary(puuid)
        setState({ status: 'in', account: a })
      },
      unlink: async (puuid) => {
        const a = await b.current.unlink(puuid)
        setState({ status: 'in', account: a })
      },
      deleteAccount: async () => {
        await b.current.deleteAccount()
        setState(OUT)
        showToast({ id: 'auth', title: 'Account deleted', meta: 'Your sign-in, links and favourites are gone' })
      },
      openLeague: backend.openLeague,
      setState,
      connect: (provider) => void b.current.connect(provider),
      disconnect: async (provider) => {
        const a = await b.current.disconnect(provider)
        if (a === 'last') return 'last'
        setState({ status: 'in', account: a })
        return 'done'
      },
      setLinkVisibility: async (puuid, v) => {
        setState({ status: 'in', account: await b.current.setLinkVisibility(puuid, v) })
      },
      saveCustomisation: async (puuid, patch) => {
        setState({ status: 'in', account: await b.current.saveCustomisation(puuid, patch) })
      },
      mergePreview: (token) => b.current.mergePreview(token),
      merge: async (token) => {
        setState({ status: 'in', account: await b.current.merge(token) })
      },
      championSkins: (id) => b.current.championSkins(id),
      liveStatus: backend.liveStatus,
      myChampSelect: backend.myChampSelect,
      csChampions: backend.csChampions,
    }),
    [
      state,
      account,
      backend.surface,
      backend.openLeague,
      backend.liveStatus,
      backend.myChampSelect,
      backend.csChampions,
      isFavourite,
      toggleFavourite,
      removeFavourite,
      reorderFavourites,
    ],
  )

  return (
    <AccountContext value={value}>
      {children}
      <SignInDialog
        open={signIn.open}
        providers={state.status === 'out' ? state.providers : undefined}
        target={signIn.target}
        onOpenChange={(open) => setSignIn((s) => ({ ...s, open }))}
        onPick={(provider) => {
          writePending(signIn.target ?? null)
          markHomeSignIn(false)
          b.current.signIn(provider)
          if (backend.surface === 'desktop') setSignIn({ open: false })
        }}
      />
      {account && full && (
        <FavouritesFullDialog
          favourites={account.favourites}
          target={full}
          onClose={() => setFull(null)}
          onSwap={async (out) => {
            setFull(null)
            await removeFavourite(out)
            await add(full)
          }}
        />
      )}
    </AccountContext>
  )
}

/**
 * The menu's favourite presence: fetched when `open` turns on, then every 20 s while open; nothing while closed. null
 * until the first answer (rows show rank only); a failed fetch keeps the last values.
 */
export function useFavouritePresence(open: boolean): FavouritePresence | null {
  const { favouritePresence } = useAccount()
  const [presence, setPresence] = useState<FavouritePresence | null>(null)
  const load = useRef(favouritePresence)
  load.current = favouritePresence
  useEffect(() => {
    if (!open) return
    let live = true
    const get = () =>
      void load.current().then(
        (p) => live && setPresence(p),
        () => {},
      )
    get()
    const t = setInterval(get, 20_000)
    return () => {
      live = false
      clearInterval(t)
    }
  }, [open])
  return presence
}

/** "Signed in as <name> · via Discord" (provider avatar). */
export function signedInToast(account: Account, provider: AuthProvider | undefined) {
  showToast({
    id: 'auth',
    leading: <AccountAvatar account={account} size={28} preferProvider />,
    title: `Signed in as ${account.displayName}`,
    meta: provider ? `via ${PROVIDER_NAME[provider]}` : undefined,
  })
}
