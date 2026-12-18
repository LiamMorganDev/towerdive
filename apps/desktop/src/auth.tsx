import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { connectUrl, createAccountClient, createClient, SignedOutError, signInUrl } from '@towerdive/client'
import type { Account, AuthProvider, LinkInput } from '@towerdive/shared'
import {
  type AccountBackend,
  AccountProvider,
  type AccountState,
  DesktopNavContext,
  dismissToast,
  myAccountOf,
  PlayerIcon,
  profileAfterSignIn,
  Spinner,
  showToast,
  signedInToast,
  takeHomeSignIn,
  useAccount,
} from '@towerdive/ui'
import { type ReactNode, use, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { logIpc } from './instrument.ts'
import { ChampSelectSync, PresenceBeat } from './presence.tsx'
import { router } from './routes.tsx'

// Desktop sign-in (SPEC §3.2): system browser → api OAuth → towerdive://auth?code= → exchange → Credential Manager.
const API = import.meta.env.VITE_API_URL ?? 'http://localhost:3000'
const accounts = createAccountClient({ apiUrl: API })
const data = createClient({ apiUrl: API })
/** The browser has this long to finish (then the waiting toast gives up). */
export const WAIT_MS = 10 * 60_000
const WAIT_TOAST = 'auth-wait'

/** Keyring in Tauri; plain `vite` in a browser keeps it in session storage (dev and screenshots only). */
const DEV_TOKEN = 'towerdive:devToken'
const token = {
  get: (): Promise<string | null> =>
    isTauri() ? invoke<string | null>('auth_token_get') : Promise.resolve(sessionStorage.getItem(DEV_TOKEN)),
  set: (t: string) =>
    isTauri() ? invoke('auth_token_set', { token: t }) : Promise.resolve(sessionStorage.setItem(DEV_TOKEN, t)),
  clear: () => (isTauri() ? invoke('auth_token_delete') : Promise.resolve(sessionStorage.removeItem(DEV_TOKEN))),
}
export const getDesktopToken = () => token.get()

const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Holds the session token and the browser round trip; gives the shared account UI its backend. */
export function DesktopAccountProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AccountState>({ status: 'loading' })
  const tok = useRef<string | null>(null)
  const pending = useRef<{ provider: AuthProvider; until: number; timer: ReturnType<typeof setInterval> } | null>(null)
  const cancelled = useRef(false)
  // The League client's account, for "who am I" once a sign-in finishes (read in the deep-link callback).
  const navNow = use(DesktopNavContext)
  const nav = useRef(navNow)
  nav.current = navNow

  /** Signed out: ask the api which sign-in options it has keys for (no answer = down). */
  const signedOut = useCallback(
    () =>
      accounts.getProviders().then(
        (providers) => setState({ status: 'out', providers }),
        () => setState({ status: 'out', down: true }),
      ),
    [],
  )

  const load = useCallback(
    async (t: string): Promise<Account | null> => {
      try {
        const a = await accounts.getAccount(t)
        setState({ status: 'in', account: a })
        return a
      } catch (e) {
        if (e instanceof SignedOutError) {
          tok.current = null
          await token.clear().catch(() => {})
          void signedOut()
          showToast({ id: 'auth', title: 'Signed out', meta: 'Sign in again to see your favourites' })
        } else setState({ status: 'out', down: true })
        return null
      }
    },
    [signedOut],
  )

  // Stored session on launch.
  useEffect(() => {
    token
      .get()
      .then((t) => {
        tok.current = t
        if (t) void load(t)
        else void signedOut()
      })
      .catch(() => void signedOut())
  }, [load, signedOut])

  const stopWaiting = useCallback(() => {
    if (pending.current) clearInterval(pending.current.timer)
    pending.current = null
    dismissToast(WAIT_TOAST)
  }, [])

  const failed = useCallback(
    (retry: () => void) =>
      showToast({
        id: 'auth',
        tone: 'error',
        title: "Sign-in didn't finish",
        meta: 'Nothing was changed',
        actions: [{ label: 'Try again', onClick: retry }],
      }),
    [],
  )

  const openBrowser = useCallback((provider: AuthProvider) => {
    const url = signInUrl(API, provider, 'desktop')
    if (isTauri()) void invoke('auth_open_browser', { url }).catch(logIpc('auth_open_browser'))
    else window.open(url, '_blank')
  }, [])

  const signIn = useCallback(
    (provider: AuthProvider) => {
      stopWaiting()
      cancelled.current = false
      openBrowser(provider)
      const until = Date.now() + WAIT_MS
      const show = () => {
        const left = until - Date.now()
        if (left <= 0) {
          stopWaiting()
          failed(() => signIn(provider))
          return
        }
        showToast({
          id: WAIT_TOAST,
          persistent: true,
          leading: <Spinner />,
          title: 'Finish signing in in your browser',
          meta: `${mmss(left)} left`,
          actions: [
            { label: 'Open again', onClick: () => openBrowser(provider) },
            {
              label: 'Cancel',
              onClick: () => {
                cancelled.current = true
                stopWaiting()
              },
            },
          ],
        })
      }
      show()
      pending.current = { provider, until, timer: setInterval(show, 1000) }
    },
    [openBrowser, stopWaiting, failed],
  )

  // towerdive://auth?code=… (or ?error=1) from the browser, via the single-instance deep link.
  const onLink = useCallback(
    async (raw: string) => {
      if (cancelled.current) return
      const provider = pending.current?.provider
      const fromHome = takeHomeSignIn()
      stopWaiting()
      let url: URL
      try {
        url = new URL(raw)
      } catch {
        return
      }
      const code = url.searchParams.get('code')
      if (!code) {
        // The api sends ?error=signins_paused when an admin paused sign-ins; retrying won't help.
        if (url.searchParams.get('error') === 'signins_paused')
          showToast({ id: 'auth', tone: 'error', title: 'Sign-ins are paused', meta: 'Try again later' })
        else failed(() => provider && signIn(provider))
        return
      }
      try {
        const t = await accounts.exchangeDesktopCode(code)
        await token.set(t)
        tok.current = t
        const a = await load(t)
        if (!a) return
        signedInToast(a, provider)
        // Started on Home (the title-bar Sign in or the ghost You card) + "me" known → My profile.
        const profile = profileAfterSignIn({ fromHome, me: myAccountOf(nav.current, a) })
        if (profile) void router.navigate({ href: profile, replace: true })
      } catch {
        failed(() => provider && signIn(provider))
      }
    },
    [load, stopWaiting, failed, signIn],
  )
  useEffect(() => {
    if (!isTauri()) return
    const un = listen<string>('auth://deep-link', (e) => {
      void invoke('auth_take_deep_link')
      void onLink(e.payload)
    })
    // Cold start from the link: it arrived before this listener.
    void invoke<string | null>('auth_take_deep_link').then((u) => {
      if (u) void onLink(u)
    })
    return () => {
      void un.then((f) => f())
    }
  }, [onLink])

  const authed = useCallback(
    <T,>(f: (t: string) => Promise<T>): Promise<T> => {
      const t = tok.current
      if (!t) return Promise.reject(new Error('signed out'))
      return f(t).catch(async (e) => {
        if (e instanceof SignedOutError) {
          tok.current = null
          await token.clear().catch(() => {})
          void signedOut()
        }
        throw e
      })
    },
    [signedOut],
  )

  const backend = useMemo<AccountBackend>(
    () => ({
      surface: 'desktop',
      initial: state,
      signIn,
      signOut: async () => {
        await authed((t) => accounts.deletePresence(t)).catch(() => {})
        await authed((t) => accounts.signOut(t)).catch(() => {})
        tok.current = null
        await token.clear().catch(() => {})
      },
      addFavourite: (i) => authed((t) => accounts.addFavourite(t, i)),
      removeFavourite: (i) => authed((t) => accounts.removeFavourite(t, i)),
      setFavouriteOrder: (o) => authed((t) => accounts.setFavouriteOrder(t, o)),
      favouritePresence: () => authed((t) => accounts.getFavouritePresence(t)),
      setPrimary: (p) => authed((t) => accounts.setPrimary(t, p)),
      unlink: (p) => authed((t) => accounts.unlink(t, p)),
      deleteAccount: async () => {
        await authed((t) => accounts.deleteAccount(t))
        tok.current = null
        await token.clear().catch(() => {})
      },
      getSettings: () => authed((t) => accounts.getSettings(t)),
      patchSettings: (p) => authed((t) => accounts.patchSettings(t, p)),
      // Connect runs in the system browser (a one-time link code stands in for the session); a merge is confirmed on
      // the website. Coming back to the app refreshes the account.
      connect: async (provider) => {
        try {
          const code = await authed((t) => accounts.linkCode(t))
          const url = connectUrl(API, provider, code)
          if (isTauri()) await invoke('auth_open_browser', { url })
          else window.open(url, '_blank')
          showToast({ id: 'connect', title: 'Finish connecting in your browser', meta: 'Merges are confirmed there' })
          window.addEventListener('focus', () => tok.current && void load(tok.current), { once: true })
        } catch {
          showToast({ id: 'connect', tone: 'error', title: "Couldn't start connecting", meta: 'Try again' })
        }
      },
      disconnect: (p) => authed((t) => accounts.disconnect(t, p)),
      setLinkVisibility: (p, v) => authed((t) => accounts.setLinkVisibility(t, p, v)),
      saveCustomisation: (p, patch) => authed((t) => accounts.saveCustomisation(t, p, patch)),
      mergePreview: (m) => authed((t) => accounts.mergePreview(t, m)),
      merge: (m) => authed((t) => accounts.merge(t, m)),
      championSkins: (id) => data.getChampionSkins(id),
      openLeague: () => {
        if (isTauri())
          void invoke('open_league').catch(() =>
            showToast({
              id: 'league',
              tone: 'error',
              title: "Couldn't start League",
              meta: 'Open it from the Riot Client',
            }),
          )
      },
    }),
    [state, signIn, authed, load],
  )

  return (
    <AccountProvider backend={backend}>
      <AutoLink link={(i) => authed((t) => accounts.link(t, i))} refresh={() => tok.current && load(tok.current)} />
      <PresenceBeat
        put={(p) => authed((t) => accounts.putPresence(t, p))}
        remove={() => authed((t) => accounts.deletePresence(t))}
      />
      <ChampSelectSync put={(cs) => authed((t) => accounts.putChampSelect(t, cs))} />
      {children}
    </AccountProvider>
  )
}

/**
 * Auto-link (SPEC §3.2): signed in + League connected with a current account → link it (once per account per app
 * session). The first time an account links to this user, a toast says so, with Undo (= unlink).
 */
function AutoLink({
  link,
  refresh,
}: {
  link: (i: LinkInput) => Promise<{ firstTime: boolean; primary: boolean }>
  refresh: () => unknown
}) {
  const nav = use(DesktopNavContext)
  const { account, unlink } = useAccount()
  const done = useRef(new Set<string>())
  const lcu = nav?.lcu.state === 'connected' ? nav.lcu.account : null
  const signedIn = !!account
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed on the client's account and the sign-in, not objects
  useEffect(() => {
    if (!signedIn || !lcu?.platform || done.current.has(lcu.puuid)) return
    done.current.add(lcu.puuid)
    const input: LinkInput = {
      puuid: lcu.puuid,
      platform: lcu.platform,
      riotId: { gameName: lcu.gameName, tagLine: lcu.tagLine },
      profileIconId: lcu.profileIconId,
    }
    link(input)
      .then(async (r) => {
        await refresh()
        if (!r.firstTime) return
        const name = `${lcu.gameName}#${lcu.tagLine}`
        showToast({
          id: `linked-${lcu.puuid}`,
          leading: <PlayerIcon iconId={lcu.profileIconId} name={lcu.gameName} size={28} />,
          title: `Linked ${name}`,
          meta: r.primary ? 'It\'s now "me" on tier lists and matchups' : 'Pick which account is "me" in Settings',
          actions: [
            {
              label: 'Undo',
              onClick: () => {
                dismissToast(`linked-${lcu.puuid}`)
                void unlink(lcu.puuid).catch(() => {})
              },
            },
          ],
        })
      })
      .catch(() => done.current.delete(lcu.puuid))
  }, [signedIn, lcu?.puuid, lcu?.platform])
  return null
}
