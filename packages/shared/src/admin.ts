import { z } from 'zod'
import { authProviderSchema, linkedAccountSchema, sessionClientSchema } from './account.ts'
import type { BuildSourceId } from './builds.ts'
import { CRAWLER_CAP_CALLS, RIOT_WINDOW_CALLS, regionalHostSchema } from './crawl.ts'
import { platformSchema, riotIdSchema } from './profile.ts'
import type { ProfileSourceId } from './profile-sources.ts'
import { adminSquadDetailBaseSchema, adminUserSquadSchema } from './squads.ts'

export const sentryStatusSchema = z.enum(['unresolved', 'resolved'])
export type SentryStatus = z.infer<typeof sentryStatusSchema>
export const adminSentrySchema = z
  .object({
    url: z.url({ protocol: /^https$/ }),
    issues: z.array(
      z.object({
        id: z.string(),
        service: z.string(),
        title: z.string(),
        culprit: z.string(),
        count: z.number().int().nonnegative(),
        lastSeen: z.iso.datetime({ offset: true }),
        url: z.url({ protocol: /^https$/ }),
      }),
    ),
  })
  .nullable()
export type AdminSentry = z.infer<typeof adminSentrySchema>

// Admin panel (/admin) contracts. Lockstep with packages/db/src/schema.ts (`site_settings`, `admin_audit`).

const count = z.number().int().min(0)
/** UTC calendar day, "2026-12-12". */
const daySchema = z.iso.date()
const daySeries = z.array(z.object({ date: daySchema, count })).length(30)

// ─── Site settings ───

/**
 * Scraper sites the Settings → Data sources panel toggles: every `BuildSourceId` + `ProfileSourceId` except `riot`
 * (the Riot API isn't a scraper, so it has no switch).
 */
export const scraperSourceIdSchema = z.enum(['ugg', 'opgg', 'blitz', 'lolalytics', 'deeplol', 'xdx'])
export type ScraperSourceId = z.infer<typeof scraperSourceIdSchema>
// Fails to compile when a build/profile source is added without a switch here.
const _allSources: Record<Exclude<BuildSourceId | ProfileSourceId, 'riot'>, ScraperSourceId> = {
  ugg: 'ugg',
  opgg: 'opgg',
  blitz: 'blitz',
  lolalytics: 'lolalytics',
  deeplol: 'deeplol',
  xdx: 'xdx',
}
void _allSources

export const bannerToneSchema = z.enum(['info', 'warn'])
export const signInsModeSchema = z.enum(['open', 'existing', 'closed'])
export type SignInsMode = z.infer<typeof signInsModeSchema>

export const siteBannerSchema = z.object({
  on: z.boolean(),
  text: z.string().trim().max(200),
  tone: bannerToneSchema,
  link: z
    .url({ protocol: /^https?$/ })
    .max(500)
    .optional(),
  /** Text of the link; the UI shows "Read more" when empty. */
  linkLabel: z.string().trim().max(40).optional(),
})
export type SiteBanner = z.infer<typeof siteBannerSchema>

export const siteMaintenanceSchema = z.object({ on: z.boolean(), message: z.string().trim().max(300) })

/** `site_settings.data`: everything an admin sets in Settings. */
export const siteSettingsSchema = z.object({
  banner: siteBannerSchema,
  maintenance: siteMaintenanceSchema,
  /** open = anyone; existing = no new accounts; closed = admins only. */
  signIns: signInsModeSchema,
  /** false = the worker skips that adapter on its next run. */
  sources: z.record(scraperSourceIdSchema, z.boolean()),
})
export type SiteSettings = z.infer<typeof siteSettingsSchema>

/** Settings when no row is stored yet (and the fallback for keys a stored row lacks). */
export const SITE_SETTINGS_DEFAULTS: SiteSettings = {
  banner: { on: false, text: '', tone: 'info' },
  maintenance: { on: false, message: '' },
  signIns: 'open',
  sources: { ugg: true, opgg: true, blitz: true, lolalytics: true, deeplol: true, xdx: true },
}

/** `PATCH /admin/settings` body: one panel's key(s), each replaced whole. */
export const siteSettingsPatchSchema = siteSettingsSchema
  .partial()
  .refine((p) => Object.keys(p).length > 0, 'Nothing to change')
export type SiteSettingsPatch = z.infer<typeof siteSettingsPatchSchema>

/** Public `GET /site-config` (web + desktop): no source switches. */
export const siteConfigSchema = siteSettingsSchema.pick({ banner: true, maintenance: true, signIns: true })
export type SiteConfig = z.infer<typeof siteConfigSchema>

/** `GET /admin/visitors`: the Umami share URL (kept behind the api so only admins can read it); null = not set up. */
export const adminVisitorsSchema = z.object({ shareUrl: z.url().nullable() })
export type AdminVisitors = z.infer<typeof adminVisitorsSchema>

// ─── Audit ───

export const auditActionSchema = z.enum([
  'user.sign_out',
  'user.sign_out_session',
  'user.unlink',
  'user.delete',
  'user.merge',
  'user.clear_bio',
  'settings.banner',
  'settings.maintenance',
  'settings.sign_ins',
  'settings.sources',
  'queue.run',
  'queue.retry_failed',
  'queue.clear_failed',
  'squad.rename',
  'squad.transfer',
  'squad.add_member',
  'squad.remove_member',
  'squad.delete',
  'profile.full_refresh',
  'crawler.pause',
  'crawler.resume',
  'crawler.sync',
  'crawler.retry_failed',
])
export type AuditAction = z.infer<typeof auditActionSchema>
export const auditTargetTypeSchema = z.enum(['user', 'settings', 'queue', 'squad', 'profile', 'platform'])
export type AuditTargetType = z.infer<typeof auditTargetTypeSchema>

/** `admin_audit.details`: old → new for settings, a count for bulk actions, `undo` for an Undo re-save. */
export const auditDetailsSchema = z.object({
  old: z.unknown().optional(),
  new: z.unknown().optional(),
  count: count.optional(),
  undo: z.boolean().optional(),
})
export type AuditDetails = z.infer<typeof auditDetailsSchema>

export const auditRowSchema = z.object({
  id: z.number().int().positive(),
  adminId: z.string(),
  /** null when that admin's user row is gone. */
  adminName: z.string().nullable(),
  action: auditActionSchema,
  targetType: auditTargetTypeSchema,
  /** User id, settings key, queue name, squad id, `PLATFORM/Name#TAG` for a profile or the platform code ("EUW1") for the crawler. */
  targetId: z.string(),
  /** Name at the time (a deleted user keeps it). */
  targetLabel: z.string(),
  details: auditDetailsSchema,
  createdAt: z.iso.datetime(),
})
export type AuditRow = z.infer<typeof auditRowSchema>

/** `GET /admin/audit?before&limit&target`: newest first; `before` = an audit id (exclusive). */
export const auditQuerySchema = z.object({
  before: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  target: z.string().min(1).max(200).optional(),
})
export type AuditQuery = z.infer<typeof auditQuerySchema>

export const auditPageSchema = z.object({
  rows: z.array(auditRowSchema),
  /** Pass as `before` for the next page; null = no more. */
  nextBefore: z.number().int().positive().nullable(),
})
export type AuditPage = z.infer<typeof auditPageSchema>

// ─── Users ───

export const ADMIN_USERS_PAGE_SIZE = 50

/** `GET /admin/users?q&sort&page`. q matches display name, sign-in email or "Name#TAG" (case-insensitive). */
export const adminUsersQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  sort: z.enum(['joined', 'active', 'name', 'links', 'favs', 'sessions']).default('joined'),
  /** Default: asc for name, desc for everything else. */
  dir: z.enum(['asc', 'desc']).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
})
export type AdminUsersQuery = z.infer<typeof adminUsersQuerySchema>

export const adminUserRowSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  avatarUrl: z.url().nullable(),
  isAdmin: z.boolean(),
  providers: z.array(authProviderSchema),
  /** Oldest sign-in's email (null = no provider gave one). */
  email: z.string().nullable(),
  primary: z.object({ riotId: riotIdSchema, platform: platformSchema }).nullable(),
  links: count,
  favourites: count,
  sessions: count,
  createdAt: z.iso.datetime(),
  /** Newest session use; null = no session left. */
  lastActiveAt: z.iso.datetime().nullable(),
})
export type AdminUserRow = z.infer<typeof adminUserRowSchema>

export const adminUsersSchema = z.object({
  /** Matching users (all users when q is empty). */
  total: count,
  /** Users created in the last 7 days (whole site, ignores q). */
  newThisWeek: count,
  rows: z.array(adminUserRowSchema).max(ADMIN_USERS_PAGE_SIZE),
})
export type AdminUsers = z.infer<typeof adminUsersSchema>

/** What deleting the user removes (the delete dialog lists it). */
export const adminUserCountsSchema = z.object({
  sessions: count,
  signIns: count,
  links: count,
  favourites: count,
  hasSettings: z.boolean(),
})
export type AdminUserCounts = z.infer<typeof adminUserCountsSchema>

/** `GET /admin/users/:id`. */
export const adminUserDetailSchema = z.object({
  user: adminUserRowSchema.pick({
    id: true,
    displayName: true,
    avatarUrl: true,
    isAdmin: true,
    createdAt: true,
    lastActiveAt: true,
  }),
  identities: z.array(
    z.object({ provider: authProviderSchema, email: z.string().nullable(), createdAt: z.iso.datetime() }),
  ),
  /** Most recently seen first. */
  links: z.array(linkedAccountSchema),
  /** Most recently seen first. Session ids are never sent: `key` is a hash of one, for signing that session out. */
  sessions: z.array(
    z.object({
      key: z.string(),
      client: sessionClientSchema,
      createdAt: z.iso.datetime(),
      lastSeenAt: z.iso.datetime(),
    }),
  ),
  counts: adminUserCountsSchema,
  /** Their profile bios, " / "-joined ('' = none); admins can clear them all. */
  bio: z.string(),
  /** Squads this user owns or is a member of. */
  squads: z.array(adminUserSquadSchema),
  /** This user's audit rows, newest first (≤ 50). */
  audit: z.array(auditRowSchema),
})
export type AdminUserDetail = z.infer<typeof adminUserDetailSchema>

/** `GET /admin/squads/:id`. */
export const adminSquadDetailSchema = adminSquadDetailBaseSchema.extend({
  audit: z.array(auditRowSchema),
})
export type AdminSquadDetail = z.infer<typeof adminSquadDetailSchema>

// ─── Releases ───

export const releaseSurfaceSchema = z.enum(['site', 'desktop'])
export type ReleaseSurface = z.infer<typeof releaseSurfaceSchema>

/** One GitHub Release (`site-vX.Y.Z` / `desktop-vX.Y.Z`); notes parsed from `- **Lead.** text` bullets. */
export const releaseSchema = z.object({
  tag: z.string(),
  version: z.string(),
  date: z.iso.datetime(),
  url: z.url(),
  bullets: z.array(z.object({ lead: z.string(), text: z.string() })),
  behindTheScenes: z.string().optional(),
})
export type Release = z.infer<typeof releaseSchema>

/** `GET /admin/releases`: 10 newest per surface, newest first. */
export const adminReleasesSchema = z.object({ site: z.array(releaseSchema), desktop: z.array(releaseSchema) })
export type AdminReleases = z.infer<typeof adminReleasesSchema>

// ─── System ───

export const adminQueueNameSchema = z.enum(['builds', 'tiers', 'profiles', 'live'])
export type AdminQueueName = z.infer<typeof adminQueueNameSchema>
export const serviceStatusSchema = z.enum(['ok', 'warn', 'down', 'off'])
export type ServiceStatus = z.infer<typeof serviceStatusSchema>

export const adminServiceSchema = z.object({
  id: z.enum(['api', 'worker', 'postgres', 'redis', 'riot', 'umami']),
  name: z.string(),
  status: serviceStatusSchema,
  /** "Up 3 d 4 h · v0.4.0", "17 · 412 MB". */
  detail: z.string(),
})
export type AdminService = z.infer<typeof adminServiceSchema>

export const adminQueueSchema = z.object({
  name: adminQueueNameSchema,
  waiting: count,
  active: count,
  delayed: count,
  failed: count,
  completed: count,
  /** Next scheduler run; null = on demand. */
  nextRunAt: z.iso.datetime().nullable(),
  /** "Run now" is offered (builds, tiers). */
  canRun: z.boolean(),
})
export type AdminQueue = z.infer<typeof adminQueueSchema>

export const adminSourceStatusSchema = z.object({
  id: scraperSourceIdSchema,
  on: z.boolean(),
  status: z.enum(['ok', 'failing', 'off']),
  /** Oldest first, 7 UTC days ending today. */
  days: z.array(z.object({ date: daySchema, ok: count, failed: count })).length(7),
  lastRunAt: z.iso.datetime().nullable(),
  lastOkAt: z.iso.datetime().nullable(),
})
export type AdminSourceStatus = z.infer<typeof adminSourceStatusSchema>

/** `GET /admin/settings`: the stored settings + each scraper's 7-day run record (Data sources panel). */
export const adminSettingsSchema = z.object({
  settings: siteSettingsSchema,
  sources: z.array(adminSourceStatusSchema),
})
export type AdminSettings = z.infer<typeof adminSettingsSchema>

/** Stored-data figures for System → Data. */
export const adminDataCountsSchema = z.object({
  profiles: count,
  matches: count,
  /** Merged builds on the newest stored patch (patch null = none stored). */
  builds: z.object({ patch: z.string().nullable(), count }),
  tierRows: count,
  dbBytes: count,
})
export type AdminDataCounts = z.infer<typeof adminDataCountsSchema>

/** `GET /admin/system`. */
export const adminSystemSchema = z.object({
  services: z.array(adminServiceSchema),
  queues: z.array(adminQueueSchema),
  /** Oldest first, 24 hourly buckets ending with the current hour (BullMQ metrics). */
  throughput: z.array(z.object({ hour: z.iso.datetime(), completed: count, failed: count })).length(24),
  data: adminDataCountsSchema,
  lastRuns: z.array(z.object({ queue: adminQueueNameSchema, at: z.iso.datetime().nullable() })),
  sources: z.array(adminSourceStatusSchema),
})
export type AdminSystem = z.infer<typeof adminSystemSchema>

// ─── Crawler ───

export const crawlerStatusSchema = z.enum(['ok', 'needs-you', 'paused'])
export type CrawlerStatus = z.infer<typeof crawlerStatusSchema>
export const crawlerActionSchema = z.enum(['pause', 'resume', 'sync', 'retry-failed'])
export type CrawlerAction = z.infer<typeof crawlerActionSchema>

/** One value per sampled ladder tier, in `CRAWL_TIERS` order: Challenger, Grandmaster, Master, Diamond, Emerald. */
const perTier = <T extends z.ZodType>(t: T) => z.tuple([t, t, t, t, t])
const isoOrNull = z.iso.datetime().nullable()

export const adminCrawlerPlatformSchema = z.object({
  code: platformSchema,
  /** "EU West". */
  name: z.string(),
  host: regionalHostSchema,
  /** Matches the crawler stored since 00:00 UTC. */
  today: count,
  /** Crawled matches stored (the kept patches). */
  kept: count,
  /** Players on the platform's latest ladder sync, per tier. */
  pool: perTier(count),
  /** Pool players crawled since 00:00 UTC, per tier. */
  crawledToday: perTier(count),
  /** Oldest last crawl among the tier's crawled players; null = none crawled yet. */
  oldestCrawledAt: perTier(isoOrNull),
  lastSyncAt: isoOrNull,
  /** Next scheduled daily ladder sync (null = Redis down, or not scheduled). */
  nextSyncAt: isoOrNull,
  /** When the automatic retry of a failed ladder sync runs; null = none pending (nothing failed, paused, or Redis down). Sooner than `nextSyncAt`. */
  retryAt: isoOrNull,
  /** Crawl player jobs of this platform; null = Redis down. */
  queue: z.object({ waiting: count, active: count }).nullable(),
  /** Failed jobs "Retry failed" would re-run; null = Redis down. */
  failedJobs: count.nullable(),
  /** Errors in the last 24 h; null = Redis down. */
  errors24h: count.nullable(),
  /** Newest 5 distinct messages, newest first (ids in them are masked as "…"). */
  errors: z.array(z.object({ at: z.iso.datetime(), message: z.string(), count })).max(5),
  paused: z.boolean(),
  status: crawlerStatusSchema,
  /** Why it needs you ("Ladder sync failing (Riot 503)"); null unless status is needs-you. */
  warn: z.string().nullable(),
})
export type AdminCrawlerPlatform = z.infer<typeof adminCrawlerPlatformSchema>

/** Calls Riot saw from us on one host: crawler (low lane) vs on-demand (profiles, live). */
const callsSchema = z.object({ crawler: z.number().min(0), onDemand: z.number().min(0) })

export const adminCrawlerHostSchema = z.object({
  id: regionalHostSchema,
  platforms: z.array(platformSchema),
  /** Calls in the current 2-minute window; null = Redis down. */
  window: callsSchema.nullable(),
  /** 24 hourly points, oldest first, ending with the current hour: calls per 2 minutes, hour average. null = Redis down. */
  series: z
    .array(callsSchema.extend({ hour: z.iso.datetime() }))
    .length(24)
    .nullable(),
})
export type AdminCrawlerHost = z.infer<typeof adminCrawlerHostSchema>

/** Games / pairings the crawler is primary for out of those the merged tier list has, for one tier-list region. */
const coverageSchema = z.tuple([count, count])
export const adminCrawlerCoverageSchema = z.object({
  region: z.enum(['GLOBAL', 'EUW', 'EUNE', 'KR', 'NA']),
  /** [primary, total] champion + role rows with 200+ crawled games (Emerald+). */
  builds: coverageSchema,
  /** [primary, total] champion vs opponent + role pairings with 200+ crawled games. */
  matchups: coverageSchema,
})

/** `GET /admin/crawler`. */
export const adminCrawlerSchema = z.object({
  meta: z.object({
    platforms: count,
    /** Newest crawled patches kept (up to 2), newest first. */
    patches: z.array(z.string()).max(2),
    /** Newest patch of the tier list (what coverage counts); null = none stored. */
    currentPatch: z.string().nullable(),
    /** Crawler cap per window out of the window's total: 70 of 100 calls per 2 min. */
    cap: z.object({
      crawler: z.literal(CRAWLER_CAP_CALLS),
      total: z.literal(RIOT_WINDOW_CALLS),
      windowSec: z.literal(120),
    }),
    redisOk: z.boolean(),
    /** Set while nothing has been synced yet (the empty state): the earliest scheduled first sync. */
    firstSync: z.object({ at: z.iso.datetime(), platform: platformSchema }).nullable(),
  }),
  platforms: z.array(adminCrawlerPlatformSchema),
  hosts: z.array(adminCrawlerHostSchema),
  coverage: z.array(adminCrawlerCoverageSchema).length(5),
})
export type AdminCrawler = z.infer<typeof adminCrawlerSchema>

/** The Overview tile. `needsYou` = platforms with status needs-you, `needsYouCode` the first of them. */
export const adminCrawlerOverviewSchema = z.object({
  today: count,
  platforms: count,
  ok: count,
  needsYou: count,
  needsYouCode: platformSchema.nullable(),
  paused: count,
  /** Matches crawled per UTC day, oldest first, ending today. */
  perDay: daySeries,
})
export type AdminCrawlerOverview = z.infer<typeof adminCrawlerOverviewSchema>

// ─── Overview ───

/** `GET /admin/overview`. Day series are 30 UTC days, oldest first, ending today. */
export const adminOverviewSchema = z.object({
  users: z.object({ total: count, newThisWeek: count }),
  signups: daySeries,
  versions: z.object({
    site: z.string(),
    /** api process start. */
    deployedAt: z.iso.datetime(),
    /** Newest `desktop-v*` release; null when GitHub couldn't be read. */
    desktop: z.string().nullable(),
    releasedAt: z.iso.datetime().nullable(),
  }),
  /** Cumulative release count per day (sparklines). */
  releaseSeries: z.object({ site: daySeries, desktop: daySeries }),
  health: z.object({
    ok: count,
    total: count,
    /** One line per service not OK ("Riot key not set"). */
    problems: z.array(z.string()),
    /** Daily minimum of "services OK" snapshots; null = no snapshot that day. */
    series: z.array(z.object({ date: daySchema, min: count.nullable() })).length(30),
  }),
  queues: z.array(adminQueueSchema.pick({ name: true, waiting: true, active: true, failed: true })),
  /** Same list as `GET /admin/system` services, so the Health panel needs one request per poll. */
  services: z.array(adminServiceSchema),
  /** Newest 3 across both surfaces. */
  newestReleases: z.array(releaseSchema.extend({ surface: releaseSurfaceSchema })).max(3),
  crawler: adminCrawlerOverviewSchema,
})
export type AdminOverview = z.infer<typeof adminOverviewSchema>

// ─── Redis keys the worker writes and the api reads ───

/** JSON `{ startedAt }`, refreshed every few seconds with a short TTL: gone = worker down. */
export const WORKER_HEARTBEAT_KEY = 'td:worker:heartbeat'
/** List of `"<epoch ms>:<services ok>"`, newest first, capped at 30 days of 5-minute snapshots. */
export const HEALTH_SNAPSHOTS_KEY = 'td:health:snapshots'
export const HEALTH_SNAPSHOT_EVERY_MS = 5 * 60_000
export const HEALTH_SNAPSHOT_KEEP = (30 * 24 * 60 * 60_000) / HEALTH_SNAPSHOT_EVERY_MS
/** Per-host counts of Riot calls by lane: a sorted set per host, score = bucket start (epoch ms), member `"<ms>:<crawler>:<onDemand>"`. 24 h of 5-minute buckets. */
export const riotCallsKey = (host: string) => `td:riot:calls:${host}`
export const RIOT_CALLS_EVERY_MS = 5 * 60_000
export const RIOT_CALLS_KEEP_MS = 24 * 60 * 60_000
/** JSON `{ [host]: { crawler, onDemand } }`: calls in the last 2 minutes, refreshed every few seconds with a short TTL. */
export const RIOT_WINDOW_KEY = 'td:riot:window'
export const RIOT_WINDOW_EVERY_MS = 5_000
/** List of JSON `{ at, message }` per platform, newest first (the crawler's errors; entries older than 24 h are ignored). */
export const crawlErrorsKey = (platform: string) => `td:crawl:errors:${platform}`
export const CRAWL_ERRORS_KEEP = 500
/** JSON `{ at, message }` of the newest failed ladder sync of a platform (25 h TTL): what "needs you" reads, immune to other jobs crowding the failed-job list. */
export const crawlLadderErrorKey = (platform: string) => `td:crawl:ladder-error:${platform}`
/** Hash per scraper per UTC day: `ok`, `failed` counts, `lastRunAt`, `lastOkAt` (ISO). 8-day TTL. */
export const sourceRunsKey = (id: ScraperSourceId, day: string) => `td:source:${id}:${day}`
export const SOURCE_RUNS_TTL_SEC = 8 * 86_400
