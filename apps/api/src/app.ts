import {
  championKeySchema,
  type Health,
  type ItemSlotStat,
  type ItemStat,
  type MatchDetail,
  type MergedBuild,
  type PatchStat,
  type Platform,
  type Profile,
  type ProfileResponse,
  platformBySlug,
  platformSlugSchema,
  type RefreshState,
  type RiotId,
  type RuneStat,
  riotIdSchema,
} from '@towerdive/shared'
import { Hono } from 'hono'

export type ProfileRefresher = {
  status(platform: Platform, riotId: RiotId): Promise<RefreshState>
  /** No-op while a refresh for this player is already queued or running. */
  enqueue(platform: Platform, riotId: RiotId, renew: boolean): Promise<void>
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
  getProfile: (platform: Platform, riotId: RiotId) => Promise<Profile | null>
  getMatchDetail: (platform: Platform, riotId: RiotId, matchId: string) => Promise<MatchDetail | null>
  profiles: ProfileRefresher
  now?: () => Date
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

export function createApp(deps: AppDeps) {
  const now = () => deps.now?.() ?? new Date()
  return new Hono()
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
    .get('/stats/items', async (c) => c.json(await deps.itemStats()))
    .get('/stats/runes', async (c) => c.json({ runes: await deps.runeStats() }))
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
    .get('/profiles/:platform/:riotId/matches/:matchId', async (c) => {
      const who = parsePlayer(c.req.param('platform'), c.req.param('riotId'))
      if (!who) return c.json({ error: 'bad platform or Riot ID' }, 400)
      const detail = await deps.getMatchDetail(who.platform, who.riotId, c.req.param('matchId'))
      return detail ? c.json(detail) : c.json({ error: 'match not found' }, 404)
    })
}

// Hono RPC client type for web + desktop.
export type AppType = ReturnType<typeof createApp>
