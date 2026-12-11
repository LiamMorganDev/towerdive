import { seasonOf, type YouRow, youChampions, youMatchups, youVs } from '@towerdive/db'
import {
  type ChampionStatsResponse,
  championKeySchema,
  type Health,
  type ItemSlotStat,
  type ItemStat,
  itemChampionsQuerySchema,
  type LiveResponse,
  type MatchDetail,
  type MatchupRow,
  type MatchupsResponse,
  type MergedBuild,
  matchupQuerySchema,
  type PatchStat,
  type Platform,
  type Profile,
  type ProfileResponse,
  type ProfileSuggestion,
  platformBySlug,
  platformSlugSchema,
  profileSearchQuerySchema,
  type RefreshState,
  type RiotId,
  type Role,
  type RuneStat,
  riotIdSchema,
  runeChampionsQuerySchema,
  type TierBracket,
  type TierRegion,
  type TierRow,
  type TiersResponse,
  tierQuerySchema,
  type VsResponse,
  vsQuerySchema,
} from '@towerdive/shared'
import { Hono } from 'hono'
import { cors } from 'hono/cors'

export type ProfileRefresher = {
  status(platform: Platform, riotId: RiotId): Promise<RefreshState>
  /** No-op while a refresh for this player is already queued or running. */
  enqueue(platform: Platform, riotId: RiotId, renew: boolean): Promise<void>
}

/** Spectator checks via the worker, cached (see live-queue.ts). `full` = the live page's ranks, records, mastery. */
export type LiveChecker = {
  check(platform: Platform, riotId: RiotId, full: boolean): Promise<LiveResponse>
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
  profiles: ProfileRefresher
  live: LiveChecker
  tiers: TierDeps
  now?: () => Date
}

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
}

/** A stored profile older than this refreshes on view. */
export const STALE_MS = 15 * 60_000
/** Update button cooldown per profile (op.gg's own renewal cooldown is 2 min too). */
export const UPDATE_COOLDOWN_MS = 2 * 60_000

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
    allowMethods: ['GET', 'POST', 'OPTIONS'],
  })
  return new Hono()
    .use(desktopCors)
    .get('/health', (c) => c.json({ status: 'ok', service: 'api' } satisfies Health))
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
        await deps.profiles.enqueue(who.platform, who.riotId, false)
        refresh = 'queued'
      }
      return c.json({ profile, refresh } satisfies ProfileResponse)
    })
    .post('/profiles/:platform/:riotId/refresh', async (c) => {
      const who = parsePlayer(c.req.param('platform'), c.req.param('riotId'))
      if (!who) return c.json({ error: 'bad platform or Riot ID' }, 400)
      const profile = await deps.getProfile(who.platform, who.riotId)
      const age = profile ? now().getTime() - Date.parse(profile.refreshedAt) : Infinity
      if (age < UPDATE_COOLDOWN_MS) {
        return c.json({ error: 'updated recently', retryAfterSec: Math.ceil((UPDATE_COOLDOWN_MS - age) / 1000) }, 429)
      }
      await deps.profiles.enqueue(who.platform, who.riotId, true)
      return c.json({ refresh: 'queued' satisfies RefreshState }, 202)
    })
    .get('/live/:platform/:riotId', async (c) => {
      const who = parsePlayer(c.req.param('platform'), c.req.param('riotId'))
      if (!who) return c.json({ error: 'bad platform or Riot ID' }, 400)
      const full = c.req.query('full') === '1'
      return c.json((await deps.live.check(who.platform, who.riotId, full)) satisfies LiveResponse)
    })
    .get('/profiles/:platform/:riotId/matches/:matchId', async (c) => {
      const who = parsePlayer(c.req.param('platform'), c.req.param('riotId'))
      if (!who) return c.json({ error: 'bad platform or Riot ID' }, 400)
      const detail = await deps.getMatchDetail(who.platform, who.riotId, c.req.param('matchId'))
      return detail ? c.json(detail) : c.json({ error: 'match not found' }, 404)
    })
}

// Hono RPC client type for web + desktop.
export type AppType = ReturnType<typeof createApp>
