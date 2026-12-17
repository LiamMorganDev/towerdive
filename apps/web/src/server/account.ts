import { createServerFn } from '@tanstack/react-start'
import { deleteCookie, getCookie } from '@tanstack/react-start/server'
import { AccountError, createAccountClient, SignedOutError } from '@towerdive/client'
import {
  type Account,
  type AuthProvider,
  authProviderSchema,
  favouriteInputSchema,
  favouriteOrderSchema,
  linkVisibilitySchema,
  profileCustomisationPatchSchema,
  type UserSettings,
  userSettingsPatchSchema,
} from '@towerdive/shared'

/** Set by the api's OAuth callback on COOKIE_DOMAIN (shared by web + api); read here and forwarded as Bearer. */
const SESSION_COOKIE = 'td_session'

const accounts = () => createAccountClient({ apiUrl: process.env.API_URL ?? 'http://localhost:3000' })
const clearSession = () =>
  deleteCookie(SESSION_COOKIE, { path: '/', ...(process.env.COOKIE_DOMAIN && { domain: process.env.COOKIE_DOMAIN }) })

/** Runs `f` with the session token; a rejected session clears the cookie and throws `signed out`. */
async function withToken<T>(f: (token: string) => Promise<T>): Promise<T> {
  const token = getCookie(SESSION_COOKIE)
  if (!token) throw new Error('signed out')
  try {
    return await f(token)
  } catch (e) {
    if (e instanceof SignedOutError) {
      clearSession()
      throw new Error('signed out')
    }
    // The code ("bio_link", "protected", …) is what the UI reads; keep it as the message across the server fn.
    if (e instanceof AccountError) throw new Error(e.code)
    throw e
  }
}

export type WebAccountState =
  | { status: 'in'; account: Account }
  /**
   * `expired` = a cookie was there but the api rejected it; `down` = the api didn't answer; `providers` = sign-in
   * options the api has keys for.
   */
  | { status: 'out'; expired?: boolean; down?: boolean; providers?: AuthProvider[] }

/** The signed-in account for the root loader. Never throws. */
export const getAccountState = createServerFn({ method: 'GET' }).handler(async (): Promise<WebAccountState> => {
  const out = async (extra: { expired?: boolean } = {}): Promise<WebAccountState> => {
    try {
      return { status: 'out', ...extra, providers: await accounts().getProviders() }
    } catch {
      return { status: 'out', ...extra, down: true }
    }
  }
  const token = getCookie(SESSION_COOKIE)
  if (!token) return out()
  try {
    return { status: 'in', account: await accounts().getAccount(token) }
  } catch (e) {
    if (e instanceof SignedOutError) {
      clearSession()
      return out({ expired: true })
    }
    return { status: 'out', down: true }
  }
})

/** The api's public base for the sign-in redirect (the browser goes there; `API_URL` is server-internal in prod). */
export const getPublicApiUrl = createServerFn({ method: 'GET' }).handler(
  () => process.env.PUBLIC_API_URL ?? 'http://localhost:3000',
)

export const signOut = createServerFn({ method: 'POST' }).handler(async () => {
  await withToken((t) => accounts().signOut(t)).catch(() => {})
  clearSession()
})

export const deleteAccount = createServerFn({ method: 'POST' }).handler(async () => {
  await withToken((t) => accounts().deleteAccount(t))
  clearSession()
})

export const addFavourite = createServerFn({ method: 'POST' })
  .validator((d: unknown) => favouriteInputSchema.parse(d))
  .handler(({ data }) => withToken((t) => accounts().addFavourite(t, data)))

export const removeFavourite = createServerFn({ method: 'POST' })
  .validator((d: unknown) => favouriteInputSchema.parse(d))
  .handler(({ data }) => withToken((t) => accounts().removeFavourite(t, data)))

export const setFavouriteOrder = createServerFn({ method: 'POST' })
  .validator((d: unknown) => favouriteOrderSchema.parse(d))
  .handler(({ data }) => withToken((t) => accounts().setFavouriteOrder(t, data)))

/** Your champ select as your desktop app synced it (owner-only); null = not in champ select. */
export const getMyChampSelect = createServerFn({ method: 'GET' }).handler(() =>
  withToken((t) => accounts().getMyChampSelect(t)),
)

/** Presence of the menu's favourites (the web never sends presence; only the desktop app does). */
export const getFavouritePresence = createServerFn({ method: 'GET' }).handler(() =>
  withToken((t) => accounts().getFavouritePresence(t)),
)

const puuid = (d: unknown) => {
  const v = (d as { puuid?: unknown } | null)?.puuid
  if (typeof v !== 'string' || v.length < 1 || v.length > 100) throw new Error('bad puuid')
  return { puuid: v }
}
export const setPrimaryLink = createServerFn({ method: 'POST' })
  .validator(puuid)
  .handler(({ data }) => withToken((t) => accounts().setPrimary(t, data.puuid)))
export const unlinkAccount = createServerFn({ method: 'POST' })
  .validator(puuid)
  .handler(({ data }) => withToken((t) => accounts().unlink(t, data.puuid)))

export const getSettings = createServerFn({ method: 'GET' }).handler(
  (): Promise<UserSettings> => withToken((t) => accounts().getSettings(t)),
)
export const patchSettings = createServerFn({ method: 'POST' })
  .validator((d: unknown) => userSettingsPatchSchema.parse(d))
  .handler(({ data }) => withToken((t) => accounts().patchSettings(t, data)))

const providerOf = (d: unknown) => ({
  provider: authProviderSchema.parse((d as { provider?: unknown } | null)?.provider),
})
const tokenOf = (d: unknown) => {
  const v = (d as { token?: unknown } | null)?.token
  if (typeof v !== 'string' || !/^[\w-]{16,100}$/.test(v)) throw new Error('bad token')
  return { token: v }
}

export const disconnectProvider = createServerFn({ method: 'POST' })
  .validator(providerOf)
  .handler(({ data }) => withToken((t) => accounts().disconnect(t, data.provider)))

export const setLinkVisibility = createServerFn({ method: 'POST' })
  .validator((d: unknown) => ({
    puuid: puuid(d).puuid,
    v: linkVisibilitySchema.parse((d as { v?: unknown } | null)?.v),
  }))
  .handler(({ data }) => withToken((t) => accounts().setLinkVisibility(t, data.puuid, data.v)))

export const saveCustomisation = createServerFn({ method: 'POST' })
  .validator((d: unknown) => ({
    puuid: puuid(d).puuid,
    patch: profileCustomisationPatchSchema.parse((d as { patch?: unknown } | null)?.patch),
  }))
  .handler(({ data }) => withToken((t) => accounts().saveCustomisation(t, data.puuid, data.patch)))

export const getMergePreview = createServerFn({ method: 'GET' })
  .validator(tokenOf)
  .handler(({ data }) => withToken((t) => accounts().mergePreview(t, data.token)))

export const mergeAccounts = createServerFn({ method: 'POST' })
  .validator(tokenOf)
  .handler(({ data }) => withToken((t) => accounts().merge(t, data.token)))
