import {
  type AuditInput,
  type EnemyRow,
  type HydratedSquad,
  type OAuthProfile,
  type SquadMatchRow,
  seasonOf,
  squadStats,
  type YouRow,
  youChampions,
  youMatchups,
  youVs,
  youVsChampions,
} from '@towerdive/db'
import {
  type Account,
  type AdminDataCounts,
  type AdminOverview,
  type AdminReleases,
  type AdminSentry,
  type AdminSettings,
  type AdminSquadAddMember,
  type AdminSquadDetail,
  type AdminSquadPatch,
  type AdminSquads,
  type AdminUserDetail,
  type AdminUsers,
  type AdminUsersQuery,
  type AdminVisitors,
  type AuditPage,
  type AuthProvider,
  adminQueueNameSchema,
  adminSquadAddMemberSchema,
  adminSquadPatchSchema,
  adminUsersQuerySchema,
  auditQuerySchema,
  authProviderSchema,
  type ChampionStatsResponse,
  championKeySchema,
  champSelectInputSchema,
  crawlerActionSchema,
  desktopExchangeSchema,
  type FavouriteInput,
  type FavouritePresence,
  favouriteInputSchema,
  favouriteOrderSchema,
  type Health,
  type ItemSlotStat,
  type ItemStat,
  itemChampionsQuerySchema,
  LIVE_LOADING_CACHE_MS,
  type LinkInput,
  type LinkResult,
  type LinkVisibility,
  type LiveResponse,
  LP_REPORT_MAX_AGE_MS,
  type LpReport,
  linkInputSchema,
  linkPatchSchema,
  linkVisibilitySchema,
  lpReportSchema,
  type MatchDetail,
  type MatchupRow,
  type MatchupsResponse,
  type MergedBuild,
  type MergePreview,
  type MergeSide,
  type MyChampSelect,
  type MyCustomisation,
  type MySquads,
  matchupQuerySchema,
  type PatchStat,
  type Platform,
  type Profile,
  type ProfileCustomisationPatch,
  type ProfileOwner,
  type ProfileResponse,
  type ProfileSquad,
  type ProfileSuggestion,
  platformBySlug,
  platformSchema,
  platformSlugSchema,
  presenceInputSchema,
  profileCustomisationPatchSchema,
  profileSearchQuerySchema,
  type RefreshHistory,
  type RefreshState,
  type RiotId,
  type Role,
  type RuneStat,
  riotIdSchema,
  runeChampionsQuerySchema,
  type SentryStatus,
  type SessionClient,
  type SiteConfig,
  type SiteSettings,
  type SiteSettingsPatch,
  type Squad,
  type SquadInput,
  type SquadMember,
  type SquadPage,
  type SquadPatch,
  type SquadSuggestion,
  type SquadViewerRole,
  sentryStatusSchema,
  sessionClientSchema,
  siteSettingsPatchSchema,
  squadFiltersSchema,
  squadInputSchema,
  squadPatchSchema,
  squadRiotIdKey,
  type TierBracket,
  type TierRegion,
  type TierRow,
  type TiersResponse,
  tierQuerySchema,
  type UserSettings,
  userSettingsPatchSchema,
  type VsChampionsResponse,
  type VsResponse,
  vsChampionsQuerySchema,
  vsQuerySchema,
} from '@towerdive/shared'
import { type Context, Hono, type MiddlewareHandler } from 'hono'
import { bearerAuth } from 'hono/bearer-auth'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { cors } from 'hono/cors'
import { timingSafeEqual } from 'hono/utils/buffer'
import { type CrawlerProbe, PlatformPaused } from './admin/crawler.ts'
import { cumulativeSeries } from './admin/github-releases.ts'
import { AlreadyQueued, type SystemProbe } from './admin/system.ts'
import {
  type AuthConfig,
  DESKTOP_CODE_MS,
  desktopCodes,
  MERGE_TOKEN_MS,
  OAUTH_COOKIE,
  OAUTH_TTL_SEC,
  oneTime,
  randomToken,
  SESSION_COOKIE,
  SESSION_COOKIE_SEC,
  safeReturn,
  signSession,
  verifySession,
  withFlag,
} from './auth.ts'
import { checkBio } from './bio-filter.ts'
import type { PresenceStore } from './presence.ts'

export type ProfileRefresher = {
  status(platform: Platform, riotId: RiotId): Promise<RefreshState>
  /**
   * No-op while a refresh for this player is already queued or running; a `full` one (admin) replaces a waiting one.
   * `history` defaults to recent (`profileRefreshJobSchema`).
   */
  enqueue(platform: Platform, riotId: RiotId, renew: boolean, history?: RefreshHistory): Promise<void>
}

/** Spectator checks via the worker, cached (see live-queue.ts). `full` = the live page's ranks, records, mastery. */
export type LiveChecker = {
  /** `idleCacheMs`: how long a cached "not in a game" answer still counts (default LIVE_IDLE_CACHE_MS). */
  check(platform: Platform, riotId: RiotId, full: boolean, idleCacheMs?: number): Promise<LiveResponse>
}

export type AppDeps = {
  /** Newest-patch build per role for one champion. */
  latestMergedBuilds: (championKey: number) => Promise<MergedBuild[]>
  /** Games/wins per role and stored patch (current + previous) for one champion. */
  championPatchStats: (championKey: number) => Promise<PatchStat[]>
  /** Item win rates over all champions: overall and per buy slot. */
  itemStats: () => Promise<{ items: ItemStat[]; slots: ItemSlotStat[] }>
  /** Rune and shard win rates over all champions. */
  runeStats: () => Promise<RuneStat[]>
  /** Top 10 champion + roles by games with an item (optionally in a buy slot). */
  itemChampions: (item: number, slot?: number) => Promise<ChampionStatsResponse['champions']>
  /** Top 10 champion + roles by games with a rune (optionally in a shard row). */
  runeChampions: (id: number, shard?: string) => Promise<ChampionStatsResponse['champions']>
  getProfile: (platform: Platform, riotId: RiotId) => Promise<Profile | null>
  /** Stored profiles on one platform whose Riot ID starts with `prefix`, newest refresh first. */
  searchProfiles: (platform: Platform, prefix: string, limit: number) => Promise<ProfileSuggestion[]>
  getMatchDetail: (platform: Platform, riotId: RiotId, matchId: string) => Promise<MatchDetail | null>
  /** `POST /lp-reports`: store a desktop LP report unverified (first report per game wins). */
  insertLpReport: (r: LpReport) => Promise<void>
  profiles: ProfileRefresher
  live: LiveChecker
  tiers: TierDeps
  accounts: AccountStore
  /** Desktop presence (Redis, 90 s TTL; see presence.ts). */
  presence: PresenceStore
  squads: SquadsStore
  admin: AdminDeps
  auth: AuthConfig
  now?: () => Date
  /** Vantage uptime ping: Bearer key (unset = 503) and the deployed commit. */
  vantage?: { key?: string | undefined; commit?: string | undefined }
  /** gethomepage.dev customapi widget key (`x-api-key` or `?apiKey`; unset = 503). */
  homepage?: { key?: string | undefined }
}

/** packages/db/src/admin.ts bound to a db (+ the user actions of AccountStore). Tests pass an in-memory fake. */
export type AdminStore = {
  listUsers(q: AdminUsersQuery): Promise<AdminUsers>
  getUser(id: string): Promise<AdminUserDetail | null>
  countUsers(): Promise<number>
  countNewUsers(): Promise<number>
  signups(): Promise<{ date: string; count: number }[]>
  signOutUser(id: string): Promise<number>
  /** One session by its admin `key`; null = the user has no such session. */
  signOutSession(id: string, key: string): Promise<SessionClient | null>
  insertAudit(a: AuditInput): Promise<void>
  listAudit(q: { before?: number | undefined; limit: number; target?: string | undefined }): Promise<AuditPage>
  getSettings(): Promise<SiteSettings>
  /** Also writes the settings audit rows (same transaction in the real store). */
  patchSettings(
    patch: SiteSettingsPatch,
    adminId: string,
    undo: boolean,
  ): Promise<{ old: SiteSettings; new: SiteSettings }>
  dataCounts(): Promise<AdminDataCounts>
}

export type AdminDeps = {
  /** `ADMIN_USER_IDS`, parsed once at start. */
  ids: readonly string[]
  store: AdminStore
  system: SystemProbe
  crawler: CrawlerProbe
  /** GitHub Releases (cached 10 min); rejects when GitHub is unreachable. */
  sentry?: (status: SentryStatus) => Promise<AdminSentry>
  releases: () => Promise<AdminReleases>
  /** `UMAMI_SHARE_URL` (admin Visitors iframe src). */
  umamiShareUrl: string | undefined
  /** Root package.json version + api start. */
  version: { site: string; deployedAt: string }
}

/** packages/db/src/accounts.ts bound to a db (tests pass an in-memory fake). */
export type AccountStore = {
  /** The user owning this provider identity, if any (no writes). */
  findOAuthUser(provider: AuthProvider, providerUserId: string): Promise<string | null>
  /** `allowCreate` false (sign-ins paused for new users): null instead of creating a user. */
  upsertOAuthUser(p: OAuthProfile, allowCreate: boolean): Promise<string | null>
  createSession(userId: string, client: SessionClient): Promise<{ id: string; expiresAt: Date }>
  /** The live session's user (slides its expiry); null when unknown or expired. */
  useSession(id: string): Promise<{ userId: string } | null>
  deleteSession(id: string): Promise<void>
  getAccount(userId: string, isAdmin: boolean): Promise<Account | null>
  deleteUser(userId: string): Promise<void>
  getSettings(userId: string): Promise<UserSettings>
  patchSettings(userId: string, patch: UserSettings): Promise<UserSettings>
  addFavourite(userId: string, input: FavouriteInput): Promise<'added' | 'exists' | 'full' | 'self'>
  removeFavourite(userId: string, input: FavouriteInput): Promise<void>
  /** "mismatch" = not exactly the current set (nothing changed). */
  setFavouriteOrder(userId: string, order: FavouriteInput[]): Promise<'ok' | 'mismatch'>
  /** Favourite key → the linked puuid to read presence for (null = not on towerdive, or Status off). */
  favouritePuuids(userId: string): Promise<Map<string, string | null>>
  /** The link's Status switch; null = not this user's link. */
  linkShareStatus(userId: string, puuid: string): Promise<boolean | null>
  /** The linked puuid behind a profile whose Status is on (public presence on `GET /live`); null = none. */
  statusPuuid(platform: Platform, riotId: RiotId): Promise<string | null>
  linkRiotAccount(userId: string, input: LinkInput): Promise<LinkResult>
  unlinkRiotAccount(userId: string, puuid: string): Promise<boolean>
  setPrimaryLink(userId: string, puuid: string): Promise<boolean>
  /** Connect: `attached`, `same` (already theirs) or the other user owning the identity. */
  attachOAuthIdentity(userId: string, p: OAuthProfile): Promise<'attached' | 'same' | { otherUserId: string }>
  removeOAuthIdentity(userId: string, provider: AuthProvider): Promise<'removed' | 'last' | 'none'>
  mergeSide(userId: string): Promise<MergeSide | null>
  /** One transaction; also audit-logs it (actor = `intoId`). False when either user is gone. */
  mergeUsers(intoId: string, fromId: string): Promise<boolean>
  /** null when the puuid isn't one of the user's links. */
  saveCustomisation(userId: string, puuid: string, patch: ProfileCustomisationPatch): Promise<MyCustomisation | null>
  setLinkVisibility(userId: string, puuid: string, v: LinkVisibility): Promise<boolean>
  ownerForPuuid(puuid: string, who?: { platform: Platform; riotId: RiotId }): Promise<ProfileOwner | null>
  /** Empties every bio of the user; the old bios (" / "-joined), null when none. */
  clearBio(userId: string): Promise<string | null>
}

/** packages/db/src/squads.ts bound to a db (tests pass an in-memory fake). */
export type SquadsStore = {
  getBySlug(slug: string): Promise<HydratedSquad | null>
  getMatches(platform: Platform, members: readonly Pick<SquadMember, 'puuid' | 'riotIdKey'>[]): Promise<SquadMatchRow[]>
  listForUser(userId: string): Promise<MySquads>
  listForProfile(platform: Platform, riotId: RiotId): Promise<ProfileSquad[]>
  create(ownerId: string, input: SquadInput): Promise<{ squad: Squad } | 'full' | 'taken' | 'bad_slug'>
  update(
    ownerId: string,
    squadId: string,
    patch: SquadPatch,
  ): Promise<{ squad: Squad } | 'not_found' | 'forbidden' | 'taken' | 'bad_slug'>
  delete(ownerId: string, squadId: string): Promise<'deleted' | 'not_found' | 'forbidden'>
  leave(userId: string, squadId: string): Promise<'left' | 'not_found' | 'not_member'>
  suggestions(
    userId: string,
    opts?: { squadId?: string | undefined; platform?: Platform | undefined },
  ): Promise<SquadSuggestion[]>
  adminList(q?: string): Promise<AdminSquads>
  adminDetail(squadId: string): Promise<AdminSquadDetail | null>
  adminPatch(
    squadId: string,
    patch: AdminSquadPatch,
  ): Promise<
    | { squad: Squad; oldName: string; oldOwnerId: string; oldOwnerName: string; newOwnerName: string }
    | 'not_found'
    | 'taken'
    | 'bad_slug'
    | 'owner_not_found'
  >
  adminAddMember(
    squadId: string,
    input: AdminSquadAddMember,
  ): Promise<{ squad: Squad; memberLabel: string } | 'not_found' | 'full' | 'exists'>
  adminRemoveMember(
    squadId: string,
    keyOrSlug: string,
  ): Promise<{ squad: Squad; memberLabel: string } | 'not_found' | 'member_not_found' | 'too_few'>
  adminDelete(squadId: string): Promise<{ name: string; slug: string } | 'not_found'>
}

type Env = { Variables: { userId: string; sid: string } }
/** Desktop deep link the OAuth callback hands the one-time code to. */
export const DESKTOP_REDIRECT = 'towerdive://auth'

type Scope = { bracket: TierBracket; region: TierRegion; patch?: string | undefined }
export type TierDeps = {
  get(q: Scope & { role: TiersResponse['meta']['role'] }): Promise<{
    rows: TierRow[]
    patch: string | null
    patches: string[]
    games: number
    sources: TiersResponse['meta']['sources']
    fetchedAt: string | null
    nextRunAt: string | null
  }>
  matchups(championKey: number, role: Role, q: Scope): Promise<{ patch: string | null; rows: MatchupRow[] }>
  vs(
    a: number,
    b: number,
    role: Role | undefined,
    q: Scope,
  ): Promise<{ patch: string | null; roles: Role[]; role: Role | null; matchup: MatchupRow | null }>
  /** The player's ranked games this season; null when that profile isn't stored (no refresh is queued). */
  youRows(platform: Platform, riotId: RiotId, season: number): Promise<YouRow[] | null>
  /** Enemy champions in the player's ranked games this season (newest tier patch); null when not stored. */
  enemyRows(platform: Platform, riotId: RiotId): Promise<EnemyRow[] | null>
}

/** A stored profile older than this refreshes on view. */
export const STALE_MS = 15 * 60_000
/** Update button cooldown per profile (op.gg's own renewal cooldown is 2 min too). */
export const UPDATE_COOLDOWN_MS = 2 * 60_000

/** LP reports accepted per IP and per Riot ID in one window (a player plays well under 30 ranked games an hour). */
export const LP_REPORT_LIMIT = { ip: 60, player: 30, windowMs: 60 * 60_000 }

/** Fixed-window counter: `hit(key)` is false once `max` hits land inside the window. */
function windowLimiter(max: number, windowMs: number, clock: () => number) {
  // shortcut: in-memory, per api process; move to Redis if the api ever runs more than one instance.
  const hits = new Map<string, { start: number; n: number }>()
  return (key: string) => {
    const t = clock()
    const h = hits.get(key)
    if (!h || t - h.start >= windowMs) {
      if (hits.size > 10_000) hits.clear()
      hits.set(key, { start: t, n: 1 })
      return true
    }
    return ++h.n <= max
  }
}

/** ":platform/:riotId" with riotId as "Name-TAG"; the tag is everything after the last dash. */
function parsePlayer(slug: string, riotId: string): { platform: Platform; riotId: RiotId } | null {
  const p = platformSlugSchema.safeParse(slug.toLowerCase())
  const i = riotId.lastIndexOf('-')
  const id = riotIdSchema.safeParse({ gameName: riotId.slice(0, i), tagLine: riotId.slice(i + 1) })
  return p.success && i > 0 && id.success ? { platform: platformBySlug[p.data], riotId: id.data } : null
}

/** `me` = "euw/Name-TAG"; undefined when absent, null when malformed. */
function parseMe(me: string | undefined) {
  if (me === undefined) return undefined
  const i = me.indexOf('/')
  return i > 0 ? parsePlayer(me.slice(0, i), me.slice(i + 1)) : null
}

export function createApp(deps: AppDeps) {
  const now = () => deps.now?.() ?? new Date()
  const you = async (me: ReturnType<typeof parseMe>, patch: string | null) =>
    me && patch ? deps.tiers.youRows(me.platform, me.riotId, seasonOf(patch)) : null
  // The desktop app's webview calls the api directly: Tauri prod origin + Vite dev origin only.
  const desktopCors = cors({
    origin: ['http://tauri.localhost', 'http://localhost:1420'],
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Authorization', 'Content-Type'],
  })
  const codes = desktopCodes(() => now().getTime())
  const clock = () => now().getTime()
  /** Desktop Connect: one-time code → the signed-in user, passed to the link-mode start route in the browser. */
  const linkCodes = oneTime<string>(DESKTOP_CODE_MS, clock)
  /** Link-mode OAuth state → the user connecting (server-side: the pending cookie is not signed). */
  const linkStates = oneTime<string>(OAUTH_TTL_SEC * 1000, clock)
  const mergeOffers = oneTime<{ into: string; from: string; provider: AuthProvider }>(MERGE_TOKEN_MS, clock)
  const settingsUrl = (params: Record<string, string>) => {
    const u = new URL('/settings', deps.auth.webUrl)
    u.searchParams.set('section', 'account')
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v)
    return u.toString()
  }
  const cookieOpts = {
    path: '/',
    httpOnly: true,
    secure: deps.auth.secure,
    sameSite: 'Lax' as const,
    ...(deps.auth.cookieDomain && { domain: deps.auth.cookieDomain }),
  }
  /** Bearer only (desktop + web server fns): the browser never holds the token for api calls, so no CSRF surface. */
  const authed: MiddlewareHandler<Env> = async (c, next) => {
    const h = c.req.header('Authorization')
    const sid = h?.startsWith('Bearer ') ? await verifySession(h.slice(7), deps.auth.secret) : null
    const s = sid ? await deps.accounts.useSession(sid) : null
    if (!sid || !s) {
      // shortcut: logs every 401 (no rate limit), remove once the cause is known
      console.warn('auth 401', !h ? 'no-header' : !sid ? 'jwt-invalid' : 'session-missing-or-expired')
      return c.json({ error: 'signed out' }, 401)
    }
    c.set('sid', sid)
    c.set('userId', s.userId)
    await next()
  }
  const provider = (v: string): AuthProvider | null => {
    const p = authProviderSchema.safeParse(v)
    return p.success && deps.auth.providers[p.data] ? p.data : null
  }
  const body = async (c: { req: { json: () => Promise<unknown> } }) => c.req.json().catch(() => undefined)
  /** The browser's own session (link-mode start is a top-level navigation, so the cookie comes along). */
  const cookieUser = async (c: Context) => {
    const t = getCookie(c, SESSION_COOKIE)
    const sid = t ? await verifySession(t, deps.auth.secret) : null
    return sid ? ((await deps.accounts.useSession(sid))?.userId ?? null) : null
  }
  /** Optional Bearer auth for public routes that personalize actions (e.g. Squad viewerRole). */
  const bearerUser = async (c: Context) => {
    const h = c.req.header('Authorization')
    const sid = h?.startsWith('Bearer ') ? await verifySession(h.slice(7), deps.auth.secret) : null
    return sid ? ((await deps.accounts.useSession(sid))?.userId ?? null) : null
  }
  const adminIds = new Set(deps.admin.ids)
  const account = async (userId: string) => deps.accounts.getAccount(userId, adminIds.has(userId))
  /** After `authed`: 404 (not 403) so /admin doesn't reveal itself. */
  const admin: MiddlewareHandler<Env> = async (c, next) =>
    adminIds.has(c.get('userId')) ? next() : c.json({ error: 'not found' }, 404)
  const { store, system, crawler } = deps.admin
  // Public site config, cached 30 s (dropped on every settings change).
  let siteConfig: { at: number; v: SiteConfig } | undefined
  const getSiteConfig = async (): Promise<SiteConfig> => {
    if (siteConfig && now().getTime() - siteConfig.at < 30_000) return siteConfig.v
    const { banner, maintenance, signIns } = await store.getSettings()
    siteConfig = { at: now().getTime(), v: { banner, maintenance, signIns } }
    return siteConfig.v
  }
  /** Ids of admins can't be signed out, unlinked or deleted from the panel; unknown ids are 404. */
  const target = async (c: Context, id: string) => {
    if (adminIds.has(id)) return { res: c.json({ error: 'admin accounts are protected' }, 403) } as const
    const user = await store.getUser(id)
    return user ? ({ user } as const) : ({ res: c.json({ error: 'not found' }, 404) } as const)
  }
  const audit = (c: Context<Env>, a: Omit<AuditInput, 'adminId'>) =>
    store.insertAudit({ adminId: c.get('userId'), ...a })

  const lpByIp = windowLimiter(LP_REPORT_LIMIT.ip, LP_REPORT_LIMIT.windowMs, clock)
  const lpByPlayer = windowLimiter(LP_REPORT_LIMIT.player, LP_REPORT_LIMIT.windowMs, clock)

  const vantageKey = deps.vantage?.key
  const vantageAuth: MiddlewareHandler = vantageKey
    ? bearerAuth({ token: vantageKey })
    : async (c) => c.json({ error: 'VANTAGE_API_KEY not set' }, 503)
  const homepageKey = deps.homepage?.key
  const homepageAuth: MiddlewareHandler = async (c, next) => {
    if (!homepageKey) return c.json({ error: 'HOMEPAGE_API_KEY not set' }, 503)
    const given = c.req.header('x-api-key') ?? c.req.query('apiKey') ?? ''
    if (!(await timingSafeEqual(given, homepageKey))) return c.json({ error: 'unauthorised' }, 401)
    await next()
  }
  return (
    new Hono<Env>()
      .use(desktopCors)
      .get('/auth/providers', (c) =>
        c.json({ providers: authProviderSchema.options.filter((p) => deps.auth.providers[p]) }),
      )
      .get('/auth/:provider/start', async (c) => {
        const p = provider(c.req.param('provider'))
        const client = sessionClientSchema.safeParse(c.req.query('client') ?? 'web')
        if (!p || !client.success) return c.json({ error: 'unknown provider' }, 404)
        const state = randomToken()
        const verifier = randomToken()
        // mode=link (Settings → Connect): the browser's session, or a desktop link code, names the user to connect to.
        const link = c.req.query('mode') === 'link'
        if (link) {
          const code = c.req.query('code')
          const userId = code ? linkCodes.take(code) : await cookieUser(c)
          if (!userId) return c.redirect(settingsUrl({ connectError: '1' }), 302)
          linkStates.put(state, userId)
        }
        const pending = {
          state,
          verifier,
          client: link ? 'web' : client.data,
          return: safeReturn(c.req.query('return')),
          ...(link && { mode: 'link' }),
        }
        // Path '/': behind the proxy the api lives under /api, so '/auth' would never match.
        setCookie(c, OAUTH_COOKIE, JSON.stringify(pending), {
          path: '/',
          httpOnly: true,
          secure: deps.auth.secure,
          sameSite: 'Lax',
          maxAge: OAUTH_TTL_SEC,
        })
        return c.redirect(deps.auth.providers[p]?.url(state, verifier).toString() ?? '/', 302)
      })
      .get('/auth/:provider/callback', async (c) => {
        const p = provider(c.req.param('provider'))
        let pending: { state?: string; verifier?: string; client?: string; return?: string; mode?: string } = {}
        try {
          pending = JSON.parse(getCookie(c, OAUTH_COOKIE) ?? '{}')
        } catch {}
        deleteCookie(c, OAUTH_COOKIE, { path: '/', secure: deps.auth.secure })
        const desktop = pending.client === 'desktop'
        const back = safeReturn(pending.return)
        const fail = () =>
          c.redirect(desktop ? `${DESKTOP_REDIRECT}?error=1` : withFlag(deps.auth.webUrl, back, 'authError'), 302)
        const code = c.req.query('code')
        const client = p && deps.auth.providers[p]
        if (!p || !client || !code || !pending.verifier || !pending.state || c.req.query('state') !== pending.state)
          return pending.mode === 'link' ? c.redirect(settingsUrl({ connectError: '1' }), 302) : fail()
        if (pending.mode === 'link') {
          // Connect to the signed-in user. Sign-in gating doesn't apply: no new user is ever created here.
          const linkUser = linkStates.take(pending.state)
          if (!linkUser) return c.redirect(settingsUrl({ connectError: '1' }), 302)
          try {
            const profile = { provider: p, ...(await client.profile(code, pending.verifier)) }
            const r = await deps.accounts.attachOAuthIdentity(linkUser, profile)
            if (r === 'attached') return c.redirect(settingsUrl({ connected: p }), 302)
            if (r === 'same') return c.redirect(settingsUrl({ connected: 'already' }), 302)
            return c.redirect(
              settingsUrl({ merge: mergeOffers.issue({ into: linkUser, from: r.otherUserId, provider: p }) }),
              302,
            )
          } catch (e) {
            console.error('oauth connect failed', p, e)
            return c.redirect(settingsUrl({ connectError: '1' }), 302)
          }
        }
        let userId: string | null
        try {
          const mode = (await store.getSettings()).signIns
          const profile = { provider: p, ...(await client.profile(code, pending.verifier)) }
          // existing = no new users (upsert returns null for those). closed = admins only: anyone else is turned away
          // before the upsert, so nothing of theirs is written (no name/email refresh, no identity linking).
          const known = mode === 'closed' ? await deps.accounts.findOAuthUser(p, profile.providerUserId) : undefined
          userId =
            known !== undefined && (known === null || !adminIds.has(known))
              ? null
              : await deps.accounts.upsertOAuthUser(profile, mode === 'open')
        } catch (e) {
          console.error('oauth callback failed', p, e)
          return fail()
        }
        if (!userId) {
          return c.redirect(
            desktop
              ? `${DESKTOP_REDIRECT}?error=signins_paused`
              : withFlag(deps.auth.webUrl, back, 'authError', 'signins_paused'),
            302,
          )
        }
        const session = await deps.accounts.createSession(userId, desktop ? 'desktop' : 'web')
        const token = await signSession(session.id, deps.auth.secret)
        if (desktop) return c.redirect(`${DESKTOP_REDIRECT}?code=${codes.issue(token)}`, 302)
        setCookie(c, SESSION_COOKIE, token, { ...cookieOpts, maxAge: SESSION_COOKIE_SEC })
        return c.redirect(withFlag(deps.auth.webUrl, back, 'signedIn', p), 302)
      })
      .post('/auth/desktop/exchange', async (c) => {
        const b = desktopExchangeSchema.safeParse(await body(c))
        const token = b.success ? codes.take(b.data.code) : null
        if (!token) return c.json({ error: 'code expired or used' }, 400)
        return c.json({ token })
      })
      .post('/auth/sign-out', authed, async (c) => {
        await deps.accounts.deleteSession(c.get('sid'))
        deleteCookie(c, SESSION_COOKIE, cookieOpts)
        return c.body(null, 204)
      })
      .get('/me', authed, async (c) => {
        const a = await account(c.get('userId'))
        return a ? c.json(a) : c.json({ error: 'signed out' }, 401)
      })
      .delete('/me', authed, async (c) => {
        await deps.accounts.deleteUser(c.get('userId'))
        deleteCookie(c, SESSION_COOKIE, cookieOpts)
        return c.body(null, 204)
      })
      .get('/me/settings', authed, async (c) => c.json(await deps.accounts.getSettings(c.get('userId'))))
      .patch('/me/settings', authed, async (c) => {
        const b = userSettingsPatchSchema.safeParse(await body(c))
        if (!b.success) return c.json({ error: 'bad settings' }, 400)
        return c.json(await deps.accounts.patchSettings(c.get('userId'), b.data))
      })
      .post('/me/favourites', authed, async (c) => {
        const b = favouriteInputSchema.safeParse(await body(c))
        if (!b.success) return c.json({ error: 'bad favourite' }, 400)
        const r = await deps.accounts.addFavourite(c.get('userId'), b.data)
        if (r === 'self') return c.json({ error: 'own profile' }, 400)
        if (r === 'full') return c.json({ error: 'favourites full' }, 409)
        return c.json((await account(c.get('userId')))?.favourites ?? [], r === 'added' ? 201 : 200)
      })
      .delete('/me/favourites', authed, async (c) => {
        const b = favouriteInputSchema.safeParse(await body(c))
        if (!b.success) return c.json({ error: 'bad favourite' }, 400)
        await deps.accounts.removeFavourite(c.get('userId'), b.data)
        return c.json((await account(c.get('userId')))?.favourites ?? [])
      })
      .put('/me/favourites/order', authed, async (c) => {
        const b = favouriteOrderSchema.safeParse(await body(c))
        if (!b.success) return c.json({ error: 'bad order' }, 400)
        const r = await deps.accounts.setFavouriteOrder(c.get('userId'), b.data)
        if (r === 'mismatch') return c.json({ error: 'order mismatch' }, 400)
        return c.json((await account(c.get('userId')))?.favourites ?? [])
      })
      .get('/me/favourites/presence', authed, async (c) => {
        const targets = [...(await deps.accounts.favouritePuuids(c.get('userId')))]
        const puuids = targets.flatMap(([, p]) => (p ? [p] : []))
        const got = new Map((await deps.presence.get(puuids)).map((p, i) => [puuids[i], p]))
        const out: FavouritePresence = Object.fromEntries(targets.map(([k, p]) => [k, p ? (got.get(p) ?? null) : null]))
        return c.json(out)
      })
      // Desktop heartbeat (SPEC §3.1): only a puuid linked to the caller; Status off = 204 and the key goes.
      .put('/me/presence', authed, async (c) => {
        const b = presenceInputSchema.safeParse(await body(c))
        if (!b.success) return c.json({ error: 'bad presence' }, 400)
        const share = await deps.accounts.linkShareStatus(c.get('userId'), b.data.puuid)
        if (share === null) return c.json({ error: 'not linked' }, 403)
        if (!share) await deps.presence.delete([b.data.puuid])
        else await deps.presence.set(b.data.puuid, { state: b.data.state, since: b.data.since })
        return c.body(null, 204)
      })
      .delete('/me/presence', authed, async (c) => {
        const a = await account(c.get('userId'))
        const puuids = a?.linked.map((l) => l.puuid) ?? []
        await deps.presence.delete(puuids)
        await Promise.all(puuids.map((p) => deps.presence.setChampSelect(p, null)))
        return c.body(null, 204)
      })
      // Desktop champ select sync for the owner's web view (SPEC §3.1); private whatever Status says.
      .put('/me/champ-select', authed, async (c) => {
        const b = champSelectInputSchema.safeParse(await body(c))
        if (!b.success) return c.json({ error: 'bad champ select' }, 400)
        const { puuid, since, detail } = b.data
        if ((await deps.accounts.linkShareStatus(c.get('userId'), puuid)) === null)
          return c.json({ error: 'not linked' }, 403)
        await deps.presence.setChampSelect(puuid, detail && { since, detail })
        return c.body(null, 204)
      })
      .get('/me/champ-select', authed, async (c) => {
        const linked = (await account(c.get('userId')))?.linked ?? []
        const all = await deps.presence.getChampSelect(linked.map((l) => l.puuid))
        const i = all.findIndex((x) => x !== null)
        const [cs, l] = [all[i], linked[i]]
        return c.json(
          (cs && l ? { ...cs, platform: l.platform, riotId: l.riotId } : null) satisfies MyChampSelect | null,
        )
      })
      .post('/me/links', authed, async (c) => {
        const b = linkInputSchema.safeParse(await body(c))
        if (!b.success) return c.json({ error: 'bad link' }, 400)
        return c.json(await deps.accounts.linkRiotAccount(c.get('userId'), b.data))
      })
      .patch('/me/links/:puuid', authed, async (c) => {
        const b = linkPatchSchema.safeParse(await body(c))
        if (!b.success) return c.json({ error: 'bad link' }, 400)
        const ok = await deps.accounts.setPrimaryLink(c.get('userId'), c.req.param('puuid'))
        return ok ? c.json(await account(c.get('userId'))) : c.json({ error: 'not linked' }, 404)
      })
      .delete('/me/links/:puuid', authed, async (c) => {
        const ok = await deps.accounts.unlinkRiotAccount(c.get('userId'), c.req.param('puuid'))
        if (ok) {
          await deps.presence.delete([c.req.param('puuid')])
          await deps.presence.setChampSelect(c.req.param('puuid'), null)
        }
        return ok ? c.json(await account(c.get('userId'))) : c.json({ error: 'not linked' }, 404)
      })
      .patch('/me/links/:puuid/visibility', authed, async (c) => {
        const b = linkVisibilitySchema.safeParse(await body(c))
        if (!b.success) return c.json({ error: 'bad visibility' }, 400)
        const ok = await deps.accounts.setLinkVisibility(c.get('userId'), c.req.param('puuid'), b.data)
        // Status off: gone for favouriters at once, not after the TTL.
        if (ok && b.data.shareStatus === false) await deps.presence.delete([c.req.param('puuid')])
        return ok ? c.json(await account(c.get('userId'))) : c.json({ error: 'not linked' }, 404)
      })
      .put('/me/links/:puuid/customisation', authed, async (c) => {
        const b = profileCustomisationPatchSchema.safeParse(await body(c))
        if (!b.success) return c.json({ error: 'bad customisation' }, 400)
        const bioError = b.data.bio ? checkBio(b.data.bio) : null
        if (bioError) return c.json({ error: bioError }, 400)
        const saved = await deps.accounts.saveCustomisation(c.get('userId'), c.req.param('puuid'), b.data)
        return saved ? c.json(await account(c.get('userId'))) : c.json({ error: 'not linked' }, 404)
      })
      .post('/me/link-code', authed, (c) => c.json({ code: linkCodes.issue(c.get('userId')) }))
      .delete('/me/providers/:provider', authed, async (c) => {
        const p = authProviderSchema.safeParse(c.req.param('provider'))
        if (!p.success) return c.json({ error: 'unknown provider' }, 404)
        const r = await deps.accounts.removeOAuthIdentity(c.get('userId'), p.data)
        if (r === 'last') return c.json({ error: 'only sign-in' }, 409)
        if (r === 'none') return c.json({ error: 'not connected' }, 404)
        return c.json(await account(c.get('userId')))
      })
      .get('/me/merge/:token', authed, async (c) => {
        const offer = mergeOffers.peek(c.req.param('token'))
        if (!offer || offer.into !== c.get('userId')) return c.json({ error: 'merge expired' }, 404)
        if (adminIds.has(offer.from) && !adminIds.has(offer.into)) return c.json({ error: 'protected' }, 403)
        const [current, other] = await Promise.all([
          deps.accounts.mergeSide(offer.into),
          deps.accounts.mergeSide(offer.from),
        ])
        if (!current || !other) return c.json({ error: 'merge expired' }, 404)
        return c.json({ provider: offer.provider, current, other } satisfies MergePreview)
      })
      .post('/me/merge/:token', authed, async (c) => {
        const token = c.req.param('token')
        const offer = mergeOffers.peek(token)
        if (!offer || offer.into !== c.get('userId')) return c.json({ error: 'merge expired' }, 404)
        // An admin account never disappears into a non-admin one.
        if (adminIds.has(offer.from) && !adminIds.has(offer.into)) return c.json({ error: 'protected' }, 403)
        mergeOffers.take(token)
        if (!(await deps.accounts.mergeUsers(offer.into, offer.from))) return c.json({ error: 'merge expired' }, 404)
        return c.json(await account(offer.into))
      })
      .get('/me/squads', authed, async (c) => c.json(await deps.squads.listForUser(c.get('userId'))))
      .post('/me/squads', authed, async (c) => {
        const b = squadInputSchema.safeParse(await body(c))
        if (!b.success) return c.json({ error: 'bad squad' }, 400)
        const nameErr = checkBio(b.data.name)
        if (nameErr) return c.json({ error: nameErr, field: 'name' }, 400)
        const taglineErr = b.data.tagline ? checkBio(b.data.tagline) : null
        if (taglineErr) return c.json({ error: taglineErr, field: 'tagline' }, 400)
        const tagErr = b.data.tag ? checkBio(b.data.tag) : null
        if (tagErr) return c.json({ error: tagErr, field: 'tag' }, 400)
        const r = await deps.squads.create(c.get('userId'), b.data)
        if (r === 'full') return c.json({ error: 'full' }, 409)
        if (r === 'taken') return c.json({ error: 'taken' }, 409)
        if (r === 'bad_slug') return c.json({ error: 'bad name' }, 400)
        return c.json(r.squad, 201)
      })
      .patch('/me/squads/:id', authed, async (c) => {
        const b = squadPatchSchema.safeParse(await body(c))
        if (!b.success) return c.json({ error: 'bad squad' }, 400)
        const nameErr = b.data.name ? checkBio(b.data.name) : null
        if (nameErr) return c.json({ error: nameErr, field: 'name' }, 400)
        const taglineErr = b.data.tagline ? checkBio(b.data.tagline) : null
        if (taglineErr) return c.json({ error: taglineErr, field: 'tagline' }, 400)
        const tagErr = b.data.tag ? checkBio(b.data.tag) : null
        if (tagErr) return c.json({ error: tagErr, field: 'tag' }, 400)
        const r = await deps.squads.update(c.get('userId'), c.req.param('id'), b.data)
        if (r === 'not_found') return c.json({ error: 'not found' }, 404)
        if (r === 'forbidden') return c.json({ error: 'forbidden' }, 403)
        if (r === 'taken') return c.json({ error: 'taken' }, 409)
        if (r === 'bad_slug') return c.json({ error: 'bad name' }, 400)
        return c.json(r.squad)
      })
      .delete('/me/squads/:id', authed, async (c) => {
        const r = await deps.squads.delete(c.get('userId'), c.req.param('id'))
        if (r === 'not_found') return c.json({ error: 'not found' }, 404)
        if (r === 'forbidden') return c.json({ error: 'forbidden' }, 403)
        return c.body(null, 204)
      })
      .delete('/me/squads/:id/membership', authed, async (c) => {
        const r = await deps.squads.leave(c.get('userId'), c.req.param('id'))
        if (r !== 'left') return c.json({ error: 'not found' }, 404)
        return c.body(null, 204)
      })
      .get('/me/squad-suggestions', authed, async (c) => {
        const squadId = c.req.query('squadId') || undefined
        const rawPlatform = c.req.query('platform')
        let platform: Platform | undefined
        if (rawPlatform) {
          const direct = platformSchema.safeParse(rawPlatform)
          if (direct.success) platform = direct.data
          else {
            const slug = platformSlugSchema.safeParse(rawPlatform.toLowerCase())
            if (!slug.success) return c.json({ error: 'bad platform' }, 400)
            platform = platformBySlug[slug.data]
          }
        }
        return c.json(await deps.squads.suggestions(c.get('userId'), { squadId, platform }))
      })
      .get('/health', (c) => c.json({ status: 'ok', service: 'api' } satisfies Health))
      .get('/site-config', async (c) => c.json(await getSiteConfig()))
      .use('/admin/*', authed, admin)
      .get('/admin/overview', async (c) => {
        const [total, newThisWeek, signups, services, queues, series, crawl, releases] = await Promise.all([
          store.countUsers(),
          store.countNewUsers(),
          store.signups(),
          system.services(),
          system.queues(),
          system.healthSeries(),
          crawler.overview(),
          deps.admin.releases().catch((e) => {
            console.error('overview: releases unavailable', e)
            return null
          }),
        ])
        const counted = services.filter((s) => s.status !== 'off')
        const empty = cumulativeSeries([], now())
        const newest = releases?.desktop[0] ?? null
        return c.json({
          users: { total, newThisWeek },
          signups,
          versions: {
            site: deps.admin.version.site,
            deployedAt: deps.admin.version.deployedAt,
            desktop: newest?.version ?? null,
            releasedAt: newest?.date ?? null,
          },
          releaseSeries: {
            site: releases ? cumulativeSeries(releases.site, now()) : empty,
            desktop: releases ? cumulativeSeries(releases.desktop, now()) : empty,
          },
          health: {
            ok: counted.filter((s) => s.status === 'ok').length,
            total: counted.length,
            problems: counted.filter((s) => s.status !== 'ok').map((s) => `${s.name}: ${s.detail}`),
            series,
          },
          queues: queues.map(({ name, waiting, active, failed }) => ({ name, waiting, active, failed })),
          services,
          crawler: crawl,
          newestReleases: releases
            ? [
                ...releases.site.map((r) => ({ ...r, surface: 'site' as const })),
                ...releases.desktop.map((r) => ({ ...r, surface: 'desktop' as const })),
              ]
                .sort((a, b) => b.date.localeCompare(a.date))
                .slice(0, 3)
            : [],
        } satisfies AdminOverview)
      })
      .get('/admin/system', async (c) => {
        const settings = await store.getSettings()
        const [services, queues, throughput, data, lastRuns, sources] = await Promise.all([
          system.services(),
          system.queues(),
          system.throughput(),
          store.dataCounts(),
          system.lastRuns(),
          system.sources(settings),
        ])
        return c.json({ services, queues, throughput, data, lastRuns, sources })
      })
      .get('/admin/crawler', async (c) => c.json(await crawler.stats()))
      .post('/admin/crawler/:platform/:action', async (c) => {
        const platform = platformSchema.safeParse(c.req.param('platform').toUpperCase())
        const action = crawlerActionSchema.safeParse(c.req.param('action'))
        if (!platform.success || !action.success) return c.json({ error: 'unknown platform or action' }, 404)
        let count: number
        try {
          count = await crawler.action(platform.data, action.data)
        } catch (e) {
          if (e instanceof AlreadyQueued || e instanceof PlatformPaused) return c.json({ error: e.message }, 409)
          console.error('admin crawler action failed', e)
          return c.json({ error: 'Redis unavailable' }, 503)
        }
        await audit(c, {
          action: `crawler.${action.data === 'retry-failed' ? 'retry_failed' : action.data}`,
          targetType: 'platform',
          targetId: platform.data,
          targetLabel: platform.data,
          ...(action.data === 'retry-failed' && { details: { count } }),
        })
        return c.json({ count })
      })
      .post('/admin/profiles/:platform/:riotId/full-refresh', async (c) => {
        const who = parsePlayer(c.req.param('platform'), c.req.param('riotId'))
        if (!who) return c.json({ error: 'bad platform or Riot ID' }, 400)
        // No cooldown: op.gg / u.gg ignore a renewal inside their own 2 min window anyway.
        await deps.profiles.enqueue(who.platform, who.riotId, true, 'full')
        const label = `${who.riotId.gameName}#${who.riotId.tagLine}`
        await audit(c, {
          action: 'profile.full_refresh',
          targetType: 'profile',
          targetId: `${who.platform}/${label}`,
          targetLabel: label,
        })
        return c.json({ refresh: 'queued' satisfies RefreshState }, 202)
      })
      .post('/admin/queues/:name/:action', async (c) => {
        const name = adminQueueNameSchema.safeParse(c.req.param('name'))
        const action = c.req.param('action')
        if (!name.success || !['run', 'retry-failed', 'clear-failed'].includes(action))
          return c.json({ error: 'unknown queue or action' }, 404)
        if (action === 'run' && !['builds', 'tiers'].includes(name.data))
          return c.json({ error: `${name.data} can't be run by hand` }, 400)
        const act = action as 'run' | 'retry-failed' | 'clear-failed'
        let count: number
        try {
          count = await system.queueAction(name.data, act)
        } catch (e) {
          if (e instanceof AlreadyQueued) return c.json({ error: e.message }, 409)
          throw e
        }
        await audit(c, {
          action: act === 'run' ? 'queue.run' : act === 'retry-failed' ? 'queue.retry_failed' : 'queue.clear_failed',
          targetType: 'queue',
          targetId: name.data,
          targetLabel: name.data,
          details: { count },
        })
        return c.json({ count })
      })
      .get('/admin/users', async (c) => {
        const q = adminUsersQuerySchema.safeParse(c.req.query())
        if (!q.success) return c.json({ error: 'bad users query' }, 400)
        return c.json(await store.listUsers(q.data))
      })
      .get('/admin/users/:id', async (c) => {
        const u = await store.getUser(c.req.param('id'))
        return u ? c.json(u) : c.json({ error: 'not found' }, 404)
      })
      .post('/admin/users/:id/sign-out', async (c) => {
        const id = c.req.param('id')
        const t = await target(c, id)
        if (t.res) return t.res
        const count = await store.signOutUser(id)
        await audit(c, {
          action: 'user.sign_out',
          targetType: 'user',
          targetId: id,
          targetLabel: t.user.user.displayName,
          details: { count },
        })
        return c.json({ count })
      })
      .delete('/admin/users/:id/sessions/:key', async (c) => {
        const id = c.req.param('id')
        const t = await target(c, id)
        if (t.res) return t.res
        const client = await store.signOutSession(id, c.req.param('key'))
        if (!client) return c.json({ error: 'no such session' }, 404)
        await audit(c, {
          action: 'user.sign_out_session',
          targetType: 'user',
          targetId: id,
          targetLabel: t.user.user.displayName,
          details: { old: client },
        })
        return c.body(null, 204)
      })
      .delete('/admin/users/:id/links/:puuid', async (c) => {
        const id = c.req.param('id')
        const puuid = c.req.param('puuid')
        const t = await target(c, id)
        if (t.res) return t.res
        const link = t.user.links.find((l) => l.puuid === puuid)
        if (!link || !(await deps.accounts.unlinkRiotAccount(id, puuid))) return c.json({ error: 'not linked' }, 404)
        await audit(c, {
          action: 'user.unlink',
          targetType: 'user',
          targetId: id,
          targetLabel: t.user.user.displayName,
          details: { old: `${link.riotId.gameName}#${link.riotId.tagLine}` },
        })
        return c.body(null, 204)
      })
      .post('/admin/users/:id/clear-bio', async (c) => {
        const id = c.req.param('id')
        const t = await target(c, id)
        if (t.res) return t.res
        const bio = await deps.accounts.clearBio(id)
        if (!bio) return c.json({ error: 'no bio' }, 404)
        await audit(c, {
          action: 'user.clear_bio',
          targetType: 'user',
          targetId: id,
          targetLabel: t.user.user.displayName,
          details: { old: bio },
        })
        return c.body(null, 204)
      })
      .delete('/admin/users/:id', async (c) => {
        const id = c.req.param('id')
        const t = await target(c, id)
        if (t.res) return t.res
        await deps.accounts.deleteUser(id)
        await audit(c, {
          action: 'user.delete',
          targetType: 'user',
          targetId: id,
          targetLabel: t.user.user.displayName,
        })
        return c.body(null, 204)
      })
      .get('/admin/settings', async (c) => {
        const settings = await store.getSettings()
        return c.json({ settings, sources: await system.sources(settings) } satisfies AdminSettings)
      })
      .patch('/admin/settings', async (c) => {
        const patch = siteSettingsPatchSchema.safeParse(await body(c))
        if (!patch.success) return c.json({ error: 'bad settings' }, 400)
        const r = await store.patchSettings(patch.data, c.get('userId'), c.req.query('undo') === '1')
        siteConfig = undefined
        return c.json(r.new)
      })
      .get('/admin/sentry', async (c) => {
        const status = sentryStatusSchema.safeParse(c.req.query('status') ?? 'unresolved')
        if (!status.success) return c.json({ error: 'bad status' }, 400)
        c.header('Cache-Control', 'private, no-store')
        try {
          return c.json((await deps.admin.sentry?.(status.data)) ?? null)
        } catch {
          return c.json({ error: 'Sentry unavailable' }, 502)
        }
      })
      .get('/admin/visitors', (c) => c.json({ shareUrl: deps.admin.umamiShareUrl ?? null } satisfies AdminVisitors))
      .get('/admin/releases', async (c) => {
        try {
          return c.json(await deps.admin.releases())
        } catch (e) {
          console.error('admin releases failed', e)
          return c.json({ error: 'GitHub is unreachable' }, 502)
        }
      })
      .get('/admin/audit', async (c) => {
        const q = auditQuerySchema.safeParse(c.req.query())
        if (!q.success) return c.json({ error: 'bad audit query' }, 400)
        return c.json(await store.listAudit(q.data))
      })
      .get('/admin/squads', async (c) => c.json(await deps.squads.adminList(c.req.query('q'))))
      .get('/admin/squads/:id', async (c) => {
        const d = await deps.squads.adminDetail(c.req.param('id'))
        return d ? c.json(d) : c.json({ error: 'not found' }, 404)
      })
      .patch('/admin/squads/:id', async (c) => {
        const id = c.req.param('id')
        const b = adminSquadPatchSchema.safeParse(await body(c))
        if (!b.success) return c.json({ error: 'bad squad patch' }, 400)
        const nameErr = b.data.name ? checkBio(b.data.name) : null
        if (nameErr) return c.json({ error: nameErr, field: 'name' }, 400)
        const r = await deps.squads.adminPatch(id, b.data)
        if (r === 'not_found') return c.json({ error: 'not found' }, 404)
        if (r === 'owner_not_found') return c.json({ error: 'owner not found' }, 404)
        if (r === 'taken') return c.json({ error: 'taken' }, 409)
        if (r === 'bad_slug') return c.json({ error: 'bad name' }, 400)
        if (b.data.name !== undefined && r.oldName !== r.squad.name) {
          await audit(c, {
            action: 'squad.rename',
            targetType: 'squad',
            targetId: id,
            targetLabel: r.squad.name,
            details: { old: r.oldName, new: r.squad.name },
          })
        }
        if (b.data.ownerId !== undefined && r.oldOwnerId !== r.squad.ownerId) {
          await audit(c, {
            action: 'squad.transfer',
            targetType: 'squad',
            targetId: id,
            targetLabel: r.squad.name,
            details: { old: r.oldOwnerName, new: r.newOwnerName },
          })
        }
        return c.json(r.squad)
      })
      .post('/admin/squads/:id/members', async (c) => {
        const id = c.req.param('id')
        const b = adminSquadAddMemberSchema.safeParse(await body(c))
        if (!b.success) return c.json({ error: 'bad member' }, 400)
        const r = await deps.squads.adminAddMember(id, b.data)
        if (r === 'not_found') return c.json({ error: 'not found' }, 404)
        if (r === 'full') return c.json({ error: 'full' }, 409)
        if (r === 'exists') return c.json({ error: 'exists' }, 409)
        await audit(c, {
          action: 'squad.add_member',
          targetType: 'squad',
          targetId: id,
          targetLabel: r.squad.name,
          details: { new: r.memberLabel },
        })
        return c.json(r.squad, 201)
      })
      .delete('/admin/squads/:id/members/:key', async (c) => {
        const id = c.req.param('id')
        const key = c.req.param('key')
        const r = await deps.squads.adminRemoveMember(id, key)
        if (r === 'not_found' || r === 'member_not_found') return c.json({ error: 'not found' }, 404)
        if (r === 'too_few') return c.json({ error: 'too_few' }, 409)
        await audit(c, {
          action: 'squad.remove_member',
          targetType: 'squad',
          targetId: id,
          targetLabel: r.squad.name,
          details: { old: r.memberLabel },
        })
        return c.json(r.squad)
      })
      .delete('/admin/squads/:id', async (c) => {
        const id = c.req.param('id')
        const r = await deps.squads.adminDelete(id)
        if (r === 'not_found') return c.json({ error: 'not found' }, 404)
        await audit(c, {
          action: 'squad.delete',
          targetType: 'squad',
          targetId: id,
          targetLabel: r.name,
          details: { old: r.slug },
        })
        return c.body(null, 204)
      })

      .get('/vantage/ping', vantageAuth, (c) => {
        const commit = deps.vantage?.commit || null
        return c.json({
          ok: true,
          name: 'towerdive',
          version: commit?.slice(0, 7) ?? 'dev',
          env: process.env.NODE_ENV ?? 'development',
          uptime: Math.floor(process.uptime()),
          ts: now().toISOString(),
          commit,
        })
      })
      // gethomepage.dev customapi: maps by index, so only ever append (docs/DEPLOY.md § Homepage).
      .get('/homepage/stats', homepageAuth, async (c) => {
        const [users, newUsers, data, services, queues] = await Promise.all([
          store.countUsers(),
          store.countNewUsers(),
          store.dataCounts(),
          system.services(),
          system.queues(),
        ])
        const counted = services.filter((s) => s.status !== 'off')
        const commit = deps.vantage?.commit || null
        return c.json([
          { label: 'Users', value: users },
          { label: 'New users (7d)', value: newUsers },
          { label: 'Profiles', value: data.profiles },
          { label: 'Matches', value: data.matches },
          { label: 'Services', value: `${counted.filter((s) => s.status === 'ok').length} / ${counted.length}` },
          { label: 'Queued', value: queues.reduce((n, q) => n + q.waiting + q.active, 0) },
          { label: 'Failed jobs', value: queues.reduce((n, q) => n + q.failed, 0) },
          { label: 'Version', value: `v${deps.admin.version.site}` },
          { label: 'Commit', value: commit?.slice(0, 7) ?? '—' },
        ])
      })
      .get('/builds/:championKey', async (c) => {
        const key = championKeySchema.safeParse(Number(c.req.param('championKey')))
        if (!key.success) return c.json({ error: 'bad champion key' }, 400)
        const [builds, patches] = await Promise.all([
          deps.latestMergedBuilds(key.data),
          deps.championPatchStats(key.data),
        ])
        return c.json({ builds, patches })
      })
      .get('/tiers', async (c) => {
        const q = tierQuerySchema.safeParse(c.req.query())
        const me = parseMe(q.data?.me)
        if (!q.success || me === null) return c.json({ error: 'bad tier list filters' }, 400)
        const t = await deps.tiers.get(q.data)
        const rows = await you(me, t.patch)
        return c.json({
          rows: t.rows,
          meta: {
            role: q.data.role,
            bracket: q.data.bracket,
            region: q.data.region,
            patch: t.patch,
            patches: t.patches,
            games: t.games,
            sources: t.sources,
            fetchedAt: t.fetchedAt,
            notFetched: t.rows.length === 0,
            nextRunAt: t.nextRunAt,
          },
          you: rows && youChampions(rows),
        } satisfies TiersResponse)
      })
      .get('/matchups/:championKey', async (c) => {
        const key = championKeySchema.safeParse(Number(c.req.param('championKey')))
        const q = matchupQuerySchema.safeParse(c.req.query())
        const me = parseMe(q.data?.me)
        if (!key.success || !q.success || me === null) return c.json({ error: 'bad matchup filters' }, 400)
        const m = await deps.tiers.matchups(key.data, q.data.role, q.data)
        const rows = await you(me, m.patch)
        const id = m.rows[0]?.championId
        return c.json({
          patch: m.patch,
          rows: m.rows,
          you: rows && (id ? youMatchups(rows, id, q.data.role) : []),
        } satisfies MatchupsResponse)
      })
      .get('/matchups/:a/:b', async (c) => {
        const a = championKeySchema.safeParse(Number(c.req.param('a')))
        const b = championKeySchema.safeParse(Number(c.req.param('b')))
        const q = vsQuerySchema.safeParse(c.req.query())
        const me = parseMe(q.data?.me)
        if (!a.success || !b.success || !q.success || me === null) return c.json({ error: 'bad matchup filters' }, 400)
        const v = await deps.tiers.vs(a.data, b.data, q.data.role, q.data)
        const rows = await you(me, v.patch)
        const m = v.matchup
        return c.json({
          ...v,
          you: rows && m ? youVs(rows, m.championId, m.opponentId, m.role) : rows && { games: 0, wins: 0, matches: [] },
          asOf: now().toISOString(),
        } satisfies VsResponse)
      })
      .get('/stats/items', async (c) => c.json(await deps.itemStats()))
      .get('/stats/runes', async (c) => c.json({ runes: await deps.runeStats() }))
      .get('/stats/items/:item/champions', async (c) => {
        const item = championKeySchema.safeParse(Number(c.req.param('item')))
        const q = itemChampionsQuerySchema.safeParse(c.req.query())
        if (!item.success || !q.success) return c.json({ error: 'bad item or slot' }, 400)
        return c.json({ champions: await deps.itemChampions(item.data, q.data.slot) } satisfies ChampionStatsResponse)
      })
      .get('/stats/runes/:id/champions', async (c) => {
        const id = championKeySchema.safeParse(Number(c.req.param('id')))
        const q = runeChampionsQuerySchema.safeParse(c.req.query())
        if (!id.success || !q.success) return c.json({ error: 'bad rune or shard' }, 400)
        return c.json({ champions: await deps.runeChampions(id.data, q.data.shard) } satisfies ChampionStatsResponse)
      })
      .get('/search/profiles', async (c) => {
        const q = profileSearchQuerySchema.safeParse(c.req.query())
        if (!q.success) return c.json({ error: 'bad platform or query' }, 400)
        return c.json(await deps.searchProfiles(platformBySlug[q.data.platform], q.data.q, 5))
      })
      .get('/profiles/:platform/:riotId', async (c) => {
        const who = parsePlayer(c.req.param('platform'), c.req.param('riotId'))
        if (!who) return c.json({ error: 'bad platform or Riot ID' }, 400)
        const [profile, state] = await Promise.all([
          deps.getProfile(who.platform, who.riotId),
          deps.profiles.status(who.platform, who.riotId),
        ])
        // Refresh on view when missing or stale (rate-limited per profile by STALE_MS + the job id).
        const stale = !profile || now().getTime() - Date.parse(profile.refreshedAt) > STALE_MS
        let refresh = state
        if (stale && state === 'idle') {
          // A first look pages back the full history; a stale one only needs the newest games.
          await deps.profiles.enqueue(who.platform, who.riotId, false, profile ? 'recent' : 'deep')
          refresh = 'queued'
        }
        const owner = profile
          ? await deps.accounts.ownerForPuuid(profile.puuid, { platform: profile.platform, riotId: profile.riotId })
          : null
        return c.json({ profile, refresh, owner } satisfies ProfileResponse)
      })
      .post('/profiles/:platform/:riotId/refresh', async (c) => {
        const who = parsePlayer(c.req.param('platform'), c.req.param('riotId'))
        if (!who) return c.json({ error: 'bad platform or Riot ID' }, 400)
        const profile = await deps.getProfile(who.platform, who.riotId)
        const age = profile ? now().getTime() - Date.parse(profile.refreshedAt) : Infinity
        if (age < UPDATE_COOLDOWN_MS) {
          return c.json({ error: 'updated recently', retryAfterSec: Math.ceil((UPDATE_COOLDOWN_MS - age) / 1000) }, 429)
        }
        await deps.profiles.enqueue(who.platform, who.riotId, true, 'deep')
        return c.json({ refresh: 'queued' satisfies RefreshState }, 202)
      })
      .get('/profiles/:platform/:riotId/vs-champions', async (c) => {
        const who = parsePlayer(c.req.param('platform'), c.req.param('riotId'))
        const q = vsChampionsQuerySchema.safeParse(c.req.query())
        if (!who || !q.success) return c.json({ error: 'bad platform, Riot ID or role' }, 400)
        const rows = await deps.tiers.enemyRows(who.platform, who.riotId)
        return c.json({ rows: rows ? youVsChampions(rows, q.data.role) : [] } satisfies VsChampionsResponse)
      })
      .get('/live/:platform/:riotId', async (c) => {
        const who = parsePlayer(c.req.param('platform'), c.req.param('riotId'))
        if (!who) return c.json({ error: 'bad platform or Riot ID' }, 400)
        const full = c.req.query('full') === '1'
        // Public phase from the player's own desktop (Status on): champ select / loading in, never picks (SPEC §5).
        const puuid = await deps.accounts.statusPuuid(who.platform, who.riotId)
        const p = puuid ? ((await deps.presence.get([puuid]))[0] ?? null) : null
        const client = p?.state === 'champSelect' || p?.state === 'inGame' ? { state: p.state, since: p.since } : null
        const idle = client?.state === 'inGame' ? LIVE_LOADING_CACHE_MS : undefined
        const res = await deps.live.check(who.platform, who.riotId, full, idle)
        return c.json({ ...res, client } satisfies LiveResponse)
      })
      // Desktop end-of-game LP (SPEC §3.2). No auth by design: a report is stored unverified and only reaches a
      // profile after reconcile against Riot data (docs/ARCHITECTURE.md § LP reports).
      .post('/lp-reports', async (c) => {
        const r = lpReportSchema.safeParse(await body(c))
        if (!r.success) return c.json({ error: 'bad lp report' }, 400)
        const age = now().getTime() - r.data.endedAt
        if (age > LP_REPORT_MAX_AGE_MS || age < -5 * 60_000) return c.json({ error: 'game too old' }, 400)
        // Behind nginx: the first X-Forwarded-For hop is the client.
        const ip = c.req.header('X-Forwarded-For')?.split(',')[0]?.trim() || 'unknown'
        const player = `${r.data.platform}:${r.data.gameName}#${r.data.tagLine}`.toLowerCase()
        if (!lpByIp(ip) || !lpByPlayer(player)) return c.json({ error: 'too many reports' }, 429)
        await deps.insertLpReport(r.data)
        return c.body(null, 202)
      })
      .get('/profiles/:platform/:riotId/matches/:matchId', async (c) => {
        const who = parsePlayer(c.req.param('platform'), c.req.param('riotId'))
        if (!who) return c.json({ error: 'bad platform or Riot ID' }, 400)
        const detail = await deps.getMatchDetail(who.platform, who.riotId, c.req.param('matchId'))
        return detail ? c.json(detail) : c.json({ error: 'match not found' }, 404)
      })
      .get('/profiles/:platform/:riotId/squads', async (c) => {
        const who = parsePlayer(c.req.param('platform'), c.req.param('riotId'))
        if (!who) return c.json({ error: 'bad platform or Riot ID' }, 400)
        return c.json(await deps.squads.listForProfile(who.platform, who.riotId))
      })
      .get('/squads/:slug', async (c) => {
        const rawWith = c.req.query('with')
        const rawMin = c.req.query('min')
        const parsedFilters = squadFiltersSchema.safeParse({
          with: rawWith
            ? rawWith
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
            : [],
          exact: c.req.query('exact') === '1' || c.req.query('exact') === 'true',
          min: rawMin ? Number(rawMin) : undefined,
          q: c.req.query('q') || 'ALL',
          season: c.req.query('season') || 'all',
        })
        if (!parsedFilters.success) return c.json({ error: 'bad squad filters' }, 400)

        const hydrated = await deps.squads.getBySlug(c.req.param('slug'))
        if (!hydrated) return c.json({ error: 'not found' }, 404)
        const { squad, memberRefreshedAt } = hydrated

        const [viewerId, rows] = await Promise.all([
          bearerUser(c),
          deps.squads.getMatches(squad.platform, squad.members),
        ])

        let viewerRole: SquadViewerRole = 'visitor'
        if (viewerId) {
          if (viewerId === squad.ownerId) {
            viewerRole = 'owner'
          } else {
            const viewerAcc = await account(viewerId)
            const linked = viewerAcc?.linked ?? []
            const isMember = linked.some((l) =>
              squad.members.some(
                (m) =>
                  (m.puuid && m.puuid === l.puuid) ||
                  (l.platform === squad.platform &&
                    m.riotIdKey === squadRiotIdKey(l.riotId.gameName, l.riotId.tagLine)),
              ),
            )
            if (isMember) viewerRole = 'member'
          }
        }

        // Queue stale member refreshes (> STALE_MS) via the profile queue (one job id per player).
        const currentMs = now().getTime()
        let refreshing = false
        let newestRefreshMs = -Infinity
        await Promise.all(
          squad.members.map(async (m) => {
            const refIso = memberRefreshedAt[m.riotIdKey] ?? null
            const refMs = refIso ? Date.parse(refIso) : Number.NaN
            if (Number.isFinite(refMs) && refMs > newestRefreshMs) newestRefreshMs = refMs
            const riotId = { gameName: m.gameName, tagLine: m.tagLine }
            const state = await deps.profiles.status(squad.platform, riotId)
            const stale = !Number.isFinite(refMs) || currentMs - refMs > STALE_MS
            if (stale && state === 'idle') {
              await deps.profiles.enqueue(squad.platform, riotId, false)
              refreshing = true
            } else if (state === 'queued') {
              refreshing = true
            }
          }),
        )

        const stats = squadStats(squad.members, rows, parsedFilters.data)
        return c.json({
          squad,
          viewerRole,
          lastRefreshedAt: Number.isFinite(newestRefreshMs) ? new Date(newestRefreshMs).toISOString() : null,
          refreshing,
          asOf: now().toISOString(),
          ...stats,
        } satisfies SquadPage)
      })
      .post('/squads/:slug/refresh', async (c) => {
        const hydrated = await deps.squads.getBySlug(c.req.param('slug'))
        if (!hydrated) return c.json({ error: 'not found' }, 404)
        const { squad, memberRefreshedAt } = hydrated
        const currentMs = now().getTime()
        let queued = 0
        let skipped = 0
        await Promise.all(
          squad.members.map(async (m) => {
            const refIso = memberRefreshedAt[m.riotIdKey] ?? null
            const age = refIso ? currentMs - Date.parse(refIso) : Infinity
            if (age < UPDATE_COOLDOWN_MS) {
              skipped++
              return
            }
            await deps.profiles.enqueue(squad.platform, { gameName: m.gameName, tagLine: m.tagLine }, true)
            queued++
          }),
        )
        return c.json({ refreshing: queued > 0, queued, skipped }, 202)
      })
  )
}

// Hono RPC client type for web + desktop.
export type AppType = ReturnType<typeof createApp>
