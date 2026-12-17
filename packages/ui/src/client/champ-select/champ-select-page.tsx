import {
  DEFAULT_BRACKET,
  DEFAULT_REGION,
  type MatchupRow,
  type MergedBuild,
  type MyChampSelect,
  type Role,
  resolveBuildVariants,
  type TierRow,
  type VsChampionRow,
  type YouChampion,
  type YouMatchup,
} from '@towerdive/shared'
import { MotionConfig, motion } from 'motion/react'
import { type ReactNode, use, useEffect, useId, useState } from 'react'
import {
  type ChampionStatic,
  ItemOptionCard,
  itemOptions,
  itemPath,
  projectVariant,
  RunesBody,
  useArt,
  Wr,
} from '../../champion/champion-page.tsx'
import { Button } from '../../components/button.tsx'
import { CenteredMessage } from '../../components/centered-message.tsx'
import { Icon } from '../../components/icon.tsx'
import { Panel } from '../../components/panel.tsx'
import { ChampionIcon } from '../../components/riot-art.tsx'
import { Skeleton } from '../../components/skeleton.tsx'
import { showToast } from '../../components/toast.tsx'
import { roleLabel } from '../../lib/format.ts'
import { cn } from '../../lib/utils.ts'
import { TopNav } from '../../profile/nav.tsx'
import { AppLink, BRACKET_LABEL, champHref, type Navigate, REGION_LABEL, TierChip, vsHref } from '../../tiers/parts.tsx'
import { POSITION_ROLE, pickBuild, toLcuBuild } from '../import-map.ts'
import { useRunesImport } from '../import-ui.tsx'
import { type ChampSelectLive, useDesktopNav } from '../lcu-status.tsx'
import { type CompChampion, compAxes, stageOf } from './model.ts'
import { CompBand, NUM, PhaseStepper, Rec, RoleSelect, Slot, TeamPanel } from './parts.tsx'
import { guessRoles, mainRole, OFF_ROLE_SHARE, offRole, roleShares } from './roles.ts'
import { suggestBans, suggestPicks, topCounters } from './suggest.ts'

/** A Data Dragon champion as the companion needs it. */
export type CsChampion = CompChampion & { id: string; name: string }

/** What the desktop gives the page: the api calls, already bound to "me" (the League client account). */
export type ChampSelectApi = {
  /** Tier rows, every role, default scope; `you` = your record per champion × role. */
  tiers: () => Promise<{ rows: TierRow[]; you: YouChampion[] | null }>
  /** One champion's lane matchups in a role; `you` = your record as it vs each opponent. */
  matchups: (key: number, role: Role) => Promise<{ rows: MatchupRow[]; you: YouMatchup[] | null }>
  vsChampions: (role: Role) => Promise<VsChampionRow[]>
  championPage: (id: string) => Promise<{ data: ChampionStatic; builds: MergedBuild[] } | null>
  /** Queues a refresh of your profile; resolves when it has landed (or there was nothing to do). */
  refreshMe: () => Promise<void>
}

export type ChampSelectPageProps = {
  /** Null when the client has no account / region yet. */
  api: ChampSelectApi | null
  champions: CsChampion[] | null
  onNavigate: Navigate
  onBack: () => void
  /**
   * Web: your champ select as your desktop app synced it (owner-only), shown read-only: no hovers, no import. `live`
   * null = not in champ select, undefined = still loading. Absent on desktop, which reads the League client.
   */
  web?: { live: MyChampSelect | null | undefined } | undefined
}

/** A synced champ select as the companion reads it; it can't act on the client. */
const readOnlyLive = (cs: MyChampSelect): ChampSelectLive => ({
  detail: cs.detail,
  pickable: null,
  bannable: null,
  ready: true,
  hover: () => Promise.reject(new Error('read-only')),
})

/* ── Loading: one promise per key for the app session (matchups per champion × role), failures retried ── */

const cache = new Map<string, Promise<unknown>>()
function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  let p = cache.get(key) as Promise<T> | undefined
  if (!p) {
    p = load()
    cache.set(key, p)
    p.catch(() => cache.delete(key))
  }
  return p
}

type Q<T> = { data: T | undefined; error: boolean; retry: () => void }
/** `keep`: hold the last answer while a new key loads (your games re-read after the refresh: no jump). */
function useQuery<T>(key: string | null, load: () => Promise<T>, keep = false): Q<T> {
  const [s, setS] = useState<{ key: string | null; data: T | undefined; error: boolean }>({
    key: null,
    data: undefined,
    error: false,
  })
  const [n, setN] = useState(0)
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key names the load
  useEffect(() => {
    if (!key) return
    let live = true
    cached(key, load).then(
      (data) => live && setS({ key, data, error: false }),
      () => live && setS((p) => ({ key, data: keep ? p.data : undefined, error: true })),
    )
    return () => {
      live = false
    }
  }, [key, n])
  const fresh = s.key === key
  return {
    data: fresh || keep ? s.data : undefined,
    error: fresh && s.error,
    retry: () => {
      if (key) cache.delete(key)
      setN((x) => x + 1)
    },
  }
}

/* ── Copy (decision 15: duo partner, never mocking) ── */

const COPY = {
  nobuild: 'No towerdive build for this one yet. Your client page stays as it is.',
  down: 'Stats are napping. Your client is untouched.',
  noEnemy: 'No enemy picks yet. They show as they lock.',
  noScout: 'Counters show as enemies lock.',
  noLane: (role: Role) => `Their ${roleLabel[role].toLowerCase()} isn't out yet. Counters land when they lock.`,
  lane: (opp: string, r: { games: number; wins: number } | null | undefined) => {
    if (!r?.games) return `${opp}'s your lane. No games into this one yet, so it's all fresh.`
    const rec = `${r.wins}–${r.games - r.wins}`
    return r.wins * 2 < r.games
      ? `${opp}'s your lane. You're ${rec} in this one, so play for the 6.`
      : `${opp}'s your lane. You're ${rec} in this one. Play your game.`
  },
}

const wr = (r: { wins: number; games: number }) => (r.games ? r.wins / r.games : 0)
const pct = (v: number) => `${(v * 100).toFixed(1)}%`
const signed = (v: number | null | undefined) =>
  v === null || v === undefined ? '–' : `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v))}`
const SCOPE = `${REGION_LABEL[DEFAULT_REGION]} · ${BRACKET_LABEL[DEFAULT_BRACKET]}`

/** Rows slide in from their side when a champion locks (decision 14); off under reduced motion. */
function Lock({
  side,
  slide,
  children,
  className,
}: {
  side: 'ally' | 'enemy'
  slide: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <motion.div
      className={className}
      initial={slide ? { x: side === 'ally' ? -24 : 24, opacity: 0 } : false}
      animate={{ x: 0, opacity: 1 }}
      transition={{ duration: 0.3, ease: [0.2, 0.8, 0.2, 1] }}
    >
      {children}
    </motion.div>
  )
}

/**
 * Desktop `/champ-select` (SPEC §3.2 Champ select companion, approved mock 2026-12-14): duel hero, lane panel, your team
 * | action zone | enemy team + scout, phase-led modules, team comp. Reads only your own client session.
 */
export function ChampSelectPage(props: ChampSelectPageProps) {
  return (
    <div className="min-h-dvh">
      <TopNav onNavigate={props.onNavigate} champSelectPage />
      <ChampSelectBody {...props} />
    </div>
  )
}

function ChampSelectBody({ api, champions, onNavigate, onBack, web }: ChampSelectPageProps) {
  const desktop = useDesktopNav()
  if (web && web.live === undefined) return <main className="min-h-[60vh]" />
  const live = web ? web.live && readOnlyLive(web.live) : (desktop?.nav.champSelect ?? null)
  if (!live || (!desktop && !web)) {
    const error = !web && desktop?.view.kind === 'error'
    return (
      <main className="grid min-h-[60vh] place-items-center px-4 py-10">
        <CenteredMessage
          heading="h1"
          title={error ? "Can't read the League client" : 'Not in champ select'}
          body={
            error
              ? 'towerdive lost the client mid-select. Your picks in League are untouched.'
              : web
                ? 'This page fills in by itself while your towerdive desktop app is open in champ select.'
                : 'This page fills in by itself when your next champ select starts.'
          }
        >
          <div className="flex justify-center gap-2">
            {error && <Button onClick={desktop?.nav.reconnect}>Reconnect</Button>}
            <Button variant="outline" onClick={onBack}>
              Back
            </Button>
          </div>
        </CenteredMessage>
      </main>
    )
  }
  if (!api)
    return (
      <main className="grid min-h-[60vh] place-items-center px-4 py-10">
        <CenteredMessage
          heading="h1"
          title="Reading your League account"
          body="The companion fills in as soon as the client says who you are. Your picks in League are untouched."
        />
      </main>
    )
  return (
    <MotionConfig reducedMotion="user">
      <Companion
        live={live}
        api={api}
        champions={champions}
        owned={desktop?.nav.owned ?? null}
        readOnly={!!web}
        onNavigate={onNavigate}
      />
    </MotionConfig>
  )
}

function Companion({
  live,
  api,
  champions,
  owned,
  readOnly,
  onNavigate,
}: {
  live: ChampSelectLive
  api: ChampSelectApi | null
  champions: CsChampion[] | null
  owned: Set<number> | null
  /** Web copy: shows everything, acts on nothing. */
  readOnly: boolean
  onNavigate: Navigate
}) {
  const d = live.detail
  const stage = stageOf(d)
  const myRole = (d.assignedPosition && POSITION_ROLE[d.assignedPosition]) || null
  const draft = !!myRole
  const byKey = new Map(champions?.map((c) => [c.key, c]))
  const byId = new Map(champions?.map((c) => [c.id, c]))
  const champ = (k: number | null | undefined) => (k ? byKey.get(k) : undefined)
  const myKey = d.championId ?? (d.pickAction?.championId || null) ?? d.pickIntentChampionId
  const me = champ(myKey)
  const hovering = !!me && !d.locked

  // ─── Your games: queue a refresh at champ select start, re-read personal values once it lands ───
  const nonce = useId()
  const [gen, setGen] = useState(0)
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per champ select (page mount)
  useEffect(() => {
    if (!api) return
    let live = true
    api.refreshMe().finally(() => live && setGen(1))
    return () => {
      live = false
    }
  }, [!!api])
  const mine = `${nonce}:${gen}`
  const personalLoading = gen === 0

  const tiers = useQuery(api && `tiers:${mine}`, () => (api as ChampSelectApi).tiers(), true)
  const rows = tiers.data?.rows ?? []
  const shares = roleShares(rows)
  const down = tiers.error && !tiers.data
  const tierOf = (key: number, role: Role | null) =>
    role ? rows.find((r) => r.championKey === key && r.role === role) : undefined

  // ─── Enemies + their roles (best fit, your dropdown wins) ───
  const [fixed, setFixed] = useState<ReadonlyMap<number, Role>>(new Map())
  const enemyKeys = d.enemies.flatMap((e) => (e.championId ? [e.championId] : []))
  const roles = guessRoles(enemyKeys, shares, fixed)
  const roleOf = (k: number): Role => roles.get(k) ?? mainRole(shares, k) ?? 'TOP'
  const laneKey = draft ? enemyKeys.find((k) => roleOf(k) === myRole) : undefined
  const lane = champ(laneKey)

  const enemyMu = useQuery(
    api && enemyKeys.length ? `emu:${enemyKeys.map((k) => `${k}${roleOf(k)}`).join(',')}` : null,
    () =>
      Promise.all(
        enemyKeys.map((k) =>
          cached(`mu:${k}:${roleOf(k)}`, () => (api as ChampSelectApi).matchups(k, roleOf(k))).then(
            (r) => r.rows,
            () => [] as MatchupRow[],
          ),
        ),
      ),
  )
  const enemyRows = (k: number) => enemyMu.data?.[enemyKeys.indexOf(k)] ?? []

  const myMu = useQuery(
    api && myKey && myRole ? `mymu:${myKey}:${myRole}:${mine}` : null,
    () => (api as ChampSelectApi).matchups(myKey as number, myRole as Role),
    true,
  )
  const vs = useQuery(
    api && myRole ? `vs:${myRole}:${mine}` : api ? `vs:any:${mine}` : null,
    () => (api as ChampSelectApi).vsChampions(myRole ?? 'MIDDLE'),
    true,
  )
  const vsOf = (id: string | undefined) => vs.data?.find((v) => v.opponentId === id)
  const vsFailed = vs.error && !vs.data

  const laneRow = lane && myMu.data?.rows.find((r) => r.opponentKey === lane.key)
  const laneYou = lane && myMu.data?.you?.find((y) => y.opponentId === lane.id)

  // ─── Suggestions ───
  const allyKeys = new Set(
    d.allies.filter((a) => a.cellId !== d.localPlayerCellId).flatMap((a) => (a.championId ? [a.championId] : [])),
  )
  const allyHover = new Set(
    d.allies
      .filter((a) => a.cellId !== d.localPlayerCellId)
      .flatMap((a) => [a.championId, a.pickIntentChampionId].filter((x): x is number => !!x)),
  )
  const banned = new Set(d.bans)
  const pickable = live.pickable ?? owned
  // Real players of the role only: a champion with a sliver of its games here rides a tiny, skewed sample.
  const roleTiers = myRole
    ? rows.filter((r) => r.role === myRole && (shares.get(r.championKey)?.[myRole] ?? 0) >= OFF_ROLE_SHARE)
    : []
  const champLite = (id: string) => byId.get(id)
  const picks = myRole
    ? suggestPicks({
        role: myRole,
        tiers: roleTiers,
        enemies: enemyKeys.map((k) => ({
          key: k,
          id: champ(k)?.id ?? '',
          name: champ(k)?.name ?? '',
          lane: k === laneKey,
          rows: enemyRows(k),
        })),
        you: personalLoading ? null : (tiers.data?.you ?? null),
        excluded: new Set(
          [...banned, ...allyKeys, ...enemyKeys].concat(
            pickable ? (champions ?? []).filter((c) => !pickable.has(c.key)).map((c) => c.key) : [],
          ),
        ),
        champ: champLite,
      })
    : []
  const bans = myRole
    ? suggestBans({
        role: myRole,
        vs: personalLoading ? null : (vs.data ?? null),
        tiers: roleTiers,
        excluded: new Set(
          [...banned, ...allyHover, ...enemyKeys, ...(myKey ? [myKey] : [])].concat(
            live.bannable ? (champions ?? []).filter((c) => !live.bannable?.has(c.key)).map((c) => c.key) : [],
          ),
        ),
        champ: champLite,
      })
    : []

  async function hover(kind: 'pick' | 'ban', key: number) {
    const action = kind === 'pick' ? d.pickAction : d.banAction
    const c = champ(key)
    if (!action || !c) return
    try {
      await live.hover(action.id, key)
      showToast({
        id: 'auto-hover',
        title: kind === 'ban' ? `Hovering ban: ${c.name}` : `Hovering ${c.name}`,
        meta: 'Hover never locks · lock in from the client',
        leading: <ChampionIcon championId={c.id} name={c.name} size={36} />,
      })
    } catch {
      showToast({
        id: 'auto-hover',
        tone: 'error',
        title: "League didn't take that hover",
        meta: 'Try it in the client',
      })
    }
  }
  const pickBlock = !d.pickAction || d.pickAction.completed ? 'You already locked in' : null
  const banBlock = !d.banAction?.isInProgress ? 'Not your ban turn' : null

  // ─── Team comp ───
  const allyChamps = d.allies.flatMap((a) => {
    const c = champ(a.cellId === d.localPlayerCellId ? myKey : (a.championId ?? a.pickIntentChampionId))
    return c ? [c] : []
  })
  const enemyChamps = enemyKeys.flatMap((k) => (champ(k) ? [champ(k) as CsChampion] : []))

  // Rows that were on screen at mount don't slide; ones that lock later do.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])

  const modules: ('ban' | 'picks' | 'build')[] = !draft
    ? ['build']
    : stage === 'plan' || stage === 'ban'
      ? ['ban', 'picks']
      : stage === 'pick'
        ? ['picks', 'build']
        : ['build']

  const retryAll = () => {
    tiers.retry()
    enemyMu.retry()
    myMu.retry()
  }
  const downLine = (
    <div className="flex flex-wrap items-center gap-2">
      <p className="m-0 text-fg-sub">{COPY.down}</p>
      <Button variant="outline" size="sm" onClick={retryAll}>
        Retry
      </Button>
    </div>
  )

  // ─── Pieces ───
  const allyRows = [...d.allies]
    .sort((a, b) => a.cellId - b.cellId)
    .map((a) => {
      const you = a.cellId === d.localPlayerCellId
      const key = you ? myKey : (a.championId ?? a.pickIntentChampionId)
      const c = champ(key)
      const locked = you ? d.locked : a.locked
      const status = locked ? 'Locked' : (you ? hovering : !!a.championId) ? 'Hovering' : c ? 'Intent' : 'Picking'
      const role = (a.assignedPosition && POSITION_ROLE[a.assignedPosition]) || null
      const t = c ? tierOf(c.key, role) : undefined
      const off = c && role ? offRole(shares, c.key, role) : null
      return (
        <Lock
          key={`${a.cellId}:${key}:${locked}`}
          side="ally"
          slide={mounted && locked}
          className={cn(
            'flex items-center gap-2.5 py-[7px] not-last:seam-b',
            you && 'rounded-fc bg-[color-mix(in_oklab,var(--color-accent)_10%,transparent)] px-1.5',
          )}
        >
          <Slot champ={c} size={32} dim={!locked} link={c && { href: champHref(c.id, role), onNavigate }} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 font-semibold">
              <span className="truncate">{c?.name ?? 'Not picked yet'}</span>
              {you && <span className="rounded-[3px] bg-accent px-1.5 label-caps text-11 text-accent-ink">You</span>}
            </div>
            <div className="flex flex-wrap items-center gap-x-1 text-12 text-fg-faint">
              <span>{[role && roleLabel[role], status].filter(Boolean).join(' · ')}</span>
              {off && (
                <span className="rounded-[3px] bg-warn/10 px-1.5 label-caps text-11 text-warn">
                  Off-role · mostly {roleLabel[off.mostly]} ({Math.round(off.share * 100)}%)
                </span>
              )}
            </div>
          </div>
          {c && role && (
            <span className="flex shrink-0 items-center gap-1.5">
              {t ? (
                <>
                  <TierChip tier={t.tier} />
                  <span className={NUM}>{pct(wr(t))}</span>
                </>
              ) : tiers.data || down ? null : (
                <Skeleton className="h-2.5 w-14" />
              )}
            </span>
          )}
        </Lock>
      )
    })

  const enemyList = enemyKeys.map((k) => {
    const c = champ(k) as CsChampion | undefined
    const v = vsOf(c?.id)
    return (
      <Lock key={k} side="enemy" slide={mounted} className="flex items-center gap-2.5 py-[7px] not-last:seam-b">
        <Slot champ={c} size={32} link={c && { href: champHref(c.id, roleOf(k)), onNavigate }} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{c?.name ?? `Champion ${k}`}</div>
          {draft && c && (
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
              <RoleSelect name={c.name} role={roleOf(k)} onRole={(r) => setFixed((m) => new Map(m).set(k, r))} />
              {k === laneKey && (
                <span className="rounded-[3px] bg-accent px-1.5 label-caps text-11 text-accent-ink">Your lane</span>
              )}
            </div>
          )}
        </div>
        <span className="flex shrink-0 items-center gap-1 text-12 text-fg-faint">
          {(personalLoading || !!v?.games || vsFailed) && 'You'}{' '}
          <Rec r={v} loading={personalLoading} failed={vsFailed} />
        </span>
      </Lock>
    )
  })

  const scout = (
    <Panel title={enemyKeys.length ? 'Scout · their picks' : 'Scout'} aside={enemyKeys.length ? SCOPE : undefined}>
      <div className="px-3.5 py-1.5">
        {!enemyKeys.length ? (
          <p className="my-2 text-fg-faint">{COPY.noScout}</p>
        ) : down ? (
          <div className="py-2">{downLine}</div>
        ) : (
          enemyKeys.map((k) => {
            const c = champ(k)
            const v = vsOf(c?.id)
            const counters = topCounters(enemyRows(k))
            return (
              <div key={k} className="flex items-start gap-2.5 py-[7px] not-last:seam-b">
                <Slot champ={c} size={32} link={c && { href: champHref(c.id, roleOf(k)), onNavigate }} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold">{c?.name}</span>
                    <span className="flex items-center gap-1 text-12 text-fg-faint">
                      · {(personalLoading || !!v?.games || vsFailed) && 'You'}{' '}
                      <Rec r={v} loading={personalLoading} failed={vsFailed} />
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-12 text-fg-faint">
                    {enemyMu.data === undefined && !enemyMu.error ? (
                      <Skeleton className="h-6 w-40" />
                    ) : counters.length ? (
                      <>
                        Countered by
                        {counters.map((x) => {
                          const cc = byId.get(x.id)
                          return (
                            <span key={x.id} className="inline-flex items-center gap-1">
                              {cc && (
                                <ChampionIcon
                                  championId={cc.id}
                                  name={cc.name}
                                  size={24}
                                  link={{
                                    href: vsHref(cc.id, c?.id ?? '', roleOf(k)),
                                    name: `${cc.name} vs ${c?.name}`,
                                    onNavigate,
                                  }}
                                />
                              )}
                              <span className="text-12 font-medium text-fg-sub tabular-nums">{pct(x.wr)}</span>
                            </span>
                          )
                        })}
                      </>
                    ) : (
                      <span>No counters stored for {c?.name} yet.</span>
                    )}
                  </div>
                </div>
              </div>
            )
          })
        )}
      </div>
    </Panel>
  )

  const hoverBtn = (kind: 'pick' | 'ban', key: number, name: string) => {
    if (readOnly) return null
    const block =
      kind === 'pick'
        ? (pickBlock ?? (pickable && !pickable.has(key) ? "You can't pick this one" : null))
        : (banBlock ?? (live.bannable && !live.bannable.has(key) ? "Can't be banned" : null))
    return (
      <Button
        variant="outline"
        size="sm"
        className="h-7 px-2.5 text-12"
        disabled={!!block}
        title={block ?? undefined}
        aria-label={`${kind === 'ban' ? 'Hover ban' : 'Hover'} ${name}${block ? ` (${block})` : ''}`}
        onClick={() => void hover(kind, key)}
      >
        {kind === 'ban' ? 'Hover ban' : 'Hover'}
      </Button>
    )
  }

  const picksPanel = myRole && (
    <Panel
      key="picks"
      title={`Picks for ${roleLabel[myRole]}`}
      aside={readOnly ? 'Pick in the client' : 'Hover never locks'}
    >
      <div className="px-3.5 py-1.5">
        {down ? (
          <div className="py-2">{downLine}</div>
        ) : !tiers.data ? (
          [0, 1, 2, 3, 4].map((i) => <SuggestionSkeleton key={i} numbered />)
        ) : (
          picks.map((s, i) => {
            const c = byKey.get(s.key)
            return (
              <div key={s.key} className="flex items-center gap-2.5 py-[7px] not-last:seam-b">
                <span className="w-3.5 text-12 text-fg-faint tabular-nums">{i + 1}</span>
                <Slot champ={c} size={32} link={c && { href: champHref(c.id, myRole), onNavigate }} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <span className="truncate">{c?.name ?? s.id}</span>
                    {s.pool && (
                      <span className="rounded-[3px] bg-seam px-1.5 label-caps text-11 text-fg-sub">Your pool</span>
                    )}
                  </div>
                  <div className="text-12 text-fg-faint">{s.why}</div>
                </div>
                {hoverBtn('pick', s.key, c?.name ?? s.id)}
              </div>
            )
          })
        )}
      </div>
    </Panel>
  )

  const banPanel = myRole && (
    <Panel
      key="ban"
      title="Ban suggestions"
      aside={d.banAction?.isInProgress ? 'Your ban turn' : stage === 'plan' ? 'Bans are next' : 'Not your turn yet'}
    >
      <div className="px-3.5 py-1.5">
        {down ? (
          <div className="py-2">{downLine}</div>
        ) : !tiers.data ? (
          [0, 1, 2].map((i) => <SuggestionSkeleton key={i} />)
        ) : (
          bans.map((b) => {
            const c = byKey.get(b.key)
            return (
              <div key={b.key} className="flex items-center gap-2.5 py-[7px] not-last:seam-b">
                <Slot champ={c} size={32} link={c && { href: champHref(c.id, myRole), onNavigate }} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{c?.name ?? b.id}</div>
                  <div className="text-12 text-fg-faint">{b.why}</div>
                </div>
                {hoverBtn('ban', b.key, c?.name ?? b.id)}
              </div>
            )
          })
        )}
      </div>
    </Panel>
  )

  const buildPanel = (
    <BuildModule
      key="build"
      api={api}
      me={me}
      role={myRole}
      hovering={hovering}
      down={down}
      downLine={downLine}
      onNavigate={onNavigate}
    />
  )
  const MOD = { ban: banPanel, picks: picksPanel, build: buildPanel }

  const comp = (
    <CompBand
      ally={allyChamps}
      enemy={enemyChamps}
      you={compAxes(allyChamps)}
      them={enemyChamps.length ? compAxes(enemyChamps) : null}
    />
  )

  const bansRow = draft && d.bans.length > 0 && (
    <div className="flex flex-wrap items-center gap-1.5">
      {d.bans.map((k, i) => {
        const c = champ(k)
        return (
          <span key={k} className="flex items-center">
            {i === 5 && <span aria-hidden="true" className="mx-1.5 h-6 w-px bg-seam-strong" />}
            <span className="relative">
              {c ? (
                <ChampionIcon
                  championId={c.id}
                  name={c.name}
                  size={24}
                  className="opacity-55 grayscale"
                  link={{ href: champHref(c.id), name: `Banned: ${c.name}`, onNavigate }}
                />
              ) : (
                <Slot champ={undefined} size={24} />
              )}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-[-2px] top-[45%] h-0.5 -rotate-[35deg] bg-loss"
              />
            </span>
          </span>
        )
      })}
      <span className="ml-1.5 text-12 text-fg-faint">Bans {d.bans.length}/10</span>
    </div>
  )

  const hero = draft && (
    <section
      aria-label="Your lane"
      className="grid grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)_auto] items-center gap-4 rounded-fc bg-raised p-[18px] seam max-[999px]:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"
    >
      <div className="flex flex-col gap-1.5 max-[999px]:hidden" aria-hidden="true">
        {allyChamps.map((c) => (
          <ChampionIcon key={c.key} championId={c.id} name={c.name} size={24} />
        ))}
      </div>
      <div className="flex min-w-0 items-center gap-3.5 max-sm:flex-col max-sm:gap-2 max-sm:text-center">
        <Slot champ={me} size={88} dim={hovering} />
        <div className="min-w-0 max-sm:w-full">
          <h2 className="truncate font-label text-30 leading-none font-bold max-sm:text-22">
            {me?.name ?? 'Not picked yet'}
          </h2>
          <div className="mt-1 text-12 text-fg-faint">
            You · {roleLabel[myRole]}
            {hovering && ' · hovering'}
          </div>
        </div>
      </div>
      <span className="font-label text-30 font-bold text-fg-faint" aria-hidden="true">
        VS
      </span>
      <div className="flex min-w-0 items-center justify-end gap-3.5 text-right max-sm:flex-col-reverse max-sm:gap-2 max-sm:text-center">
        {lane ? (
          <div className="min-w-0 max-sm:w-full">
            <h2 className="truncate font-label text-30 leading-none font-bold max-sm:text-22">{lane.name}</h2>
            <div className="mt-1 flex flex-wrap items-center justify-end gap-x-2 gap-y-1 max-sm:justify-center">
              <span className="text-12 text-fg-faint">You</span>
              <Rec r={laneYou} loading={personalLoading} />
              <span className="text-12 text-fg-faint">Global</span>
              {laneRow ? <span className={NUM}>{pct(wr(laneRow))}</span> : <span className="text-fg-faint">–</span>}
            </div>
          </div>
        ) : (
          <div className="min-w-0 max-sm:w-full">
            <h2 className="font-label text-30 leading-none font-bold text-fg-sub max-sm:text-22">Not picked yet</h2>
            {/* phone: the Lane panel below already says this */}
            <div className="mt-1 text-12 text-fg-faint max-sm:hidden">{COPY.noLane(myRole)}</div>
          </div>
        )}
        <Slot champ={lane} size={88} />
      </div>
      <div className="flex flex-col gap-1.5 max-[999px]:hidden" aria-hidden="true">
        {enemyChamps.map((c) => (
          <ChampionIcon key={c.key} championId={c.id} name={c.name} size={24} />
        ))}
      </div>
    </section>
  )

  const lanePanel = draft && (
    <Panel
      title={lane ? `Lane · you vs ${lane.name}` : 'Lane'}
      aside={lane && laneRow ? `${laneRow.games.toLocaleString('en-GB')} games · ${SCOPE}` : undefined}
    >
      <div className="p-3.5">
        {!lane ? (
          <p className="m-0 text-fg-sub">{COPY.noLane(myRole)}</p>
        ) : down ? (
          downLine
        ) : (
          <>
            <p className="m-0 mb-2 text-fg-sub">
              {personalLoading ? `${lane.name}'s your lane.` : COPY.lane(lane.name, laneYou)}
            </p>
            <div className="flex flex-wrap items-center gap-x-[18px] gap-y-2">
              <span className="flex items-center gap-2">
                <Slot champ={me} size={32} />
                <span className="text-12 text-fg-faint">vs</span>
                <Slot champ={lane} size={32} />
              </span>
              {me && (
                <>
                  <Stat label={`You on ${me.name}`}>
                    <Rec r={laneYou} loading={personalLoading} />
                  </Stat>
                  <Stat label={`Global ${me.name}`}>
                    <span className={NUM}>{laneRow ? pct(wr(laneRow)) : '–'}</span>
                  </Stat>
                  <Stat label="Gold @15">
                    <span className={NUM}>{signed(laneRow?.goldAt15)}</span>
                  </Stat>
                  <Stat label="CS @15">
                    <span className={NUM}>{signed(laneRow?.csAt15)}</span>
                  </Stat>
                  <AppLink
                    href={vsHref(me.id, lane.id, myRole)}
                    onNavigate={onNavigate}
                    className="text-12 text-accent underline-offset-[.2em] hover:underline"
                  >
                    {me.name} vs {lane.name} →
                  </AppLink>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </Panel>
  )

  return (
    <main className="mx-auto grid w-full max-w-[1440px] gap-3.5 px-4 py-4 md:px-10">
      <h1 className="sr-only">Champ select</h1>
      <PhaseStepper stage={stage} />
      {hero}
      {comp}
      {lanePanel}
      <div className="grid items-start gap-3.5 min-[1000px]:grid-cols-[270px_minmax(0,1fr)_290px]">
        <aside className="grid content-start gap-3.5 max-[999px]:order-1" aria-label="Your team">
          <TeamPanel side="ally">{allyRows}</TeamPanel>
        </aside>
        <div className="grid content-start gap-3.5 max-[999px]:order-first">
          {bansRow}
          {modules.map((m) => MOD[m])}
        </div>
        <aside className="grid content-start gap-3.5 max-[999px]:order-2" aria-label="Enemy team">
          <TeamPanel side="enemy" aside={`${enemyKeys.length} of 5 picked`}>
            {enemyKeys.length ? enemyList : <p className="my-2 text-fg-faint">{COPY.noEnemy}</p>}
          </TeamPanel>
          {scout}
        </aside>
      </div>
    </main>
  )
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="grid gap-0.5">
      <span className="label-caps text-11 text-fg-faint">{label}</span>
      <span>{children}</span>
    </span>
  )
}

/* ── Build (decision 8): variant buttons (keys 1/2/3), blocks, one Import ── */

function BuildModule({
  api,
  me,
  role,
  hovering,
  down,
  downLine,
  onNavigate,
}: {
  api: ChampSelectApi | null
  me: CsChampion | undefined
  role: Role | null
  hovering: boolean
  down: boolean
  downLine: ReactNode
  onNavigate: Navigate
}) {
  const page = useQuery(api && me ? `cp:${me.id}` : null, () => (api as ChampSelectApi).championPage(me?.id ?? ''))
  const picked = page.data ? pickBuild(page.data.builds, role ? positionOf(role) : null) : null
  const title =
    me && picked ? `Build · ${me.name} ${roleLabel[picked.build.role]}` : me ? `Build · ${me.name}` : 'Build'
  const note = [hovering && '(hovering)', picked?.mostPlayed && '(most played)'].filter(Boolean).join(' ')
  if (!me)
    return (
      <Panel title="Build">
        <p className="m-0 p-3.5 text-fg-sub">Hover a champion in the client and its build lands here.</p>
      </Panel>
    )
  if (down || (page.error && !page.data))
    return (
      <Panel title={`${title}${note ? ` ${note}` : ''}`}>
        <div className="p-3.5">{downLine}</div>
      </Panel>
    )
  if (page.data === undefined)
    return (
      <Panel title={`${title}${note ? ` ${note}` : ''}`} busy>
        <BuildSkeleton />
      </Panel>
    )
  if (!page.data || !picked)
    return (
      <Panel title={`${title}${note ? ` ${note}` : ''}`}>
        <div className="grid gap-1 p-3.5">
          <p className="m-0 text-fg-sub">{COPY.nobuild}</p>
          <AppLink
            href={champHref(me.id, role)}
            onNavigate={onNavigate}
            className="text-12 text-accent underline-offset-[.2em] hover:underline"
          >
            Open champion page →
          </AppLink>
        </div>
      </Panel>
    )
  return (
    <BuildBody
      key={`${me.id}:${picked.build.role}`}
      data={page.data.data}
      build={picked.build}
      title={`${title}${note ? ` ${note}` : ''}`}
      onNavigate={onNavigate}
    />
  )
}

/** A pick or ban suggestion row (rank, 32px champion, name over reason, Hover) while tiers load. */
function SuggestionSkeleton({ numbered }: { numbered?: boolean }) {
  return (
    <div aria-hidden="true" className="flex items-center gap-2.5 py-[7px] not-last:seam-b">
      {numbered && <Skeleton className="h-3 w-2.5" />}
      <Skeleton className="size-8 shrink-0 rounded-[4px]" />
      <span className="flex flex-1 flex-col gap-1.5">
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="h-2.5 w-40" />
      </span>
      <Skeleton className="h-8 w-16 rounded-fc" />
    </div>
  )
}

/** The build panel's shape: variant tabs, then rune page left and spells / start / boots / core path right. */
function BuildSkeleton() {
  const icons = (n: number, size: string) =>
    Array.from({ length: n }, (_, i) => `i-${i}`).map((k) => <Skeleton key={k} className={size} />)
  return (
    <div aria-hidden="true">
      <div className="flex flex-wrap gap-1.5 px-3.5 py-2.5 seam-b">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[46px] w-52 rounded-fc" />
        ))}
      </div>
      <div className="grid min-[700px]:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="grid content-start gap-3 p-4">
          {[0, 1, 2, 3].map((r) => (
            <div key={r} className="flex justify-center gap-3">
              {icons(r === 0 ? 4 : 3, r === 0 ? 'size-10 rounded-full' : 'size-8 rounded-full')}
            </div>
          ))}
        </div>
        <div className="grid content-start gap-3.5 p-4 max-[699px]:seam-t min-[700px]:seam-l">
          <div className="flex flex-wrap justify-between gap-3.5">
            {['Spells', 'Start', 'Boots'].map((l) => (
              <div key={l} className="grid gap-1.5">
                <span className="label-caps text-11 text-fg-faint">{l}</span>
                <span className="flex gap-1">{icons(2, 'size-8')}</span>
              </div>
            ))}
          </div>
          <div className="grid gap-1.5">
            <span className="label-caps text-11 text-fg-faint">Core path</span>
            <span className="flex gap-1.5">{icons(4, 'size-11')}</span>
          </div>
          <div className="grid grid-cols-3 gap-2 max-sm:grid-cols-1">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-24 rounded-fc" />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

const DDRAGON = 'https://ddragon.leagueoflegends.com/cdn'
const positionOf = (r: Role) => Object.entries(POSITION_ROLE).find(([, v]) => v === r)?.[0] ?? null

function BuildBody({
  data,
  build,
  title,
  onNavigate,
}: {
  data: ChampionStatic
  build: MergedBuild
  title: string
  onNavigate: Navigate
}) {
  const art = useArt(data, onNavigate)
  // No Import button: builds land in the client only through auto-import (Settings → Automations).
  const imp = useRunesImport(build, data)
  const variants = resolveBuildVariants(build, data).standard.slice(0, 3)
  const [sel, setSel] = useState(0)
  const choose = (i: number) => {
    setSel(i)
    const id = variants[i]?.id
    if (id) imp?.importVariant(id)
  }
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (e.altKey || e.ctrlKey || e.metaKey || t?.closest('input,select,textarea,[contenteditable]')) return
      const i = ['1', '2', '3'].indexOf(e.key)
      if (i >= 0 && i < variants.length) choose(i)
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  })
  const v = variants[sel]
  const b = projectVariant(build, v)
  const lcu = toLcuBuild(build, data, () => '', v?.id)
  const keystone = (x: (typeof variants)[number]) =>
    x.runes?.perks.find((p) => data.trees[x.runes?.primaryStyle ?? 0]?.[0]?.includes(p))
  const bootSet = new Set(build.boots.map((o) => o.value))
  const path = itemPath(b)
  const starter = b.starterItems[0]?.value ?? []
  const core = b.coreItems[0]
  const arrow = (
    <span aria-hidden="true" className="text-12 text-fg-faint">
      ›
    </span>
  )
  return (
    <Panel
      title={title}
      aside={
        <>
          {SCOPE} ·{' '}
          <AppLink
            href={`${champHref(data.champion.id, build.role)}${v ? `&build=${encodeURIComponent(v.id)}` : ''}`}
            onNavigate={onNavigate}
            className="text-accent underline-offset-[.2em] hover:underline"
          >
            Full page →
          </AppLink>
        </>
      }
    >
      {variants.length > 1 && (
        <fieldset className="m-0 flex flex-wrap gap-1.5 border-0 px-3.5 py-2.5 seam-b">
          <legend className="sr-only">Build variant (keys 1 to 3)</legend>
          {variants.map((x, i) => {
            const ks = keystone(x)
            const xCore = (projectVariant(build, x).coreItems[0]?.value ?? []).filter((id) => !bootSet.has(id))
            return (
              <button
                key={x.id}
                type="button"
                aria-pressed={i === sel}
                onClick={() => choose(i)}
                className={cn(
                  'flex cursor-pointer items-center gap-2 rounded-fc bg-ground px-2.5 py-1.5 text-left text-12 seam transition-colors duration-150 hover:border-seam-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                  i === sel && 'border-accent bg-[color-mix(in_oklab,var(--color-accent)_12%,var(--color-raised))]',
                )}
              >
                <kbd className="rounded-[3px] px-1 font-label text-10 text-fg-faint seam">{i + 1}</kbd>
                {ks != null && data.runes[ks] && (
                  <Icon src={`${DDRAGON}/img/${data.runes[ks].icon}`} name="" size={30} round decorative />
                )}
                <span className="grid gap-1">
                  <b className="font-semibold">
                    {[ks != null && data.runes[ks]?.name, x.name].filter(Boolean).join(' · ')}
                  </b>
                  <span className="flex flex-wrap items-center gap-1">
                    {xCore.map((id, j) => (
                      <span key={id} className="flex items-center gap-1">
                        {j > 0 && arrow}
                        <Icon src={`${DDRAGON}/${data.version}/img/item/${id}.png`} name="" size={20} decorative />
                      </span>
                    ))}
                    <span className="ml-1.5 text-fg-sub tabular-nums">
                      {pct(wr(x))} · {x.games.toLocaleString('en-GB')} games
                    </span>
                  </span>
                </span>
              </button>
            )
          })}
        </fieldset>
      )}
      <div className="grid min-[700px]:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <RunesBody b={b} d={data} art={art} pageIdx={0} onPage={() => {}} stats={false} />
        <div className="grid content-start gap-3.5 p-4 max-[699px]:seam-t min-[700px]:seam-l">
          <div className="flex flex-wrap justify-between gap-3.5">
            <Block label="Spells">{(lcu.spells ?? []).map((id) => art.spell(id, 32))}</Block>
            <Block label="Start">{starter.map((id) => art.item(id, 32))}</Block>
            <Block label="Boots">
              {b.boots
                .slice(0, 3)
                .flatMap((o, i) => [
                  i === 1 && <span className="px-0.5 text-11 text-fg-faint">or</span>,
                  art.item(o.value, i === 0 ? 32 : 24),
                ])}
            </Block>
          </div>
          {path.length > 0 && (
            <div className="grid gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="label-caps text-11 text-fg-faint">Core path</span>
                {core && (
                  <span className="text-12">
                    <Wr wins={core.wins} games={core.games} />{' '}
                    <span className="text-fg-faint">· {core.games.toLocaleString('en-GB')} games</span>
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {path.map((id, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: position is identity, ids can repeat
                  <span key={i} className="flex items-center gap-1.5">
                    {i > 0 && arrow}
                    <span className="relative">
                      {art.item(id, 44)}
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute -right-1 -bottom-1.5 rounded-[3px] bg-ground px-[3px] font-label text-10 leading-tight font-bold text-fg-sub seam"
                      >
                        {i + 1}
                      </span>
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}
          <div className="grid grid-cols-3 gap-2 max-sm:grid-cols-1">
            {itemOptions(b, build.itemSlots, path).map(([label, rows]) => (
              <ItemOptionCard key={label} label={label} rows={rows} art={art} />
            ))}
          </div>
        </div>
      </div>
      {imp?.row && <div className="-mb-px seam-t">{imp.row}</div>}
    </Panel>
  )
}

function Block({ label, children }: { label: string; children: ReactNode[] | undefined }) {
  const items = (children ?? []).filter(Boolean)
  if (!items.length) return null
  return (
    <div className="grid content-start gap-1.5">
      <span className="label-caps text-11 text-fg-faint">{label}</span>
      <div className="flex items-center gap-1">
        {items.map((x, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: position is identity, ids can repeat
          <span key={i}>{x}</span>
        ))}
      </div>
    </div>
  )
}
