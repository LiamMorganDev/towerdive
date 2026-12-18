import {
  isSummonersRiftQueue,
  type MatchDetail,
  type MatchParticipant,
  type MatchSummary,
  type RiotId,
} from '@towerdive/shared'
import { Placement } from '../components/placement.tsx'
import { ResultMark } from '../components/result-mark.tsx'
import { ChampionIcon, ItemIcon } from '../components/riot-art.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { SpellsRunes, useKitArt } from '../components/spells-runes.tsx'
import { queueLabel, ROLE_ORDER, shortRole } from '../lib/format.ts'
import { useItemNames } from '../lib/item-names.ts'
import { baseline, baselineLabel, type MatchInsight, matchInsights, type Tone } from '../lib/match-insights.ts'
import { itemHref } from '../lib/slug.ts'
import { cn } from '../lib/utils.ts'
import { champHref, type Navigate } from '../tiers/parts.tsx'

export type OpenProfile = (id: RiotId) => void

const k = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n))

/** Sort one team's participants: Role Order on SR (null roles last), placement ascending on non-SR modes. */
export function sortTeamParticipants(
  players: MatchParticipant[],
  team: MatchParticipant['team'],
  sr: boolean,
): MatchParticipant[] {
  const teamPlayers = players.filter((p) => p.team === team)
  if (!sr) return teamPlayers.sort((a, b) => a.placement - b.placement)
  const roleIndex = (role: MatchParticipant['role']) => (role === null ? ROLE_ORDER.length : ROLE_ORDER.indexOf(role))
  return teamPlayers.sort((a, b) => roleIndex(a.role) - roleIndex(b.role) || a.placement - b.placement)
}

export function MatchDetailView({
  match,
  detail,
  window,
  onOpenProfile,
  onNavigate,
}: {
  match: MatchSummary
  detail: MatchDetail | null
  window: MatchSummary[]
  onOpenProfile?: OpenProfile | undefined
  onNavigate?: Navigate | undefined
}) {
  if (!detail) return <DetailSkeleton />
  const me = detail.participants.find((p) => p.isPlayer)
  const teamKills = detail.participants.filter((p) => p.team === me?.team).reduce((s, p) => s + p.kills, 0)
  const sr = isSummonersRiftQueue(match.queue)
  const omitVision =
    match.queue === 'ARAM' || match.queue === 'ARAM_CLASH' || match.queue === 'ARAM_MAYHEM' || match.queue === 'BRAWL'
  const insights = sr ? matchInsights(match, window) : []
  const base = sr ? baseline(match, window) : null
  return (
    <div className="grid gap-5 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      {me && (
        <div className="flex flex-col gap-3">
          <h3 className="label-caps text-12 text-fg-faint">Your game</h3>
          <dl
            className={cn('grid overflow-hidden rounded-fc bg-raised seam', omitVision ? 'grid-cols-4' : 'grid-cols-5')}
          >
            <Stat label="Damage" value={k(me.damage)} />
            <Stat label="Gold" value={k(me.gold)} />
            {!omitVision && <Stat label="Vision" value={String(me.visionScore)} />}
            <Stat
              label="Kill part."
              value={teamKills ? `${Math.round(((me.kills + me.assists) / teamKills) * 100)}%` : '–'}
            />
            <Stat label="CS/min" value={(me.cs / (detail.durationSec / 60)).toFixed(1)} />
          </dl>
          <Items items={me.items} size={28} onNavigate={onNavigate} />
        </div>
      )}
      <div className="flex flex-col gap-3">
        <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1 label-caps text-12 text-fg-faint">
          Against your own games
          {base && <span className="text-12 font-normal tracking-normal normal-case">{baselineLabel(base)}</span>}
        </h3>
        {!sr ? (
          <p className="rounded-fc bg-raised px-3 py-2.5 text-13 text-fg-sub seam">
            {queueLabel[match.queue]} games don't feed SR Insights. Scoreboard and Encounters still track every match.
          </p>
        ) : insights.length === 0 ? (
          <p className="text-13 text-fg-faint">Play a few more games and this compares them to your usual.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {insights.map((i) => (
              <InsightLine key={i.text} insight={i} />
            ))}
          </ul>
        )}
      </div>
      <Scoreboard
        detail={detail}
        sr={sr}
        className="lg:col-span-2"
        onOpenProfile={onOpenProfile}
        onNavigate={onNavigate}
      />
    </div>
  )
}

/**
 * Both teams, the player's own first, with team totals. Wide: one panel of lane pairs (own team left, mirrored
 * enemy right, role between). Narrow: stacked team tables with (on SR) the lane opponent tagged.
 */
export function Scoreboard({
  detail: source,
  squad = false,
  sr = source.participants.every((p) => p.role !== null),
  className,
  onOpenProfile,
  onNavigate,
}: {
  detail: MatchDetail
  squad?: boolean
  sr?: boolean | undefined
  className?: string | undefined
  onOpenProfile?: OpenProfile | undefined
  onNavigate?: Navigate | undefined
}) {
  // Squad detail is fetched via one member. Keep their side first without selecting them.
  const member = source.participants.find((p) => p.isPlayer)
  const mine = member?.team ?? 'BLUE'
  const label = member ? (squad ? 'Squad' : 'you') : null
  const me = squad ? undefined : member
  const detail = squad
    ? { ...source, participants: source.participants.map((p) => (p.isPlayer ? { ...p, isPlayer: false } : p)) }
    : source
  const opponent =
    sr && me && me.role !== null ? detail.participants.find((p) => p.team !== me.team && p.role === me.role) : undefined
  const theirs: MatchParticipant['team'] = mine === 'BLUE' ? 'RED' : 'BLUE'
  return (
    // Container query, not lg: the sidebar / desktop window decides the width; pairs need ~60rem before names get room.
    <div className={cn('@container', className)}>
      <LanePairs
        detail={detail}
        sr={sr}
        mine={mine}
        theirs={theirs}
        label={label}
        onOpenProfile={onOpenProfile}
        onNavigate={onNavigate}
      />
      <div className="grid gap-4 @[60rem]:hidden">
        {[mine, theirs].map((team) => (
          <Team
            key={team}
            team={team}
            sr={sr}
            label={team === mine ? label : null}
            won={detail.winningTeam === team}
            players={detail.participants}
            opponent={opponent}
            onOpenProfile={onOpenProfile}
            onNavigate={onNavigate}
          />
        ))}
      </div>
    </div>
  )
}

const pairTh = 'py-1.5 label-caps text-11 font-semibold text-fg-faint'

/** Lanes as rows: own team's player left, their lane opponent mirrored right (non-SR: paired by placement order). */
function LanePairs({
  detail,
  sr,
  mine,
  theirs,
  label,
  onOpenProfile,
  onNavigate,
}: {
  detail: MatchDetail
  sr: boolean
  mine: MatchParticipant['team']
  theirs: MatchParticipant['team']
  label: 'Squad' | 'you' | null
  onOpenProfile?: OpenProfile | undefined
  onNavigate?: Navigate | undefined
}) {
  const left = sortTeamParticipants(detail.participants, mine, sr)
  const right = sortTeamParticipants(detail.participants, theirs, sr)
  const head = (team: MatchParticipant['team'], mirror: boolean) => {
    const rows = team === mine ? left : right
    const total = (f: (p: MatchParticipant) => number) => rows.reduce((s, p) => s + f(p), 0)
    return (
      <th
        scope="colgroup"
        colSpan={2 + STATS.length}
        className={cn('py-2', mirror ? 'pr-3 text-right' : 'pl-3 text-left')}
      >
        <ResultMark result={detail.winningTeam === team ? 'WIN' : 'LOSS'} withLabel />
        <span className="ml-2 inline-block whitespace-nowrap label-caps text-11 text-fg-faint">
          {team === 'BLUE' ? 'Blue' : 'Red'} side{label && team === mine ? ` · ${label}` : ''}
        </span>
        <span className="ml-2 inline-block whitespace-nowrap text-12 font-normal text-fg-faint">
          {total((p) => p.kills)} kills · {k(total((p) => p.gold))} gold
        </span>
      </th>
    )
  }
  const best = bests(detail.participants)
  return (
    <table className="w-full table-fixed border-collapse overflow-hidden rounded-fc bg-raised text-13 seam @max-[60rem]:hidden">
      <colgroup>
        <col className="w-15" />
        <col />
        <col className="w-[4.5rem]" />
        <col className="w-11" />
        <col className="w-14" />
        <col className="w-14" />
        <col className="w-12" />
        <col className="w-14" />
        <col className="w-14" />
        <col className="w-11" />
        <col className="w-[4.5rem]" />
        <col />
        <col className="w-15" />
      </colgroup>
      <caption className="sr-only">
        Scoreboard, lane by lane
        {label ? `: ${label === 'Squad' ? 'squad' : 'your team'} left, the other team right` : ''}
      </caption>
      <thead className="bg-raised-2">
        <tr>
          {head(mine, false)}
          <td />
          {head(theirs, true)}
        </tr>
        <tr>
          <td colSpan={2} />
          {STATS.map((s) => (
            <th key={s.label} scope="col" className={cn(pairTh, 'pr-3 text-right')}>
              {s.label}
            </th>
          ))}
          <th scope="col" className={cn(pairTh, 'text-center')}>
            {sr ? 'Lane' : ''}
          </th>
          {STATS.toReversed().map((s) => (
            <th key={s.label} scope="col" className={cn(pairTh, 'pl-3 text-left')}>
              {s.label}
            </th>
          ))}
          <td colSpan={2} />
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: Math.max(left.length, right.length) }, (_, i) => {
          const a = left[i]
          const b = right[i]
          const role = sr ? (a?.role ?? b?.role ?? null) : null
          const tint = (p: MatchParticipant | undefined) => p?.isPlayer && 'bg-accent/8'
          const cell = 'py-1.5'
          return (
            <tr key={a ? playerKey(a) : b ? playerKey(b) : i} className="seam-t">
              {a ? (
                <>
                  <td className={cn(cell, 'text-center', tint(a))}>
                    <Placement player={a} />
                  </td>
                  <td className={cn(cell, 'pr-2', tint(a))}>
                    <Who p={a} lane={false} items onOpenProfile={onOpenProfile} onNavigate={onNavigate} />
                  </td>
                  {STATS.map((s, i) => (
                    <StatCell key={s.label} p={a} i={i} best={best} className={cn(cell, 'pr-3 text-right', tint(a))} />
                  ))}
                </>
              ) : (
                <td colSpan={2 + STATS.length} />
              )}
              <td className="text-center label-caps text-11 text-fg-faint">{role ? shortRole[role] : ''}</td>
              {b ? (
                <>
                  {STATS.map((s, i) => (
                    <StatCell key={s.label} p={b} i={i} best={best} className={cn(cell, 'pl-3', tint(b))} />
                  )).toReversed()}
                  <td className={cn(cell, 'pl-2', tint(b))}>
                    <Who p={b} lane={false} items mirror onOpenProfile={onOpenProfile} onNavigate={onNavigate} />
                  </td>
                  <td className={cn(cell, 'text-center', tint(b))}>
                    <Placement player={b} />
                  </td>
                </>
              ) : (
                <td colSpan={2 + STATS.length} />
              )}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

const kda = (p: MatchParticipant) => `${p.kills}/${p.deaths}/${p.assists}`

/** Scoreboard stat columns; `rank` is what "best in the game" compares (KDA by K + A/2 − D score). */
const STATS: { label: string; show: (p: MatchParticipant) => string; rank: (p: MatchParticipant) => number }[] = [
  { label: 'KDA', show: kda, rank: (p) => p.kills + p.assists / 2 - p.deaths },
  { label: 'CS', show: (p) => String(p.cs), rank: (p) => p.cs },
  { label: 'Dmg', show: (p) => k(p.damage), rank: (p) => p.damage },
  { label: 'Gold', show: (p) => k(p.gold), rank: (p) => p.gold },
]

/** Top value of each STATS column across all players (ties all get the accent). */
export const bests = (players: MatchParticipant[]) => STATS.map((s) => Math.max(...players.map(s.rank)))

function StatCell({ p, i, best, className }: { p: MatchParticipant; i: number; best: number[]; className: string }) {
  const s = STATS[i] as (typeof STATS)[number]
  const top = s.rank(p) === best[i]
  return (
    <td
      title={top ? 'Best in the game' : undefined}
      className={cn(
        className,
        'whitespace-nowrap',
        top ? 'font-semibold text-accent' : i > 0 && 'text-fg-sub',
        i === 3 && 'max-sm:hidden',
      )}
    >
      {s.show(p)}
      {top && <span className="sr-only"> (best in the game)</span>}
    </td>
  )
}
const playerKey = (p: MatchParticipant) => `${p.team}-${p.gameName}#${p.tagLine}-${p.championId}-${p.placement}`

/** Champion icon + name (a profile link for others), optionally items underneath; mirror puts the icon on the right. */
function Who({
  p,
  lane,
  items,
  mirror,
  onOpenProfile,
  onNavigate,
}: {
  p: MatchParticipant
  lane: boolean
  items?: boolean
  mirror?: boolean
  onOpenProfile?: OpenProfile | undefined
  onNavigate?: Navigate | undefined
}) {
  const art = useKitArt()
  const who = (
    <span className={cn('flex min-w-0 items-center gap-2', mirror && 'flex-row-reverse')}>
      <span className="flex shrink-0 items-center gap-1">
        <ChampionIcon
          championId={p.championId}
          name={p.championName}
          size={p.spells || items ? 28 : 24}
          link={{ href: champHref(p.championId, p.role), onNavigate }}
        />
        {p.spells && (
          <SpellsRunes
            spells={p.spells}
            keystone={p.keystone}
            subStyle={p.subStyle}
            art={art}
            size={14}
            onNavigate={onNavigate}
            tabIndex={-1}
          />
        )}
      </span>
      <span className={cn('flex min-w-0 flex-col gap-1', mirror && 'items-end')}>
        <span className={cn('flex max-w-full min-w-0 items-center gap-2', mirror && 'flex-row-reverse')}>
          {onOpenProfile && !p.isPlayer ? (
            <button
              type="button"
              title={`${p.gameName}#${p.tagLine}`}
              aria-label={`View ${p.gameName}#${p.tagLine}'s profile`}
              onClick={() => onOpenProfile({ gameName: p.gameName, tagLine: p.tagLine })}
              className={cn(
                'min-w-0 cursor-pointer truncate text-fg-sub hover:text-fg hover:underline',
                mirror ? 'text-right' : 'text-left',
                lane && 'underline decoration-fg-faint decoration-dotted underline-offset-3',
              )}
            >
              {p.gameName}
            </button>
          ) : (
            <span className={cn('min-w-0 truncate', p.isPlayer ? 'font-semibold text-fg' : 'text-fg-sub')}>
              {p.gameName}
              {p.isPlayer && <span className="sr-only"> (you)</span>}
            </span>
          )}
          {lane && (
            <span
              title="Your lane opponent"
              className="shrink-0 rounded-[3px] px-1 label-caps text-11 leading-[14px] text-fg-faint seam"
            >
              Lane
            </span>
          )}
        </span>
      </span>
    </span>
  )
  if (!items) return who
  // Items get the cell's full width under icon + name: beside the name they overflow into the stat columns.
  return (
    <span className={cn('flex min-w-0 flex-col gap-1', mirror && 'items-end')}>
      {who}
      {/* 50 item links would bury the table in tab stops; the item pages are a click away. */}
      <Items items={p.items} size={16} onNavigate={onNavigate} tabIndex={-1} />
    </span>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 px-2 py-2 seam-r last:border-r-0 sm:px-3">
      <dt className="truncate text-11 text-fg-faint">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  )
}

const TREND: Record<Tone, { glyph: string; label: string; className: string }> = {
  up: { glyph: '▲', label: 'Better than usual', className: 'text-win' },
  down: { glyph: '▼', label: 'Worse than usual', className: 'text-loss' },
  flat: { glyph: '–', label: 'About usual', className: 'text-fg-faint' },
}

/** ▲ better / ▼ worse / – about usual: the shape carries it, colour repeats it. */
export function TrendGlyph({ tone, className }: { tone: Tone; className?: string | undefined }) {
  const t = TREND[tone]
  return (
    <span role="img" aria-label={t.label} className={cn('shrink-0 text-11', t.className, className)}>
      {t.glyph}
    </span>
  )
}

function InsightLine({ insight }: { insight: MatchInsight }) {
  return (
    <li className="flex items-baseline gap-2 text-13 text-fg-sub">
      <TrendGlyph tone={insight.tone} className="w-3.5 text-center" />
      {insight.text}
    </li>
  )
}

/** Item icons that open each item's stats page; names come from Data Dragon once loaded. */
export function Items({
  items,
  size,
  onNavigate,
  tabIndex,
}: {
  items: number[]
  size: number
  onNavigate?: Navigate | undefined
  tabIndex?: number | undefined
}) {
  const names = useItemNames()
  return (
    <ul aria-label="Items" className="flex gap-1">
      {items.map((id, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: item slots are positional
        <li key={i} className={cn(i === 6 && 'ml-1.5')}>
          <ItemIcon
            itemId={id}
            size={size}
            link={{ href: itemHref(id, names[id]), name: names[id] ?? `Item ${id}`, onNavigate, tabIndex }}
          />
        </li>
      ))}
    </ul>
  )
}

function Team({
  team,
  sr,
  label,
  won,
  players,
  opponent,
  onOpenProfile,
  onNavigate,
}: {
  team: 'BLUE' | 'RED'
  sr: boolean
  label: 'Squad' | 'you' | null
  won: boolean
  players: MatchParticipant[]
  opponent?: MatchParticipant | undefined
  onOpenProfile?: OpenProfile | undefined
  onNavigate?: Navigate | undefined
}) {
  const rows = sortTeamParticipants(players, team, sr)
  const total = (f: (p: MatchParticipant) => number) => rows.reduce((s, p) => s + f(p), 0)
  const side = team === 'BLUE' ? 'Blue' : 'Red'
  const best = bests(players)
  return (
    <table className="w-full table-fixed border-collapse overflow-hidden rounded-fc bg-raised text-13 seam">
      {/* Phone: tighter stat columns leave the name room beside the spells/runes cluster. */}
      <colgroup>
        <col className="w-15" />
        <col />
        <col className="w-[4.5rem] max-sm:w-[3.75rem]" />
        <col className="w-12 max-sm:w-9" />
        <col className="w-14 max-sm:w-12" />
        <col className="w-14 max-sm:w-0 max-sm:[visibility:collapse]" />
        <col className="w-[10.5rem] max-sm:w-0 max-sm:[visibility:collapse]" />
      </colgroup>
      <caption className="sr-only">
        {side} team{label === 'you' ? ' (yours)' : label ? ' (squad)' : ''}, {won ? 'victory' : 'defeat'}
      </caption>
      <thead>
        <tr className="bg-raised-2">
          <th scope="col" colSpan={2} className="py-2 pl-3 text-left">
            <ResultMark result={won ? 'WIN' : 'LOSS'} withLabel />
            <span className="ml-2 inline-block whitespace-nowrap label-caps text-11 text-fg-faint">
              {side} side{label ? ` · ${label}` : ''}
            </span>
            <span className="ml-2 inline-block whitespace-nowrap text-12 font-normal text-fg-faint">
              {total((p) => p.kills)} kills · {k(total((p) => p.gold))} gold
            </span>
          </th>
          <th scope="col" className="py-2 pr-3 text-right label-caps text-11 font-semibold text-fg-faint max-sm:pr-2">
            KDA
          </th>
          <th scope="col" className="py-2 pr-3 text-right label-caps text-11 font-semibold text-fg-faint max-sm:pr-2">
            CS
          </th>
          <th scope="col" className="py-2 pr-3 text-right label-caps text-11 font-semibold text-fg-faint max-sm:pr-2">
            Dmg
          </th>
          <th scope="col" className="py-2 pr-3 text-right label-caps text-11 font-semibold text-fg-faint max-sm:hidden">
            Gold
          </th>
          <th scope="col" className="py-2 pr-3 text-left label-caps text-11 font-semibold text-fg-faint max-sm:hidden">
            Items
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => {
          const lane = p === opponent
          return (
            <tr key={playerKey(p)} className={cn('seam-t', p.isPlayer && 'bg-accent/8')}>
              <td className="py-1.5 text-center">
                <Placement player={p} />
              </td>
              <td className="py-1.5 pr-2">
                <Who p={p} lane={lane} onOpenProfile={onOpenProfile} onNavigate={onNavigate} />
              </td>
              {STATS.map((s, i) => (
                <StatCell key={s.label} p={p} i={i} best={best} className="py-1.5 pr-3 max-sm:pr-2 text-right" />
              ))}
              <td className="py-1.5 pr-3 max-sm:hidden">
                {/* 50 item links would bury the table in tab stops; the item pages are a click away. */}
                <Items items={p.items} size={18} onNavigate={onNavigate} tabIndex={-1} />
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

/** Loading: the detail's own layout (stat strip, items, comparison lines, scoreboard) in skeleton. */
function DetailSkeleton() {
  return (
    <div aria-hidden="true" className="grid gap-5 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-3">
        <h3 className="label-caps text-12 text-fg-faint">Your game</h3>
        <div className="grid grid-cols-5 gap-px overflow-hidden rounded-fc bg-seam seam">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex flex-col gap-1.5 bg-raised px-3 py-2">
              <Skeleton className="h-2.5 w-10" />
              <Skeleton className="h-4 w-12" />
            </div>
          ))}
        </div>
        <div className="flex gap-1">
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <Skeleton key={i} className={cn('size-7', i === 6 && 'ml-1.5')} />
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <h3 className="label-caps text-12 text-fg-faint">Against your own games</h3>
        {['w-4/5', 'w-3/5', 'w-2/3'].map((w) => (
          <Skeleton key={w} className={cn('h-3.5', w)} />
        ))}
      </div>
      <div className="flex flex-col gap-px overflow-hidden rounded-fc bg-seam seam lg:col-span-2">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="flex items-center gap-3 bg-raised px-3 py-2">
            <Skeleton className="size-7 shrink-0 rounded-[4px]" />
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="ml-auto h-3.5 w-16" />
            <Skeleton className="h-3.5 w-24 max-sm:hidden" />
          </div>
        ))}
      </div>
    </div>
  )
}
