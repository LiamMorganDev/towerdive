import type { MatchDetail, MatchParticipant, MatchSummary, RiotId } from '@towerdive/shared'
import { Minus, TrendingDown, TrendingUp } from 'lucide-react'
import { Placement } from '../components/placement.tsx'
import { ResultMark } from '../components/result-mark.tsx'
import { ChampionIcon, ItemIcon } from '../components/riot-art.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { ROLE_ORDER } from '../lib/format.ts'
import { useItemNames } from '../lib/item-names.ts'
import { type MatchInsight, matchInsights } from '../lib/match-insights.ts'
import { itemHref } from '../lib/slug.ts'
import { cn } from '../lib/utils.ts'
import type { Navigate } from '../tiers/parts.tsx'

export type OpenProfile = (id: RiotId) => void

const k = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n))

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
  const insights = matchInsights(match, window)
  return (
    <div className="grid gap-5 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      {me && (
        <div className="flex flex-col gap-3">
          <h3 className="label-caps text-12 text-fg-faint">Your game</h3>
          <dl className="grid grid-cols-5 overflow-hidden rounded-fc bg-raised seam">
            <Stat label="Damage" value={k(me.damage)} />
            <Stat label="Gold" value={k(me.gold)} />
            <Stat label="Vision" value={String(me.visionScore)} />
            <Stat
              label="Kill share"
              value={teamKills ? `${Math.round(((me.kills + me.assists) / teamKills) * 100)}%` : '–'}
            />
            <Stat label="CS/min" value={(me.cs / (detail.durationSec / 60)).toFixed(1)} />
          </dl>
          <Items items={me.items} size={28} onNavigate={onNavigate} />
        </div>
      )}
      <div className="flex flex-col gap-3">
        <h3 className="label-caps text-12 text-fg-faint">Against your own games</h3>
        {insights.length === 0 ? (
          <p className="text-13 text-fg-faint">Play a few more games and this compares them to your usual.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {insights.map((i) => (
              <InsightLine key={i.text} insight={i} />
            ))}
          </ul>
        )}
      </div>
      <div className="grid gap-4 lg:col-span-2 xl:grid-cols-2">
        {(['BLUE', 'RED'] as const).map((team) => (
          <Team
            key={team}
            team={team}
            won={detail.winningTeam === team}
            players={detail.participants}
            onOpenProfile={onOpenProfile}
            onNavigate={onNavigate}
          />
        ))}
      </div>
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

function InsightLine({ insight }: { insight: MatchInsight }) {
  const Icon = insight.tone === 'up' ? TrendingUp : insight.tone === 'down' ? TrendingDown : Minus
  return (
    <li className="flex items-start gap-2 text-13 text-fg-sub">
      <Icon
        aria-label={
          insight.tone === 'up' ? 'Better than usual' : insight.tone === 'down' ? 'Worse than usual' : 'About usual'
        }
        className={cn(
          'mt-0.5 size-4 shrink-0',
          insight.tone === 'up' && 'text-win',
          insight.tone === 'down' && 'text-loss',
          insight.tone === 'flat' && 'text-fg-faint',
        )}
      />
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
  won,
  players,
  onOpenProfile,
  onNavigate,
}: {
  team: 'BLUE' | 'RED'
  won: boolean
  players: MatchParticipant[]
  onOpenProfile?: OpenProfile | undefined
  onNavigate?: Navigate | undefined
}) {
  const rows = players
    .filter((p) => p.team === team)
    .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role))
  return (
    <table className="w-full table-fixed border-collapse overflow-hidden rounded-fc bg-raised text-13 seam">
      <colgroup>
        <col className="w-12" />
        <col />
        <col className="w-[4.5rem]" />
        <col className="w-14" />
        <col className="w-[10.5rem] max-sm:w-0 max-sm:[visibility:collapse]" />
      </colgroup>
      <caption className="sr-only">
        {team === 'BLUE' ? 'Blue' : 'Red'} team, {won ? 'victory' : 'defeat'}
      </caption>
      <thead>
        <tr className="bg-raised-2">
          <th scope="col" colSpan={2} className="truncate py-2 pl-3 text-left">
            <ResultMark result={won ? 'WIN' : 'LOSS'} withLabel />
            <span className="ml-2 label-caps text-11 text-fg-faint">{team === 'BLUE' ? 'Blue' : 'Red'} side</span>
          </th>
          <th scope="col" className="py-2 pr-3 text-right label-caps text-11 font-semibold text-fg-faint">
            KDA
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
        {rows.map((p) => (
          <tr key={`${p.team}-${p.role}`} className={cn('seam-t', p.isPlayer && 'bg-accent/8')}>
            <td className="py-1.5 pl-3">
              <Placement n={p.placement} />
            </td>
            <td className="py-1.5 pr-2">
              <span className="flex min-w-0 items-center gap-2">
                <ChampionIcon championId={p.championId} name={p.championName} size={24} />
                {onOpenProfile && !p.isPlayer ? (
                  <button
                    type="button"
                    title={`${p.gameName}#${p.tagLine}`}
                    aria-label={`View ${p.gameName}#${p.tagLine}'s profile`}
                    onClick={() => onOpenProfile({ gameName: p.gameName, tagLine: p.tagLine })}
                    className="min-w-0 cursor-pointer truncate text-left text-fg-sub hover:text-fg hover:underline"
                  >
                    {p.gameName}
                  </button>
                ) : (
                  <span className={cn('min-w-0 truncate', p.isPlayer ? 'font-semibold text-fg' : 'text-fg-sub')}>
                    {p.gameName}
                    {p.isPlayer && <span className="sr-only"> (you)</span>}
                  </span>
                )}
              </span>
            </td>
            <td className="py-1.5 pr-3 text-right whitespace-nowrap">
              {p.kills}/{p.deaths}/{p.assists}
            </td>
            <td className="py-1.5 pr-3 text-right text-fg-sub">{k(p.damage)}</td>
            <td className="py-1.5 pr-3 max-sm:hidden">
              <Items items={p.items} size={18} onNavigate={onNavigate} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function DetailSkeleton() {
  return (
    <div aria-busy="true" className="grid gap-3 p-4">
      <span className="sr-only" role="status">
        Loading match
      </span>
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-32 w-full" />
    </div>
  )
}
