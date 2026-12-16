import type { Encounter, Encounters as EncountersData } from '@towerdive/shared'
import { useState } from 'react'
import { Panel } from '../components/panel.tsx'
import { ChampionIcon, ProfileIcon, RankEmblem } from '../components/riot-art.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { ago, rankName } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'
import { champHref, Segmented } from '../tiers/parts.tsx'
import type { OpenProfile } from './match-detail.tsx'

type Filter = 'all' | 'with' | 'against'
/** Same rules as encounters() in @towerdive/db: a list needs 2+ meetings, capped at 50. */
const MIN = 2
const CAP = 50
const LISTS: Record<Filter, (e: Encounter) => boolean> = {
  all: (e) => e.games >= MIN,
  with: (e) => e.withGames >= MIN,
  against: (e) => e.againstGames >= MIN,
}
const EMPTY_FILTER: Record<Exclude<Filter, 'all'>, [string, string]> = {
  with: ['No repeat teammates', 'Nobody has been on your team twice yet. Switch to All or Against.'],
  against: ['No repeat opponents', 'Nobody has been on the enemy team twice yet. Switch to All or With.'],
}
/** Best duo needs this many decided games together. */
const DUO_MIN = 3

// Six columns at md+; below md the table sheds Champions and Last seen.
const GRID =
  'grid grid-cols-[minmax(0,1fr)_56px_80px_80px] md:grid-cols-[minmax(0,1.6fr)_64px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_80px]'
const CELL = 'flex min-w-0 items-center px-2 py-1.5 seam-t first:pl-4'
const HEAD = 'flex min-w-0 items-center bg-raised px-2 py-1.5 label-caps text-11 font-semibold text-fg-faint first:pl-4'
const WIDE = 'max-md:hidden'

export function Encounters({
  encounters,
  asOf,
  onOpenProfile,
}: {
  encounters: EncountersData
  asOf: string
  onOpenProfile?: OpenProfile | undefined
}) {
  const [filter, setFilter] = useState<Filter>('all')
  const { players, games } = encounters
  const rows = players.filter(LISTS[filter]).slice(0, CAP)
  const capped = filter === 'all' && encounters.total > CAP

  let empty: [string, string] | null = null
  if (games === 0) empty = ['No games stored yet', 'Encounters fill in once this profile has stored games.']
  else if (players.length === 0)
    empty = [
      'No encounters yet',
      "No one shows up twice yet. Players appear here once you've met them in 2 or more stored games.",
    ]
  else if (filter !== 'all' && rows.length === 0) empty = EMPTY_FILTER[filter]

  return (
    <>
      <TopThree players={players} onOpenProfile={onOpenProfile} />
      <Panel
        id="encounters-h"
        title="Encounters"
        aside={
          <Segmented
            value={filter}
            onChange={setFilter}
            label="Show players"
            options={[
              { value: 'all', label: 'All' },
              { value: 'with', label: 'With' },
              { value: 'against', label: 'Against' },
            ]}
          />
        }
      >
        {empty ? (
          <div className="flex flex-col items-center gap-3 px-4 py-7 text-center text-fg-sub">
            <h3 className="font-label text-20 font-bold text-fg">{empty[0]}</h3>
            <p className="max-w-[46ch]">{empty[1]}</p>
          </div>
        ) : (
          // biome-ignore-start lint/a11y/noRedundantRoles: display:grid/contents drops table semantics in some browsers, so the roles are explicit
          <table role="table" aria-label="Players met in 2 or more games" className={cn(GRID, 'text-left')}>
            <thead role="rowgroup" className="contents">
              <tr role="row" className="contents">
                <th role="columnheader" scope="col" className={HEAD}>
                  Player
                </th>
                <th role="columnheader" scope="col" className={cn(HEAD, 'justify-end')}>
                  Games
                </th>
                <th role="columnheader" scope="col" className={HEAD}>
                  With
                </th>
                <th role="columnheader" scope="col" className={HEAD}>
                  Against
                </th>
                <th role="columnheader" scope="col" className={cn(HEAD, WIDE)}>
                  Champions
                </th>
                <th role="columnheader" scope="col" className={cn(HEAD, WIDE)}>
                  Last seen
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup" className="contents">
              {rows.map((e) => (
                <tr key={e.puuid ?? `${e.riotId.gameName}#${e.riotId.tagLine}`} role="row" className="contents">
                  <th role="rowheader" scope="row" className={cn(CELL, 'gap-2 text-left font-normal')}>
                    <PlayerIcon e={e} />
                    <PlayerName e={e} onOpenProfile={onOpenProfile} />
                  </th>
                  <td role="cell" className={cn(CELL, 'justify-end')}>
                    <GamesFigure e={e} />
                  </td>
                  <td role="cell" className={CELL}>
                    <Rec {...e.with} games={e.withGames} />
                  </td>
                  <td role="cell" className={CELL}>
                    <Rec {...e.against} games={e.againstGames} />
                  </td>
                  <td role="cell" className={cn(CELL, WIDE)}>
                    <Champs e={e} />
                  </td>
                  <td role="cell" className={cn(CELL, WIDE, 'text-12 whitespace-nowrap text-fg-faint')}>
                    {ago(e.lastSeen, asOf)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          // biome-ignore-end lint/a11y/noRedundantRoles: see above
        )}
        <p className="bg-raised-2 px-4 py-2.5 text-12 text-fg-faint seam-t">
          Read from {games} stored {games === 1 ? 'game' : 'games'} · this + last season
          {capped && ` · top ${CAP} of ${encounters.total} shown`}
        </p>
      </Panel>
    </>
  )
}

const noop = () => {}

/** Loading: the three top tiles, then the table (same grid and header) with skeleton rows. */
export function EncountersSkeleton() {
  const icons = (size: string) => (
    <span className="flex gap-[3px]">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className={cn(size, 'rounded-[4px]')} />
      ))}
    </span>
  )
  return (
    <>
      <ul aria-hidden="true" className="grid gap-3 md:grid-cols-3">
        {['Most played with', 'Most faced', 'Best duo'].map((k) => (
          <li key={k} className="min-w-0 rounded-fc bg-raised px-3.5 py-3 seam">
            <p className="label-caps text-11 text-fg-faint">{k}</p>
            <div className="mt-2 flex items-center gap-2.5">
              <Skeleton className="size-9 shrink-0 rounded-fc" />
              <span className="flex flex-col gap-1.5">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-2.5 w-20" />
              </span>
            </div>
            <div className="mt-2 flex items-center gap-2">
              {icons('size-6')}
              <Skeleton className="h-3 w-28" />
            </div>
          </li>
        ))}
      </ul>
      <Panel
        title="Encounters"
        busy
        aside={
          <div inert>
            <Segmented
              value="all"
              onChange={noop}
              label="Show players"
              options={[
                { value: 'all', label: 'All' },
                { value: 'with', label: 'With' },
                { value: 'against', label: 'Against' },
              ]}
            />
          </div>
        }
      >
        <div aria-hidden="true" className={GRID}>
          {['Player', 'Games', 'With', 'Against', 'Champions', 'Last seen'].map((h, i) => (
            <span key={h} className={cn(HEAD, i === 1 && 'justify-end', i > 3 && WIDE)}>
              {h}
            </span>
          ))}
          {Array.from({ length: 10 }, (_, r) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder rows
            <div key={r} className="contents">
              <span className={cn(CELL, 'gap-2')}>
                <Skeleton className="size-6 shrink-0 rounded-fc" />
                <Skeleton className="h-3.5 w-28" />
              </span>
              <span className={cn(CELL, 'justify-end')}>
                <Skeleton className="h-4 w-5" />
              </span>
              <span className={cn(CELL, 'gap-[5px]')}>
                <Skeleton className="h-3.5 w-8" />
                <Skeleton className="h-1.5 w-11 max-md:hidden" />
              </span>
              <span className={cn(CELL, 'gap-[5px]')}>
                <Skeleton className="h-3.5 w-8" />
                <Skeleton className="h-1.5 w-11 max-md:hidden" />
              </span>
              <span className={cn(CELL, WIDE)}>{icons('size-6')}</span>
              <span className={cn(CELL, WIDE)}>
                <Skeleton className="h-2.5 w-12" />
              </span>
            </div>
          ))}
        </div>
        <div className="bg-raised-2 px-4 py-[13px] seam-t">
          <Skeleton className="h-2.5 w-56" />
        </div>
      </Panel>
    </>
  )
}

/** Most played with · Most faced · Best duo. Hidden when no tile has a candidate. */
function TopThree({ players, onOpenProfile }: { players: Encounter[]; onOpenProfile?: OpenProfile | undefined }) {
  const recent = (a: Encounter, b: Encounter) => b.lastSeen.localeCompare(a.lastSeen)
  const mostWith = players.filter(LISTS.with).sort((a, b) => b.withGames - a.withGames || recent(a, b))[0]
  const mostFaced = players.filter(LISTS.against).sort((a, b) => b.againstGames - a.againstGames || recent(a, b))[0]
  const decided = (e: Encounter) => e.with.wins + e.with.losses
  const bestDuo = players
    .filter((e) => decided(e) >= DUO_MIN)
    .sort((a, b) => b.with.wins / decided(b) - a.with.wins / decided(a) || decided(b) - decided(a))[0]
  const tiles = [
    mostWith && {
      k: 'Most played with',
      e: mostWith,
      f: `${mostWith.withGames} games · ${mostWith.with.wins}W ${mostWith.with.losses}L`,
    },
    mostFaced && {
      k: 'Most faced',
      e: mostFaced,
      f: `${mostFaced.againstGames} games · ${mostFaced.against.wins}W ${mostFaced.against.losses}L`,
    },
    bestDuo && { k: 'Best duo', e: bestDuo, f: `${bestDuo.with.wins}W ${bestDuo.with.losses}L together` },
  ].filter((t) => !!t)
  if (!tiles.length) return null
  return (
    <ul aria-label="Top encounters" className="grid gap-3 md:grid-cols-3">
      {tiles.map((t) => (
        <li key={t.k} className="min-w-0 rounded-fc bg-raised px-3.5 py-3 seam">
          <p className="label-caps text-11 text-fg-faint">{t.k}</p>
          <div className="mt-2 flex min-w-0 items-center gap-2.5">
            <PlayerIcon e={t.e} size={36} />
            <div className="flex min-w-0 flex-col">
              <PlayerName e={t.e} onOpenProfile={onOpenProfile} />
              {t.e.rank ? (
                <span className="flex items-center gap-1 text-12 text-fg-sub">
                  <RankEmblem tier={t.e.rank.tier} size={16} />
                  {rankName(t.e.rank)}
                  {t.e.rank.division === null && ` ${t.e.rank.lp} LP`}
                </span>
              ) : (
                <span className="text-12 text-fg-faint">Rank unknown</span>
              )}
            </div>
          </div>
          <div className="mt-2 flex min-w-0 items-center gap-2">
            <Champs e={t.e} />
            <p className="min-w-0 truncate text-13 text-fg-sub">{t.f}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}

function PlayerName({ e, onOpenProfile }: { e: Encounter; onOpenProfile?: OpenProfile | undefined }) {
  const { gameName, tagLine } = e.riotId
  const text = (
    <>
      {gameName}
      <span className="font-normal text-fg-faint">#{tagLine}</span>
    </>
  )
  const cls = 'min-w-0 truncate text-left font-semibold text-fg'
  return onOpenProfile ? (
    <button
      type="button"
      title={`${gameName}#${tagLine}`}
      aria-label={`View ${gameName}#${tagLine}'s profile`}
      onClick={() => onOpenProfile(e.riotId)}
      className={cn(cls, 'cursor-pointer hover:underline')}
    >
      {text}
    </button>
  ) : (
    <span title={`${gameName}#${tagLine}`} className={cls}>
      {text}
    </span>
  )
}

/** Their summoner icon; scraped rows without one show their initial instead of a hole. */
function PlayerIcon({ e, size = 24 }: { e: Encounter; size?: number }) {
  return e.profileIconId === null ? (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className="grid shrink-0 place-items-center rounded-fc bg-raised-2 label-caps text-11 text-fg-sub seam"
    >
      {e.riotId.gameName.slice(0, 1)}
    </span>
  ) : (
    <ProfileIcon iconId={e.profileIconId} size={size} className="shrink-0" />
  )
}

function GamesFigure({ e }: { e: Encounter }) {
  return (
    <span className="text-right font-label text-16 leading-tight font-bold text-fg">
      {e.games}
      {/* Phone's 44px column: "incl. 1 remake" breaks onto two lines instead of running under the name. */}
      <small className="block font-sans text-11 leading-tight font-normal text-fg-faint md:whitespace-nowrap">
        {e.remakes ? `incl. ${e.remakes} ${e.remakes === 1 ? 'remake' : 'remakes'}` : 'games'}
      </small>
    </span>
  )
}

/** Owner's win rate, a win/loss split bar and the W–L; a faint dash when there's no decided game on that side. */
function Rec({ wins, losses, games }: { wins: number; losses: number; games: number }) {
  const n = wins + losses
  if (!games || !n)
    return (
      <span className="text-fg-faint" title={games ? 'Only remakes on this side' : undefined}>
        –<span className="sr-only">{games ? ' only remakes' : ' none'}</span>
      </span>
    )
  const p = Math.round((wins / n) * 100)
  return (
    // Phone: "71% 5–2" with the bar wrapped underneath; md+: one line, % · bar · W–L.
    <span className="inline-flex flex-wrap items-center gap-x-[5px] gap-y-1 whitespace-nowrap md:flex-nowrap">
      <span className="font-semibold">{p}%</span>
      <span
        aria-hidden="true"
        className="inline-flex h-1.5 w-11 shrink-0 overflow-hidden rounded-[3px] bg-seam max-md:order-3"
      >
        <span className="h-full bg-win grow-in" style={{ width: `${p}%` }} />
        <span className="h-full bg-loss grow-in" style={{ width: `${100 - p}%` }} />
      </span>
      <span aria-hidden="true" className="basis-full max-md:order-2 md:hidden" />
      <span className="text-12 text-fg-faint max-md:order-1">
        {wins}–{losses}
        <span className="sr-only">
          {' '}
          ({wins} {wins === 1 ? 'win' : 'wins'}, {losses} {losses === 1 ? 'loss' : 'losses'})
        </span>
      </span>
    </span>
  )
}

/** Up to 3 champion icons (most played first) then "+n". */
function Champs({ e }: { e: Encounter }) {
  const more = e.champions.length - 3
  return (
    <span className="flex shrink-0 items-center gap-[3px]">
      {e.champions.slice(0, 3).map((c) => (
        <ChampionIcon
          key={c.championId}
          championId={c.championId}
          name={c.championName}
          size={24}
          link={{
            href: champHref(c.championId),
            name: `${c.championName} · ${c.games} ${c.games === 1 ? 'game' : 'games'}`,
          }}
        />
      ))}
      {more > 0 && <span className="ml-0.5 text-11 text-fg-faint">+{more}</span>}
      <span className="sr-only">{e.champions.map((c) => c.championName).join(', ')}</span>
    </span>
  )
}
