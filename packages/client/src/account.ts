import {
  type Account,
  type AuthProvider,
  accountSchema,
  authProvidersSchema,
  type ChampSelectInput,
  type Favourite,
  type FavouriteInput,
  type FavouritePresence,
  favouritePresenceSchema,
  favouriteSchema,
  type LinkInput,
  type LinkResult,
  type LinkVisibility,
  linkCodeSchema,
  linkResultSchema,
  type MergePreview,
  type MyChampSelect,
  mergePreviewSchema,
  myChampSelectSchema,
  type PresenceInput,
  type ProfileCustomisationPatch,
  type SessionClient,
  sessionTokenSchema,
  type UserSettings,
  userSettingsPatchSchema,
} from '@towerdive/shared'

/** The session token was rejected (expired or revoked): show the signed-out UI. */
export class SignedOutError extends Error {
  constructor() {
    super('signed out')
  }
}

/** Where the browser goes to sign in: the api's public URL (`PUBLIC_API_URL` on web, `VITE_API_URL` on desktop). */
export function signInUrl(publicApiUrl: string, provider: AuthProvider, client: SessionClient, returnPath?: string) {
  const q = new URLSearchParams({ client })
  if (returnPath) q.set('return', returnPath)
  return `${publicApiUrl.replace(/\/+$/, '')}/auth/${provider}/start?${q}`
}

/** Settings → Connect: the api's link-mode start (the browser's session cookie, or a desktop link `code`, names the user). */
export function connectUrl(publicApiUrl: string, provider: AuthProvider, code?: string) {
  const q = new URLSearchParams({ mode: 'link' })
  if (code) q.set('code', code)
  return `${publicApiUrl.replace(/\/+$/, '')}/auth/${provider}/start?${q}`
}

/** A refused account change the UI explains: a bio the filter rejects, the last sign-in, a protected/expired merge. */
export class AccountError extends Error {
  readonly code: string
  constructor(code: string) {
    super(code)
    this.code = code
  }
}

/**
 * Account calls with a session token (Bearer). Web server fns pass the `td_session` cookie value; the desktop passes
 * the token from Windows Credential Manager. A 401 throws `SignedOutError`; a network failure throws as-is.
 */
export function createAccountClient({ apiUrl }: { apiUrl: string }) {
  const api = apiUrl.replace(/\/+$/, '')
  async function call<T>(
    token: string,
    method: string,
    path: string,
    parse: (x: unknown) => T,
    body?: unknown,
  ): Promise<{ status: number; data: T }> {
    const res = await fetch(`${api}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(5000),
    })
    if (res.status === 401) throw new SignedOutError()
    // 400/403/404/409 with an error code the UI explains (bio filter, last sign-in, protected merge).
    if ([400, 403, 404].includes(res.status) && path.startsWith('/me/')) {
      const code = await res
        .json()
        .then((b: { error?: unknown }) => (typeof b.error === 'string' ? b.error : ''))
        .catch(() => '')
      throw new AccountError(code || String(res.status))
    }
    if (!res.ok && res.status !== 409) throw new Error(`${method} ${path} → ${res.status}`)
    return {
      status: res.status,
      data: res.status === 204 || res.status === 409 ? (undefined as T) : parse(await res.json()),
    }
  }
  const acc = (x: unknown) => accountSchema.parse(x)
  const favs = (x: unknown) => favouriteSchema.array().parse(x)
  const none = () => undefined
  return {
    getAccount: async (token: string): Promise<Account> => (await call(token, 'GET', '/me', acc)).data,
    signOut: async (token: string) => {
      await call(token, 'POST', '/auth/sign-out', none)
    },
    deleteAccount: async (token: string) => {
      await call(token, 'DELETE', '/me', none)
    },
    getSettings: async (token: string): Promise<UserSettings> =>
      (await call(token, 'GET', '/me/settings', (x) => userSettingsPatchSchema.parse(x))).data,
    patchSettings: async (token: string, patch: UserSettings): Promise<UserSettings> =>
      (await call(token, 'PATCH', '/me/settings', (x) => userSettingsPatchSchema.parse(x), patch)).data,
    /** The new list (manual order, the new one last), or "full" at the cap. */
    addFavourite: async (token: string, input: FavouriteInput): Promise<Favourite[] | 'full'> => {
      const r = await call(token, 'POST', '/me/favourites', favs, input)
      return r.status === 409 ? 'full' : r.data
    },
    removeFavourite: async (token: string, input: FavouriteInput): Promise<Favourite[]> =>
      (await call(token, 'DELETE', '/me/favourites', favs, input)).data,
    /** Every favourite in the new order (exactly the current set, else `AccountError('order mismatch')`). */
    setFavouriteOrder: async (token: string, order: FavouriteInput[]): Promise<Favourite[]> =>
      (await call(token, 'PUT', '/me/favourites/order', favs, order)).data,
    /** Favourite key → presence (null = offline). */
    getFavouritePresence: async (token: string): Promise<FavouritePresence> =>
      (await call(token, 'GET', '/me/favourites/presence', (x) => favouritePresenceSchema.parse(x))).data,
    /** Desktop heartbeat. Throws `AccountError('not linked')` (403) for a puuid that isn't the caller's. */
    putPresence: async (token: string, p: PresenceInput) => {
      await call(token, 'PUT', '/me/presence', none, p)
    },
    /** Desktop champ select sync (owner-only web view); `detail` null = ended. */
    putChampSelect: async (token: string, cs: ChampSelectInput) => {
      await call(token, 'PUT', '/me/champ-select', none, cs)
    },
    /** Your own champ select as your desktop app last synced it; null = not in champ select. */
    getMyChampSelect: async (token: string): Promise<MyChampSelect | null> =>
      (await call(token, 'GET', '/me/champ-select', (x) => myChampSelectSchema.nullable().parse(x))).data,
    /** Desktop sign-out / quit: clears the caller's presence. */
    deletePresence: async (token: string) => {
      await call(token, 'DELETE', '/me/presence', none)
    },
    link: async (token: string, input: LinkInput): Promise<LinkResult> =>
      (await call(token, 'POST', '/me/links', (x) => linkResultSchema.parse(x), input)).data,
    unlink: async (token: string, puuid: string): Promise<Account> =>
      (await call(token, 'DELETE', `/me/links/${encodeURIComponent(puuid)}`, acc)).data,
    setPrimary: async (token: string, puuid: string): Promise<Account> =>
      (await call(token, 'PATCH', `/me/links/${encodeURIComponent(puuid)}`, acc, { primary: true })).data,
    /** Settings → Sign-in methods: disconnect a provider. "last" = refused, it's the only sign-in. */
    disconnect: async (token: string, provider: AuthProvider): Promise<Account | 'last'> => {
      const r = await call(token, 'DELETE', `/me/providers/${provider}`, acc)
      return r.status === 409 ? 'last' : r.data
    },
    /** Desktop Connect: a 60 s one-time code for `connectUrl`. */
    linkCode: async (token: string): Promise<string> =>
      (await call(token, 'POST', '/me/link-code', (x) => linkCodeSchema.parse(x))).data.code,
    /** Throws `AccountError('protected' | 'merge expired')`. */
    mergePreview: async (token: string, mergeToken: string): Promise<MergePreview> =>
      (await call(token, 'GET', `/me/merge/${encodeURIComponent(mergeToken)}`, (x) => mergePreviewSchema.parse(x)))
        .data,
    merge: async (token: string, mergeToken: string): Promise<Account> =>
      (await call(token, 'POST', `/me/merge/${encodeURIComponent(mergeToken)}`, acc)).data,
    /** Throws `AccountError('bio_link' | 'bio_blocked' | 'bad customisation')`. */
    saveCustomisation: async (token: string, puuid: string, patch: ProfileCustomisationPatch): Promise<Account> =>
      (await call(token, 'PUT', `/me/links/${encodeURIComponent(puuid)}/customisation`, acc, patch)).data,
    setLinkVisibility: async (token: string, puuid: string, v: LinkVisibility): Promise<Account> =>
      (await call(token, 'PATCH', `/me/links/${encodeURIComponent(puuid)}/visibility`, acc, v)).data,
    /** Sign-in options the api has keys for (no session needed). */
    getProviders: async (): Promise<AuthProvider[]> => {
      const res = await fetch(`${api}/auth/providers`, { signal: AbortSignal.timeout(5000) })
      if (!res.ok) throw new Error(`GET /auth/providers → ${res.status}`)
      return authProvidersSchema.parse(await res.json()).providers
    },
    /** Desktop: swaps the deep link's one-time code for a session token. */
    exchangeDesktopCode: async (code: string): Promise<string> => {
      const res = await fetch(`${api}/auth/desktop/exchange`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
        signal: AbortSignal.timeout(10_000),
      })
      if (!res.ok) throw new Error(`exchange → ${res.status}`)
      return sessionTokenSchema.parse(await res.json()).token
    },
  }
}
export type AccountClient = ReturnType<typeof createAccountClient>
