import {
  isSummonersRiftQueue,
  type MatchDetail,
  type MatchParticipant,
  type MatchSummary,
  type RiotId,
} from '@towerdive/shared'
import { LowSampleTag } from '../components/low-sample.tsx'
import { Placement } from '../components/placement.tsx'
import { ResultMark } from '../components/result-mark.tsx'
import { ChampionIcon, ItemIcon } from '../components/riot-art.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { queueLabel, ROLE_ORDER } from '../lib/format.ts'
import { useItemNames } from '../lib/item-names.ts'
import { baseline, baselineLabel, type MatchInsight, matchInsights, type Tone } from '../lib/match-insights.ts'
import { isLowSample } from '../lib/sample.ts'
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
          {base && isLowSample(base.games.length) && <LowSampleTag short />}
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
      {/* Container query, not xl: the sidebar / desktop window decides the width, and two teams side by side need ~68rem before names get room. */}
      <div className="@container lg:col-span-2">
        <Scoreboard
          detail={detail}
          sr={sr}
          className="@[68rem]:grid-cols-2"
          onOpenProfile={onOpenProfile}
          onNavigate={onNavigate}
        />
      </div>
    </div>
  )
}

/** Both teams, the player's own first, with team totals and (on SR) the lane opponent marked. */
export function Scoreboard({
  detail,
  sr = detail.participants.every((p) => p.role !== null),
  className,
  onOpenProfile,
  onNavigate,
}: {
  detail: MatchDetail
  sr?: boolean | undefined
  className?: string | undefined
  onOpenProfile?: OpenProfile | undefined
  onNavigate?: Navigate | undefined
}) {
  const me = detail.participants.find((p) => p.isPlayer)
  const mine = me?.team ?? 'BLUE'
  const opponent =
    sr && me && me.role !== null ? detail.participants.find((p) => p.team !== me.team && p.role === me.role) : undefined
  return (
    <div className={cn('grid gap-4', className)}>
      {[mine, mine === 'BLUE' ? 'RED' : 'BLUE'].map((team) => (
        <Team
          key={team}
          team={team as MatchParticipant['team']}
          sr={sr}
          own={!!me && team === mine}
          won={detail.winningTeam === team}
          players={detail.participants}
          opponent={opponent}
          onOpenProfile={onOpenProfile}
          onNavigate={onNavigate}
        />
      ))}
    </div>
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
  own,
  won,
  players,
  opponent,
  onOpenProfile,
  onNavigate,
}: {
  team: 'BLUE' | 'RED'
  sr: boolean
  own: boolean
  won: boolean
  players: MatchParticipant[]
  opponent?: MatchParticipant | undefined
  onOpenProfile?: OpenProfile | undefined
  onNavigate?: Navigate | undefined
}) {
  const rows = sortTeamParticipants(players, team, sr)
  const total = (f: (p: MatchParticipant) => number) => rows.reduce((s, p) => s + f(p), 0)
  const side = team === 'BLUE' ? 'Blue' : 'Red'
  return (
    <table className="w-full table-fixed border-collapse overflow-hidden rounded-fc bg-raised text-13 seam">
      <colgroup>
        <col className="w-12" />
        <col />
        <col className="w-[4.5rem]" />
        <col className="w-12" />
        <col className="w-14" />
        <col className="w-[10.5rem] max-sm:w-0 max-sm:[visibility:collapse]" />
      </colgroup>
      <caption className="sr-only">
        {side} team{own ? ' (yours)' : ''}, {won ? 'victory' : 'defeat'}
      </caption>
      <thead>
        <tr className="bg-raised-2">
          <th scope="col" colSpan={2} className="py-2 pl-3 text-left">
            <ResultMark result={won ? 'WIN' : 'LOSS'} withLabel />
            <span className="ml-2 inline-block whitespace-nowrap label-caps text-11 text-fg-faint">
              {side} side{own ? ' · you' : ''}
            </span>
            <span className="ml-2 inline-block whitespace-nowrap text-12 font-normal text-fg-faint">
              {total((p) => p.kills)} kills · {k(total((p) => p.gold))} gold
            </span>
          </th>
          <th scope="col" className="py-2 pr-3 text-right label-caps text-11 font-semibold text-fg-faint">
            KDA
          </th>
          <th scope="col" className="py-2 pr-3 text-right label-caps text-11 font-semibold text-fg-faint">
            CS
          </th>
          <th scope="col" className="py-2 pr-3 text-right label-caps text-11 font-semibold text-fg-faint">
            Dmg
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
            <tr
              key={`${p.team}-${p.gameName}#${p.tagLine}-${p.championId}-${p.placement}`}
              className={cn('seam-t', p.isPlayer && 'bg-accent/8')}
            >
              <td className="py-1.5 pl-3">
                <Placement n={p.placement} />
              </td>
              <td className="py-1.5 pr-2">
                <span className="flex min-w-0 items-center gap-2">
                  <ChampionIcon
                    championId={p.championId}
                    name={p.championName}
                    size={24}
                    link={{ href: champHref(p.championId, p.role), onNavigate }}
                  />
                  {onOpenProfile && !p.isPlayer ? (
                    <button
                      type="button"
                      title={`${p.gameName}#${p.tagLine}`}
                      aria-label={`View ${p.gameName}#${p.tagLine}'s profile`}
                      onClick={() => onOpenProfile({ gameName: p.gameName, tagLine: p.tagLine })}
                      className={cn(
                        'min-w-0 cursor-pointer truncate text-left text-fg-sub hover:text-fg hover:underline',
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
              </td>
              <td className="py-1.5 pr-3 text-right whitespace-nowrap">
                {p.kills}/{p.deaths}/{p.assists}
              </td>
              <td className="py-1.5 pr-3 text-right text-fg-sub">{p.cs}</td>
              <td className="py-1.5 pr-3 text-right text-fg-sub">{k(p.damage)}</td>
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

function DetailSkeleton() {
  return (
    <div aria-hidden="true" className="grid gap-3 p-4">
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-32 w-full" />
    </div>
  )
}
