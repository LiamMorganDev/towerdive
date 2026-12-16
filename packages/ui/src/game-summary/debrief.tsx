import { isSummonersRiftQueue, type MatchDetail, type Profile } from '@towerdive/shared'
import { Check, RefreshCw, X } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { Button } from '../components/button.tsx'
import { Panel } from '../components/panel.tsx'
import { ChampionIcon } from '../components/riot-art.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { record } from '../lib/format.ts'
import { baseline, baselineLabel, vsFigures } from '../lib/match-insights.ts'
import { cn } from '../lib/utils.ts'
import { type OpenProfile, Scoreboard, TrendGlyph } from '../profile/match-detail.tsx'
import { champHref, type Navigate } from '../tiers/parts.tsx'
import { type LeverRow, leadLine, leverRows, metBefore } from './model.ts'

/** The server side of the summary: Riot's match data via refreshProfile → match detail. */
export type DebriefState =
  /** Not a Summoner's Rift game the server stores: card only. */
  | { status: 'none'; mode: string }
  | { status: 'pending' }
  | { status: 'failed'; retry: () => void }
  | { status: 'ready'; profile: Profile; detail: MatchDetail }

/** Sections land one by one (approved mock: crossfade in as each lands). */
const land = (i: number): CSSProperties => ({
  animation: `fc-appear 400ms ${i * 140}ms var(--ease-out-expo) backwards`,
})

export function Debrief({
  state,
  matchId,
  onOpenProfile,
  onNavigate,
}: {
  state: DebriefState
  matchId: string | null
  onOpenProfile?: OpenProfile | undefined
  onNavigate?: Navigate | undefined
}) {
  if (state.status === 'none')
    return (
      <Panel title={state.mode}>
        <p className="px-4 py-3.5 text-13 text-fg-sub">
          {state.mode} games don’t feed your win levers or Insights, so there’s no debrief. Your card is ready to share.
        </p>
      </Panel>
    )
  const ready = state.status === 'ready' ? state : null
  const m = ready?.profile.matches.find((x) => x.id === matchId) ?? null
  const me = ready?.detail.participants.find((p) => p.isPlayer)
  const rows = ready && m ? leverRows(ready.profile, m, me?.team ?? null) : []
  const lead = m ? leadLine(rows, m) : null
  const base = m && ready ? baseline(m, ready.profile.matches) : null
  const met = ready ? metBefore(ready.profile, ready.detail) : []
  const pending = state.status === 'pending'
  const failed = state.status === 'failed'

  const leadEl = pending ? (
    <Skeleton className="h-[22px] w-[70%]" />
  ) : lead ? (
    <div style={land(0)}>
      <p className="font-label text-22 leading-[1.2] font-bold tracking-[0.005em] text-balance">{lead.lead}</p>
      <p className="mt-1 text-13 text-pretty text-fg-sub">{lead.sub}</p>
    </div>
  ) : null

  const leversAside = ready ? `Your top levers · ${ready.profile.insights.games} games` : 'Your top levers'
  const levers = pending ? (
    <Panel title="Win levers" aside={leversAside} busy>
      <SkeletonRows n={4} />
    </Panel>
  ) : failed ? (
    <Panel title="Win levers" aside={leversAside}>
      <div className="px-4 py-5 text-center">
        <h3 className="mb-1 font-label text-20 font-bold">Couldn’t get the full match</h3>
        <p className="mb-3 text-13 text-fg-sub">
          Riot’s match data didn’t arrive. Your card is ready; the debrief needs it.
        </p>
        <Button variant="outline" onClick={state.retry}>
          <RefreshCw aria-hidden="true" />
          Try again
        </Button>
      </div>
    </Panel>
  ) : (
    <div style={land(1)}>
      <Panel title="Win levers" aside={leversAside}>
        {rows.length ? (
          <LeversTable rows={rows} />
        ) : (
          <p className="px-4 py-3.5 text-13 text-fg-sub">Play a few more games and your win levers show up here.</p>
        )}
      </Panel>
    </div>
  )

  const vsAside = base ? <span className="inline-flex items-center gap-1.5">{baselineLabel(base)}</span> : null
  const vs = pending ? (
    <Panel title="Vs your games" busy>
      <div aria-hidden="true" className="grid grid-cols-5 max-md:grid-cols-3">
        {['CS/min', 'Deaths', 'KDA', 'Damage', 'Vision'].map((l, i) => (
          <div
            key={l}
            className={cn(
              'px-3.5 py-3',
              i > 0 && 'seam-l',
              'max-md:[&:nth-child(4)]:border-l-0 max-md:[&:nth-child(n+4)]:seam-t',
            )}
          >
            <Skeleton className="h-6 w-12" />
            <div className="mt-1 text-12 text-fg-faint">{l}</div>
            <Skeleton className="mt-1.5 h-2.5 w-14" />
          </div>
        ))}
      </div>
    </Panel>
  ) : failed ? null : (
    <div style={land(2)}>
      <Panel title="Vs your games" aside={vsAside}>
        {m && base ? (
          <dl className="grid grid-cols-5 max-md:grid-cols-3">
            {vsFigures(m, base).map((f, i) => (
              <div
                key={f.label}
                className={cn(
                  'px-3.5 py-3',
                  i > 0 && 'seam-l',
                  'max-md:[&:nth-child(4)]:border-l-0 max-md:[&:nth-child(n+4)]:seam-t',
                )}
              >
                <dd className="font-label text-24 leading-none font-bold">{f.value}</dd>
                <dt className="mt-1 text-12 text-fg-faint">{f.label}</dt>
                <dd
                  className={cn(
                    'mt-0.5 flex items-baseline gap-1 text-12',
                    f.tone === 'up' ? 'text-win' : f.tone === 'down' ? 'text-loss' : 'text-fg-faint',
                  )}
                >
                  <TrendGlyph tone={f.tone} className="text-current" />
                  usual {f.usual}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="px-4 py-3.5 text-13 text-fg-sub">Play a few more games and this compares them to your usual.</p>
        )}
      </Panel>
    </div>
  )

  const metEl = pending ? (
    <Panel title="Met before" busy>
      <SkeletonRows n={2} />
    </Panel>
  ) : failed ? null : (
    <div style={land(3)}>
      <Panel title="Met before" aside={`${met.length} of 9 players`}>
        {met.length ? (
          <ul>
            {met.map((r) => (
              <li
                key={`${r.player.gameName}#${r.player.tagLine}`}
                className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-2.5 px-4 py-2.5 not-first:seam-t"
              >
                <ChampionIcon
                  championId={r.player.championId}
                  name={r.player.championName}
                  size={28}
                  link={{ href: champHref(r.player.championId), onNavigate }}
                />
                <div className="min-w-0">
                  <div className="truncate font-semibold">
                    {onOpenProfile ? (
                      <button
                        type="button"
                        onClick={() => onOpenProfile({ gameName: r.player.gameName, tagLine: r.player.tagLine })}
                        className="cursor-pointer hover:underline"
                      >
                        {r.player.gameName}
                      </button>
                    ) : (
                      r.player.gameName
                    )}{' '}
                    <small className="text-12 font-normal text-fg-faint">#{r.player.tagLine}</small>
                  </div>
                  <div className="text-12 text-fg-sub">{r.text}</div>
                </div>
                <span className={cn('label-caps text-11', r.teammate ? 'text-win' : 'text-fg-faint')}>
                  {r.teammate ? 'Teammate' : 'Enemy'}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-3.5 text-13 text-fg-sub">Nobody from this game has crossed your path before.</p>
        )}
      </Panel>
    </div>
  )

  const board = pending ? (
    <Panel title="Scoreboard" busy>
      <SkeletonRows n={10} icon />
    </Panel>
  ) : ready ? (
    <div style={land(4)}>
      <Panel title="Scoreboard">
        <Scoreboard
          detail={ready.detail}
          sr={m ? isSummonersRiftQueue(m.queue) : true}
          className="p-3"
          onOpenProfile={onOpenProfile}
          onNavigate={onNavigate}
        />
      </Panel>
    </div>
  ) : null

  return (
    <div aria-busy={pending || undefined} className="flex flex-col gap-4">
      {leadEl}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">{levers}</div>
        <div className="flex min-w-0 flex-col gap-4">
          {vs}
          {metEl}
        </div>
        {board && <div className="min-w-0 lg:col-span-2">{board}</div>}
      </div>
    </div>
  )
}

function LeversTable({ rows }: { rows: LeverRow[] }) {
  const th = 'bg-raised-2 px-4 py-2 text-right label-caps text-11 font-semibold text-fg-faint'
  return (
    <table className="w-full border-collapse text-13">
      <thead>
        <tr>
          <th scope="col" className={cn(th, 'text-left')}>
            This game
          </th>
          <th scope="col" className={th}>
            Lever
          </th>
          <th scope="col" className={th}>
            You win
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const pct = Math.round((r.wins / Math.max(1, r.games)) * 100)
          return (
            <tr key={r.id} className="seam-t">
              <td className="px-4 py-2">
                <span className="flex items-center gap-2">
                  {r.held ? (
                    <Check role="img" aria-label="Held" className="size-4 shrink-0 text-win" />
                  ) : (
                    <X role="img" aria-label="Missed" className="size-4 shrink-0 text-loss" />
                  )}
                  {r.happened}
                </span>
              </td>
              <td className="px-4 py-2 text-right text-fg-faint">{r.label}</td>
              <td className="px-4 py-2 text-right">
                <span className="inline-flex items-center gap-2 whitespace-nowrap">
                  {pct}%
                  <span aria-hidden="true" className="inline-block h-1.5 w-11 overflow-hidden rounded-[3px] bg-seam">
                    <span className="block h-full bg-win" style={{ width: `${pct}%` }} />
                  </span>
                  <span className="text-fg-faint">{record(r.wins, r.games - r.wins)}</span>
                </span>
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

/** `icon`: scoreboard rows, led by a champion-sized square. */
function SkeletonRows({ n, icon }: { n: number; icon?: boolean }): ReactNode {
  return (
    <div>
      {Array.from({ length: n }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: placeholders
        <div key={i} className="flex items-center gap-2.5 px-4 py-3 not-first:seam-t">
          <Skeleton className={icon ? 'size-7 rounded-[4px]' : 'size-4'} />
          <Skeleton className="h-3" style={{ width: `${50 + ((i * 17) % 35)}%` }} />
          <Skeleton className="ml-auto h-3 w-12" />
        </div>
      ))}
    </div>
  )
}
