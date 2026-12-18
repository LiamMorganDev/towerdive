import {
  type HistoryRecord,
  type MatchDetail,
  type MatchSummary,
  type QueueFilter,
  queueFilterOf,
} from '@towerdive/shared'
import { Check, ChevronDown } from 'lucide-react'
import { Popover } from 'radix-ui'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Button } from '../components/button.tsx'
import { Panel } from '../components/panel.tsx'
import { Placement } from '../components/placement.tsx'
import { ResultMark } from '../components/result-mark.tsx'
import { ChampionIcon } from '../components/riot-art.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { type KitArt, SpellsRunes, useKitArt } from '../components/spells-runes.tsx'
import {
  ago,
  duration,
  games,
  pct,
  QUEUE_FILTER_ORDER,
  queueFilterLabel,
  queueLabel,
  roleLabel,
} from '../lib/format.ts'
import { cn } from '../lib/utils.ts'
import { AppLink, champHref, type Navigate, Segmented } from '../tiers/parts.tsx'
import { Items, MatchDetailView, type OpenProfile } from './match-detail.tsx'

const PAGE = 20

const th = 'py-2 pr-3 text-left label-caps text-11 font-semibold text-fg-faint first:pl-4 last:pr-4'
const td = 'py-2.5 pr-3 align-middle seam-t first:pl-4 last:pr-4'

export type LoadMatchDetail = (match: MatchSummary) => Promise<MatchDetail>

/** Dynamic queue filter options in canonical order; empty when the player has 0 or 1 distinct queue group. */
export function queueFilterOptions(matches: MatchSummary[]): { value: QueueFilter; label: string }[] {
  const present = new Set<QueueFilter>()
  for (const m of matches) present.add(queueFilterOf(m.queue))
  if (present.size <= 1) return []
  return QUEUE_FILTER_ORDER.filter((k) => k === 'ALL' || present.has(k)).map((value) => ({
    value,
    label: queueFilterLabel[value],
  }))
}

export function filterMatchesByQueue(matches: MatchSummary[], filter: QueueFilter): MatchSummary[] {
  return filter === 'ALL' ? matches : matches.filter((m) => queueFilterOf(m.queue) === filter)
}

export type ChampionOption = { championId: string; championName: string; games: number }

/** Champions played in `matches`, most games first (ties by name). */
export function championFilterOptions(matches: MatchSummary[]): ChampionOption[] {
  const byId = new Map<string, ChampionOption>()
  for (const m of matches) {
    const o = byId.get(m.championId)
    if (o) o.games++
    else byId.set(m.championId, { championId: m.championId, championName: m.championName, games: 1 })
  }
  return [...byId.values()].sort((a, b) => b.games - a.games || a.championName.localeCompare(b.championName))
}

export function filterMatchesByChampion(matches: MatchSummary[], championId: string | null): MatchSummary[] {
  return championId ? matches.filter((m) => m.championId === championId) : matches
}

/**
 * Total games (incl. remakes) and decided W/L under the queue + champion filter: from every stored game (`record`) when
 * the server sends it, else from the listed (newest 100) matches.
 */
export function recordSummary(
  matches: MatchSummary[],
  record: readonly HistoryRecord[] = [],
  filter: QueueFilter = 'ALL',
  championId: string | null = null,
): { total: number; wins: number; losses: number } {
  if (record.length > 0) {
    const out = { total: 0, wins: 0, losses: 0 }
    for (const r of record) {
      if (filter !== 'ALL' && queueFilterOf(r.queue) !== filter) continue
      if (championId && r.championId !== championId) continue
      out.total += r.games
      out.wins += r.wins
      out.losses += r.losses
    }
    return out
  }
  let wins = 0
  let losses = 0
  for (const m of matches) {
    if (m.result === 'WIN') wins++
    else if (m.result === 'LOSS') losses++
  }
  return { total: matches.length, wins, losses }
}

/** Win rate over the newest `n` decided (non-remake) games of a newest-first list; null with none decided. */
export function recentWinRate(matches: MatchSummary[], n = 20): { games: number; wins: number } | null {
  const decided = matches.filter((m) => m.result !== 'REMAKE').slice(0, n)
  return decided.length ? { games: decided.length, wins: decided.filter((m) => m.result === 'WIN').length } : null
}

/** Champion meta line: desktop shows role (or "—" on role-less modes); phone folds queue in since Result collapses. */
export function rowMetaText(m: Pick<MatchSummary, 'queue' | 'role'>): { desktop: string; mobile: string } {
  const queue = queueLabel[m.queue]
  return {
    desktop: m.role ? roleLabel[m.role] : '—',
    mobile: m.role ? `${queue} · ${roleLabel[m.role]}` : queue,
  }
}

/** MatchHistory's table, same columns and row height, while the profile loads. */
export function MatchHistorySkeleton() {
  return (
    <Panel id="history-h" title="Match history" busy aside={<Skeleton className="h-7 w-56 max-sm:w-40" />}>
      <table aria-hidden="true" className="w-full border-collapse">
        <thead className="max-sm:hidden">
          <tr>
            <th className={th}>Result</th>
            <th className={th}>Champion</th>
            <th className={`${th} w-[7.5rem]`}>KDA</th>
            <th className={`${th} w-[5.5rem]`}>CS</th>
            <th className={`${th} w-[13.5rem] max-xl:hidden`}>Items</th>
            <th className={`${th} text-right`}>Game</th>
            <th className={`${th} w-9`} />
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: 10 }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder rows
            <tr key={i}>
              <td className={`${td} w-[116px] max-sm:w-8 max-sm:pr-0`}>
                <Skeleton className="h-3.5 w-12 max-sm:w-3" />
                <Skeleton className="mt-1.5 h-2.5 w-16 max-sm:hidden" />
              </td>
              <td className={td}>
                <span className="flex items-center gap-2.5">
                  <Skeleton className="size-7 shrink-0 rounded-[4px]" />
                  <span className="flex flex-col gap-1.5">
                    <Skeleton className="h-3.5 w-16" />
                    <Skeleton className="h-2.5 w-10" />
                  </span>
                </span>
              </td>
              <td className={td}>
                <Skeleton className="h-3.5 w-16" />
                <Skeleton className="mt-1.5 h-2.5 w-20" />
              </td>
              <td className={`${td} max-sm:hidden`}>
                <Skeleton className="h-3.5 w-8" />
                <Skeleton className="mt-1.5 h-2.5 w-12" />
              </td>
              <td className={`${td} max-xl:hidden`}>
                <span className="flex gap-1">
                  {Array.from({ length: 7 }, (_, j) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: item slots are positional
                    <Skeleton key={j} className={cn('size-6', j === 6 && 'ml-1.5')} />
                  ))}
                </span>
              </td>
              <td className={td}>
                <Skeleton className="ml-auto h-3.5 w-10" />
                <Skeleton className="mt-1.5 ml-auto h-2.5 w-12" />
              </td>
              <td className={`${td} w-9 max-sm:pr-2`}>
                <span className="block size-7" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  )
}

export function MatchHistory({
  matches,
  record,
  targetMatch,
  asOf,
  loadDetail,
  onOpenProfile,
  onNavigate,
}: {
  matches: MatchSummary[]
  /** Every stored game's record (header figures); the list stays the newest 100. */
  record?: readonly HistoryRecord[] | undefined
  targetMatch?: string | undefined
  asOf: string
  loadDetail?: LoadMatchDetail | undefined
  onOpenProfile?: OpenProfile | undefined
  onNavigate?: Navigate | undefined
}) {
  const [filter, setFilter] = useState<QueueFilter>('ALL')
  const [champion, setChampion] = useState<string | null>(null)
  const [count, setCount] = useState(PAGE)
  const [announcement, setAnnouncement] = useState('')

  const options = queueFilterOptions(matches)
  const hasFilter = filter === 'ALL' || options.some((o) => o.value === filter)
  const activeFilter: QueueFilter = hasFilter ? filter : 'ALL'

  useEffect(() => {
    if (!hasFilter) {
      setFilter('ALL')
      setCount(PAGE)
    }
  }, [hasFilter])

  const byQueue = filterMatchesByQueue(matches, activeFilter)
  const champOptions = championFilterOptions(byQueue)
  // Hidden when the player only has one champion on record; a pick the queue doesn't have reads as All.
  const showChampFilter = new Set(matches.map((m) => m.championId)).size > 1
  const activeChampion = champOptions.some((o) => o.championId === champion) ? champion : null
  const filtered = filterMatchesByChampion(byQueue, activeChampion)
  const limit =
    activeFilter === 'ALL' && targetMatch ? Math.max(count, filtered.findIndex((m) => m.id === targetMatch) + 1) : count
  const shown = filtered.slice(0, limit)
  const showFilter = options.length > 0
  const summary = recordSummary(filtered, record, activeFilter, activeChampion)
  const recent = recentWinRate(filtered)
  const art = useKitArt()

  const handleFilterChange = (next: QueueFilter) => {
    const nextQueue = filterMatchesByQueue(matches, next)
    const keep = activeChampion && nextQueue.some((m) => m.championId === activeChampion) ? activeChampion : null
    setFilter(next)
    setChampion(keep)
    setCount(PAGE)
    const name = keep && champOptions.find((o) => o.championId === keep)?.championName
    const nextFiltered = filterMatchesByChampion(nextQueue, keep)
    setAnnouncement(`Showing ${games(nextFiltered.length)} for ${queueFilterLabel[next]}${name ? `, ${name}` : ''}`)
  }

  const handleChampionChange = (next: string | null) => {
    setChampion(next)
    setCount(PAGE)
    const name = champOptions.find((o) => o.championId === next)?.championName ?? 'all champions'
    setAnnouncement(`Showing ${games(filterMatchesByChampion(byQueue, next).length)} for ${name}`)
  }

  const summaryNode = (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap',
        (showFilter || showChampFilter) && 'max-sm:hidden',
      )}
    >
      <span>{games(summary.total)}</span>
      <span aria-hidden="true">·</span>
      <span className="font-semibold text-win">{summary.wins}W</span>
      <span className="font-semibold text-loss">{summary.losses}L</span>
      {recent && (
        <>
          <span aria-hidden="true">·</span>
          <span title={`Win rate over the last ${games(recent.games)} (remakes left out)`}>
            Last {recent.games}:{' '}
            <span className={cn('font-semibold', recent.wins * 2 >= recent.games ? 'text-win' : 'text-loss')}>
              {pct(recent.wins, recent.games)}
            </span>
          </span>
        </>
      )}
    </span>
  )

  const aside =
    matches.length > 0 &&
    (showFilter || showChampFilter ? (
      <div className="flex max-w-full min-w-0 items-center justify-end gap-2.5">
        {summaryNode}
        {showFilter && (
          <Segmented value={activeFilter} onChange={handleFilterChange} label="Filter by queue" options={options} />
        )}
        {showChampFilter && (
          <ChampionFilter
            options={champOptions}
            total={byQueue.length}
            value={activeChampion}
            onChange={handleChampionChange}
          />
        )}
      </div>
    ) : (
      summaryNode
    ))

  return (
    <Panel id="history-h" title="Match history" aside={aside}>
      <span role="status" className="sr-only">
        {announcement}
      </span>
      {matches.length === 0 ? (
        <p className="p-4 text-fg-sub">No games on record yet. Play one, hit Refresh, and it lands here.</p>
      ) : (
        <>
          <table className="w-full border-collapse">
            <thead className="max-sm:sr-only">
              <tr>
                <th scope="col" className={th}>
                  Result
                </th>
                <th scope="col" className={th}>
                  Champion
                </th>
                <th scope="col" className={`${th} w-[7.5rem] max-sm:w-auto`}>
                  KDA
                </th>
                <th scope="col" className={`${th} w-[5.5rem] max-sm:hidden`}>
                  CS
                </th>
                <th scope="col" className={`${th} w-[13.5rem] max-xl:hidden`}>
                  Items
                </th>
                <th scope="col" className={`${th} text-right`}>
                  Game
                </th>
                <th scope="col" className={`${th} w-9`}>
                  <span className="sr-only">Details</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((m) => (
                <Row
                  key={m.id}
                  targeted={targetMatch === m.id}
                  m={m}
                  asOf={asOf}
                  window={matches}
                  art={art}
                  loadDetail={loadDetail}
                  onOpenProfile={onOpenProfile}
                  onNavigate={onNavigate}
                />
              ))}
            </tbody>
          </table>
          {limit < filtered.length && (
            <Button variant="ghost" className="w-full rounded-none seam-t" onClick={() => setCount(limit + PAGE)}>
              Show {Math.min(PAGE, filtered.length - limit)} more
            </Button>
          )}
        </>
      )}
    </Panel>
  )
}

function ChampionFilter({
  options,
  total,
  value,
  onChange,
}: {
  options: ChampionOption[]
  total: number
  value: string | null
  onChange: (championId: string | null) => void
}) {
  const [open, setOpen] = useState(false)
  const selected = options.find((o) => o.championId === value)
  const pick = (id: string | null) => {
    onChange(id)
    setOpen(false)
  }
  const item =
    'flex w-full cursor-pointer items-center gap-2.5 rounded-[4px] px-2.5 py-1.5 text-left text-13 text-fg-sub hover:bg-raised-2 hover:text-fg focus-visible:-outline-offset-2 aria-pressed:text-fg'
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label={`Filter by champion: ${selected?.championName ?? 'All champions'}`}
        className={cn(
          'inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-fc px-2 label-caps text-12 text-fg-sub seam transition-colors duration-150 hover:text-fg data-[state=open]:bg-raised',
          selected && 'text-fg',
        )}
      >
        {selected ? (
          <>
            <ChampionIcon championId={selected.championId} name={selected.championName} size={18} />
            <span className="max-w-24 truncate max-sm:sr-only">{selected.championName}</span>
          </>
        ) : (
          'All champs'
        )}
        <ChevronDown className="size-3.5 text-fg-faint" aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          collisionPadding={8}
          aria-label="Filter by champion"
          className="z-50 max-h-[min(22rem,var(--radix-popover-content-available-height))] w-60 max-w-[calc(100vw-16px)] overflow-y-auto rounded-fc bg-raised p-1 seam data-[state=open]:animate-[fc-fade-in_150ms_ease-out]"
        >
          <ul>
            <li>
              <button type="button" aria-pressed={!value} onClick={() => pick(null)} className={item}>
                <span className="grid size-6 shrink-0 place-items-center">
                  {!value && <Check className="size-4 text-accent" aria-hidden="true" />}
                </span>
                <span className="min-w-0 flex-1 truncate">All champions</span>
                <span className="text-12 text-fg-faint tabular-nums">{total}</span>
              </button>
            </li>
            {options.map((o) => (
              <li key={o.championId}>
                <button
                  type="button"
                  aria-pressed={value === o.championId}
                  onClick={() => pick(o.championId)}
                  className={item}
                >
                  <ChampionIcon
                    championId={o.championId}
                    name={o.championName}
                    size={24}
                    className={cn(value === o.championId && 'ring-1 ring-accent')}
                  />
                  <span className="min-w-0 flex-1 truncate">{o.championName}</span>
                  <span className="text-12 text-fg-faint tabular-nums">{o.games}</span>
                </button>
              </li>
            ))}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

function Row({
  targeted,
  m,
  asOf,
  window,
  art,
  loadDetail,
  onOpenProfile,
  onNavigate,
}: {
  targeted: boolean
  m: MatchSummary
  asOf: string
  window: MatchSummary[]
  art: KitArt | null
  loadDetail?: LoadMatchDetail | undefined
  onOpenProfile?: OpenProfile | undefined
  onNavigate?: Navigate | undefined
}) {
  const [open, setOpen] = useState(false)
  const [detail, setDetail] = useState<MatchDetail | null>(null)
  const [failed, setFailed] = useState(false)
  const toggle = () => {
    if (!loadDetail) return
    setOpen(!open)
    if (!open && !detail) {
      setFailed(false)
      loadDetail(m).then(setDetail, () => setFailed(true))
    }
  }
  const row = useRef<HTMLTableRowElement>(null)
  const reveal = useEffectEvent(() => {
    if (!open) toggle()
    row.current?.scrollIntoView({ block: 'start' })
  })
  useEffect(() => {
    if (targeted) reveal()
  }, [targeted])
  const min = m.durationSec / 60
  const detailId = `match-${m.id}`
  const ratio = m.deaths === 0 ? 'Perfect' : `${((m.kills + m.assists) / m.deaths).toFixed(1)} KDA`
  const meta = rowMetaText(m)
  return (
    <>
      <tr
        ref={row}
        onClick={toggle}
        className={cn(
          'scroll-mt-20 transition-colors duration-150',
          loadDetail && 'cursor-pointer',
          m.result === 'WIN' && 'bg-win/6 hover:bg-win/10',
          m.result === 'LOSS' && 'bg-loss/6 hover:bg-loss/10',
          m.result === 'REMAKE' && 'bg-fg-faint/10 text-fg-sub hover:bg-fg-faint/14',
        )}
      >
        <td className={`${td} w-[116px] max-sm:w-8 max-sm:pr-0`}>
          <ResultMark result={m.result} withLabel labelClassName="max-sm:sr-only" />
          <span className="mt-0.5 block truncate label-caps text-11 text-fg-faint max-sm:hidden">
            {queueLabel[m.queue]}
          </span>
        </td>
        {/* Phone: the champion column takes the leftover width and truncates, so the spells/runes cluster never widens the table past 390. */}
        <td className={`${td} max-sm:w-full max-sm:max-w-0`}>
          <span className="flex min-w-0 items-center gap-2.5">
            <span className="flex shrink-0 items-center gap-1">
              <ChampionIcon
                championId={m.championId}
                name={m.championName}
                size={32}
                link={{ href: champHref(m.championId, m.role), onNavigate, tabIndex: -1 }}
              />
              {m.spells && (
                <SpellsRunes
                  spells={m.spells}
                  keystone={m.keystone}
                  subStyle={m.subStyle}
                  art={art}
                  onNavigate={onNavigate}
                  tabIndex={-1}
                />
              )}
            </span>
            <span className="min-w-0 leading-tight">
              <AppLink
                href={champHref(m.championId, m.role)}
                onNavigate={onNavigate}
                onClick={(e) => e.stopPropagation()}
                className="block w-fit max-w-full truncate hover:underline"
              >
                {m.championName}
              </AppLink>
              <span className="block truncate text-12 text-fg-faint max-sm:hidden">{meta.desktop}</span>
              <span className="block truncate text-12 text-fg-faint sm:hidden">{meta.mobile}</span>
            </span>
          </span>
        </td>
        <td className={`${td} leading-tight`}>
          <span className="block font-semibold whitespace-nowrap">
            {m.kills} / {m.deaths} / {m.assists}
          </span>
          {/* A remake's 0/0/0 isn't a "Perfect" game, and it has no placement. */}
          {m.result !== 'REMAKE' && (
            <span className="flex items-center gap-1.5 text-12 whitespace-nowrap text-fg-faint">
              {ratio}
              <Placement player={m} />
            </span>
          )}
        </td>
        <td className={`${td} leading-tight max-sm:hidden`}>
          <span className="block">{m.cs}</span>
          <span className="block text-12 text-fg-faint">{(m.cs / min).toFixed(1)}/min</span>
        </td>
        <td className={`${td} max-xl:hidden`}>
          <Items items={m.items} size={24} onNavigate={onNavigate} tabIndex={-1} />
        </td>
        <td className={`${td} text-right leading-tight`}>
          <span className="block">{duration(m.durationSec)}</span>
          <span className="block text-12 whitespace-nowrap text-fg-faint">{ago(m.playedAt, asOf)}</span>
        </td>
        <td className={`${td} w-9 max-sm:pr-2`}>
          {loadDetail && (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={detailId}
              aria-label={`${open ? 'Hide' : 'Show'} details: ${m.championName}, ${m.result.toLowerCase()}`}
              onClick={(e) => {
                e.stopPropagation()
                toggle()
              }}
              className="grid size-7 place-items-center rounded-fc text-fg-faint hover:bg-raised-2 hover:text-fg"
            >
              <ChevronDown
                aria-hidden="true"
                className={cn('size-4 transition-transform duration-200', open && 'rotate-180')}
              />
            </button>
          )}
        </td>
      </tr>
      {open && (
        <tr id={detailId}>
          <td colSpan={7} aria-busy={(!detail && !failed) || undefined} className="bg-raised-2 p-0 seam-t">
            {/* One polite region for the whole load, so screen readers hear it start, land or fail. */}
            <span role="status" className="sr-only">
              {failed ? "Couldn't load this match" : detail ? 'Match loaded' : 'Loading match'}
            </span>
            {failed ? (
              <p className="p-4 text-13 text-fg-sub">
                Couldn't load this match.{' '}
                <button
                  type="button"
                  onClick={() => {
                    setFailed(false)
                    loadDetail?.(m).then(setDetail, () => setFailed(true))
                  }}
                  className="text-accent underline"
                >
                  Try again
                </button>
              </p>
            ) : (
              <MatchDetailView
                match={m}
                detail={detail}
                window={window}
                onOpenProfile={onOpenProfile}
                onNavigate={onNavigate}
              />
            )}
          </td>
        </tr>
      )}
    </>
  )
}
