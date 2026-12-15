import type { Favourite, FavouritePresence, Presence } from '@towerdive/shared'
import { DropdownMenu } from 'radix-ui'
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react'
import { TowerMark } from '../components/brand.tsx'
import { rankName } from '../lib/format.ts'
import { liveHref } from '../lib/my-account.ts'
import { TIER_COLOUR } from '../lib/tier-colour.ts'
import { cn } from '../lib/utils.ts'
import { favouriteKey, useAccount } from './account-context.tsx'
import { PlayerIcon, profileHref } from './avatar.tsx'
import { type FavouriteRow, MENU_FAVOURITES, presenceText, sortFavourites } from './favourites-order.ts'
import { ROW_KEY, useFavouriteReorder, useRowGlide } from './favourites-reorder.ts'

/** ⋮⋮ (two dot columns), the reorder grip; also used in Settings → Favourites. */
export function GripIcon() {
  return (
    <svg viewBox="0 0 8 12" width="8" height="12" aria-hidden="true" className="fill-current">
      {[1.5, 6, 10.5].flatMap((y) => [
        <circle key={`a${y}`} cx="1.5" cy={y} r="1.2" />,
        <circle key={`b${y}`} cx="6.5" cy={y} r="1.2" />,
      ])}
    </svg>
  )
}

/**
 * Presence on the avatar's bottom-right (decision 3 A): hollow = towerdive desktop open, League client closed
 * ("Online"); solid = League client open too. 9px, a 2px `raised` ring. aria-hidden (the row's name says the status).
 */
export function PresenceDot({ presence }: { presence: Presence }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'absolute -right-0.5 -bottom-0.5 size-[9px] rounded-full shadow-[0_0_0_2px_var(--color-raised)]',
        presence.state === 'online' ? 'border-[1.5px] border-live bg-raised' : 'bg-live',
      )}
    />
  )
}

const APEX = new Set(['MASTER', 'GRANDMASTER', 'CHALLENGER'])
/** "Diamond II"; apex tiers without the division ("Master"), as the mock shows them. */
const rankLabel = (rank: NonNullable<Favourite['rank']>) =>
  APEX.has(rank.tier) ? rankName({ tier: rank.tier, division: null }) : rankName(rank)

/** Tier-coloured rank text (decision 6 C); "Unranked" faint. */
export function RankText({ rank, className }: { rank: Favourite['rank']; className?: string }) {
  return rank ? (
    <span className={className} style={{ color: TIER_COLOUR[rank.tier] }}>
      {rankLabel(rank)}
    </span>
  ) : (
    <span className={cn('text-fg-faint', className)}>Unranked</span>
  )
}

/** Keys that just went into a game (not on the first presence answer): their avatar rings once. */
function useEnteredGame(rows: FavouriteRow[], presence: FavouritePresence | null) {
  const [pings, setPings] = useState<ReadonlySet<string>>(new Set())
  const prev = useRef<Map<string, string | null> | null>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: compares each new presence answer with the last
  useEffect(() => {
    if (!presence) return
    const now = new Map(rows.map((r) => [r.key, r.presence?.state ?? null]))
    const before = prev.current
    prev.current = now
    if (!before) return
    const entered = rows.filter((r) => r.presence?.state === 'inGame' && before.get(r.key) !== 'inGame')
    if (entered.length) setPings(new Set(entered.map((r) => r.key)))
  }, [presence])
  useEffect(() => {
    if (!pings.size) return
    const t = setTimeout(() => setPings(new Set()), 900)
    return () => clearTimeout(t)
  }, [pings])
  return pings
}

/**
 * Account menu favourites (approved mock 2026-12-15): "FAVOURITES · N ONLINE" + View all, then up to 5 one-line rows
 * (36px, 44px on phones): avatar (towerdive badge top-left, presence dot bottom-right), name #tag, tier-coloured
 * rank, status right, ⋮⋮ grip. Online first by activity, then the manual order; a drag or Alt+↑/↓ reorders the
 * manual order and the rows glide to their spot. In-game rows open the live game, the rest the profile.
 */
export function MenuFavourites({
  favourites,
  presence,
  go,
}: {
  favourites: Favourite[]
  /** null until the first answer: rows show rank only. */
  presence: FavouritePresence | null
  go: (href: string) => void
}) {
  const { reorderFavourites } = useAccount()
  const labelId = useId()
  const list = useRef<HTMLDivElement>(null)
  const manual = favourites.map(favouriteKey)
  const byKey = new Map(favourites.map((f) => [favouriteKey(f), f]))
  const reorder = useFavouriteReorder({
    keys: manual,
    list,
    save: (keys) => void reorderFavourites(keys),
    nameOf: (k) => byKey.get(k)?.riotId.gameName ?? '',
  })
  const ordered = reorder.order.flatMap((k) => byKey.get(k) ?? [])
  const all = sortFavourites(ordered, presence)
  const online = all.filter((r) => r.presence).length
  const rows = all.slice(0, MENU_FAVOURITES)
  const pings = useEnteredGame(all, presence)
  // Alt+↑/↓ re-renders the rows (a moved node loses focus): give it back to that row, or the same slot if it left the 5.
  const refocus = useRef<{ key: string; index: number } | null>(null)
  useEffect(() => {
    const want = refocus.current
    refocus.current = null
    if (!want || !list.current) return
    const rows = [...list.current.querySelectorAll<HTMLElement>(`[${ROW_KEY}]`)]
    const row = rows.find((r) => r.getAttribute(ROW_KEY) === want.key) ?? rows[Math.min(want.index, rows.length - 1)]
    if (row && document.activeElement !== row) row.focus()
  })
  useRowGlide(list)
  const now = Date.now()

  return (
    <DropdownMenu.Group aria-labelledby={labelId}>
      <div className="flex items-baseline justify-between px-3 pt-1.5 pb-0.5">
        <DropdownMenu.Label id={labelId} className="label-caps text-11 text-fg-faint">
          Favourites{online > 0 && ` · ${online} online`}
        </DropdownMenu.Label>
        {favourites.length > 0 && (
          <DropdownMenu.Item
            onSelect={() => go('/settings#settings-account')}
            aria-label={`View all favourites (${favourites.length})`}
            className="cursor-pointer rounded-[3px] py-1 text-12 text-fg-faint outline-none hover:text-fg-sub hover:underline data-[highlighted]:text-fg-sub data-[highlighted]:underline"
          >
            View all
          </DropdownMenu.Item>
        )}
      </div>
      {favourites.length === 0 ? (
        <p className="px-3 pt-0.5 pb-2.5 text-12 text-fg-faint">Star a profile to pin it here.</p>
      ) : (
        <div ref={list} className="relative pt-0.5 pb-1.5">
          {rows.map((r) => (
            <FavouriteMenuRow
              key={r.key}
              row={r}
              now={now}
              ping={pings.has(r.key)}
              dragging={reorder.draggingKey === r.key}
              position={manual.indexOf(r.key) + 1}
              total={manual.length}
              onOpen={() => {
                if (reorder.dragging.current) return
                const f = r.fav
                go(r.presence?.state === 'inGame' ? liveHref(f.platform, f.riotId) : profileHref(f.platform, f.riotId))
              }}
              ignoreSelect={() => reorder.dragging.current}
              onKeyDown={(e) => {
                if (e.altKey) refocus.current = { key: r.key, index: rows.indexOf(r) }
                reorder.onKeyDown(r.key)(e)
              }}
              grip={reorder.gripProps(r.key)}
            />
          ))}
        </div>
      )}
      <span className="sr-only" aria-live="polite">
        {reorder.said}
      </span>
    </DropdownMenu.Group>
  )
}

function FavouriteMenuRow({
  row,
  now,
  ping,
  dragging,
  position,
  total,
  onOpen,
  ignoreSelect,
  onKeyDown,
  grip,
}: {
  row: FavouriteRow
  now: number
  ping: boolean
  dragging: boolean
  position: number
  total: number
  onOpen: () => void
  ignoreSelect: () => boolean
  onKeyDown: (e: KeyboardEvent) => void
  grip: ReturnType<ReturnType<typeof useFavouriteReorder>['gripProps']>
}) {
  const { fav: f, presence: p } = row
  const name = `${f.riotId.gameName}#${f.riotId.tagLine}`
  const status = p ? presenceText(p, now) : null
  const inGame = p?.state === 'inGame'
  const opens = inGame ? 'Opens live game' : 'Opens profile'
  const label = [
    name,
    f.rank ? rankLabel(f.rank) : 'Unranked',
    status,
    f.towerdive && 'uses towerdive',
    `${opens}. Alt+Up or Alt+Down to reorder`,
  ]
    .filter(Boolean)
    .join(', ')
  return (
    <DropdownMenu.Item
      {...{ [ROW_KEY]: row.key }}
      aria-label={label}
      title={opens}
      onSelect={(e) => {
        if (ignoreSelect()) return e.preventDefault()
        onOpen()
      }}
      onKeyDown={onKeyDown}
      className={cn(
        'relative flex min-h-9 cursor-pointer items-center gap-2.5 rounded-[4px] bg-raised px-3 text-left outline-none hover:bg-seam focus-visible:bg-seam data-[highlighted]:bg-seam max-md:min-h-11',
        dragging && 'z-10 bg-seam shadow-[0_0_0_1px_var(--color-seam-strong)]',
      )}
    >
      <span className="relative grid size-6 shrink-0 max-md:size-7 [&>:first-child]:size-full!">
        <PlayerIcon iconId={f.profileIconId} name={f.riotId.gameName} size={24} />
        {f.towerdive && (
          <span
            aria-hidden="true"
            className="absolute -top-1 -left-1 grid size-3.5 place-items-center rounded-full bg-raised"
          >
            <TowerMark className="h-[9px] w-[6.4px]" />
          </span>
        )}
        {p && <PresenceDot presence={p} />}
        {ping && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -inset-1 animate-[fc-ping_900ms_ease-out_1_forwards] rounded-full border-2 border-live motion-reduce:hidden"
          />
        )}
      </span>
      <span className="flex min-w-0 flex-1 items-center gap-1.5">
        <span className="truncate text-13 font-semibold text-fg">
          {f.riotId.gameName}
          <span className="font-normal text-fg-faint">#{f.riotId.tagLine}</span>
        </span>
        <RankText rank={f.rank} className="shrink-0 text-12 whitespace-nowrap" />
      </span>
      {status && <span className="shrink-0 text-12 whitespace-nowrap text-fg-faint tabular-nums">{status}</span>}
      <button
        type="button"
        tabIndex={-1}
        aria-label={`Reorder ${name}, ${position} of ${total}. Alt+Up or Alt+Down to move`}
        title="Drag, or Alt+↑/↓"
        className="-mr-1 grid h-7 w-4 shrink-0 max-md:-mr-2 max-md:h-11 max-md:w-6 cursor-grab place-items-center rounded-[3px] text-fg-faint outline-none hover:text-fg-sub focus-visible:outline-2 focus-visible:outline-accent active:cursor-grabbing"
        {...grip}
      >
        <GripIcon />
      </button>
    </DropdownMenu.Item>
  )
}
