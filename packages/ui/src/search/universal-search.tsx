import {
  type Favourite,
  type PlatformSlug,
  type ProfileSuggestion,
  platformSlugSchema,
  type SearchIndexEntry,
} from '@towerdive/shared'
import { ChevronDown, Search, X } from 'lucide-react'
import {
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
} from 'react'
import { useAccount } from '../account/account-context.tsx'
import { profileHref as accountProfileHref, InitialAvatar } from '../account/avatar.tsx'
import { Art, ChampionIcon, ItemIcon, ProfileIcon } from '../components/riot-art.tsx'
import { platformLabel, rankName } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'
import { type Me, useMe } from '../tiers/me.ts'
import { useSearchEnv, useSearchIndex } from './env.tsx'
import { addRecent, readRecents, removeRecent } from './recents.ts'
import { readRegion, SEARCH_REGIONS, writeRegion } from './region.ts'
import { platformSlugOf, profileHref, type Row, rankRows, TYPE_LABEL } from './search-index.ts'

export type SearchHandle = { focus: () => void; fill: (text: string) => void }

/** A profile lookup slower than this is dropped: the typed Riot ID row is enough to go on. */
const LOOKUP_CUTOFF_MS = 300
const LOOKUP_DEBOUNCE_MS = 150
const MIN_LOOKUP_CHARS = 2
const ART = 'https://ddragon.leagueoflegends.com/cdn/img'
/** Stored-profile lookup results with the text they were asked for. */
const NO_PLAYERS = { q: '', list: [] as ProfileSuggestion[] }
const PLACEHOLDER = { home: 'Find a player, champion, item or rune…', palette: 'Find players, champions, items…' }

type Opt = { id: string; row: Row; me?: ProfileSuggestion | null | undefined; recent?: boolean; fav?: boolean }

const none = (): Promise<ProfileSuggestion[]> => Promise.resolve([])
const cutOff = (p: Promise<ProfileSuggestion[]>) =>
  Promise.race([p, new Promise<ProfileSuggestion[]>((r) => setTimeout(() => r([]), LOOKUP_CUTOFF_MS))])

function meRow(me: Me): Row {
  const slug = platformSlugOf(me.platform)
  return {
    key: 'me',
    type: 'player',
    id: 'me',
    name: `${me.gameName}#${me.tagLine}`,
    meta: platformLabel[me.platform] ?? '',
    icon: '',
    href: profileHref(slug, me.gameName, me.tagLine),
  }
}

/** A favourite as a player row; it opens its own region (critique P1: never the search region). */
function favRow(f: Favourite): Row {
  return {
    key: `fav:${f.platform}:${f.riotId.gameName}#${f.riotId.tagLine}`.toLowerCase(),
    type: 'player',
    id: `${f.riotId.gameName}#${f.riotId.tagLine}`,
    name: `${f.riotId.gameName}#${f.riotId.tagLine}`,
    meta: `${platformLabel[f.platform] ?? f.platform} · ${f.rank ? rankName(f.rank) : 'Unranked'}`,
    icon: f.profileIconId == null ? '' : String(f.profileIconId),
    href: accountProfileHref(f.platform, f.riotId),
  }
}
const SEARCH_FAVOURITES = 4

/**
 * The universal search: one hand-rolled ARIA combobox for profiles, champions, items, runes and stat shards.
 * `home` is the large box on the landing page; `palette` is the compact one inside the Ctrl K palette / phone full-screen search.
 */
export function UniversalSearch({
  variant,
  index: initialIndex,
  autoFocus,
  initialQuery = '',
  leading,
  onDone,
  interceptFocus,
  ref,
}: {
  variant: 'home' | 'palette'
  /** The static index when the page already has it (home); otherwise it loads on first focus. */
  index?: SearchIndexEntry[] | undefined
  autoFocus?: boolean | undefined
  initialQuery?: string | undefined
  /** Phone back button: sits left of the box on its own bar. */
  leading?: ReactNode
  /** Called after a row is opened (closes the palette). */
  onDone?: (() => void) | undefined
  /** Return true to take over a focus (home on a phone opens the full-screen search instead). */
  interceptFocus?: (() => boolean) | undefined
  ref?: Ref<SearchHandle> | undefined
}) {
  const env = useSearchEnv()
  const { index, failed, load } = useSearchIndex(initialIndex)
  const me = useMe()
  const { account } = useAccount()
  const favRows = (account?.favourites ?? []).slice(0, SEARCH_FAVOURITES).map(favRow)
  const uid = useId()
  const listId = `${uid}-list`
  const inputRef = useRef<HTMLInputElement>(null)
  const [q, setQ] = useState(initialQuery)
  const [region, setRegion] = useState<PlatformSlug>('euw')
  const [recents, setRecents] = useState<Row[]>([])
  const [players, setPlayers] = useState<{ q: string; list: ProfileSuggestion[] }>(NO_PLAYERS)
  const [meLoaded, setMeLoaded] = useState<{ key: string; info: ProfileSuggestion } | null>(null)
  const [focused, setFocused] = useState(false)
  const [active, setActive] = useState(0)
  const [tried, setTried] = useState(false)
  const isHome = variant === 'home'

  useImperativeHandle(ref, () => ({
    focus: () => inputRef.current?.focus(),
    fill: (text) => {
      setQ(text)
      inputRef.current?.focus()
    },
  }))

  // Storage is read after mount so server and first client render match.
  useEffect(() => {
    setRegion(readRegion())
    setRecents(readRecents())
  }, [])
  useEffect(() => {
    if (autoFocus) inputRef.current?.focus()
  }, [autoFocus])

  // Stored-profile lookup: 150ms debounce, 2+ chars, selected region, 300ms cut-off; failure leaves the typed ID row.
  useEffect(() => {
    const text = q.trim()
    if (text.length < MIN_LOOKUP_CHARS) return
    let stale = false
    const t = setTimeout(() => {
      cutOff(env.lookup(region, text).catch(none)).then((list) => !stale && setPlayers({ q: text, list }))
    }, LOOKUP_DEBOUNCE_MS)
    return () => {
      stale = true
      clearTimeout(t)
    }
  }, [q, region, env])

  // "You" card: the saved profile's icon and rank, fetched once the box is first used.
  const meKey = me && `${me.platform}/${me.gameName}#${me.tagLine}`
  // A stored row belongs to one Riot ID: when "me" changes it must not show under the new name.
  const meInfo = meLoaded && meLoaded.key === meKey ? meLoaded.info : null
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed on the Riot ID, not the `me` object identity
  useEffect(() => {
    if (!me || !focused || meInfo) return
    let stale = false
    env
      .lookupMe(platformSlugOf(me.platform), me.gameName, me.tagLine)
      .catch(() => null)
      .then((hit) => {
        if (!stale && hit && meKey) setMeLoaded({ key: meKey, info: hit })
      })
    return () => {
      stale = true
    }
  }, [meKey, focused, env])

  const text = q.trim()
  const typing = text.length > 0
  const { rows, idError } = typing ? rankRows(q, index, players, region) : { rows: [] as Row[], idError: null }
  const opts: Opt[] = typing
    ? rows.map((row, i) => ({ id: `${uid}-o${i}`, row }))
    : [
        ...(me ? [{ id: `${uid}-me`, row: meRow(me), me: meInfo }] : []),
        ...favRows.map((row, i) => ({ id: `${uid}-f${i}`, row, fav: true })),
        ...recents.map((row, i) => ({ id: `${uid}-r${i}`, row, recent: true })),
      ]
  const noMatch = typing && rows.length === 0 && !!index && !idError
  const loading = typing && !index && !failed
  const hasList = opts.length > 0 || noMatch || loading || (typing && (failed || !!idError))
  const open = hasList && (!isHome || focused)
  const cur = Math.min(active, Math.max(opts.length - 1, 0))
  // The region only matters once the text is a Riot ID or stored players are listed.
  const showChip = text.includes('#') || rows.some((r) => r.type === 'player')

  function choose(o: Opt) {
    if (!o.me && !o.fav && o.row.id !== 'me') setRecents(addRecent(o.row))
    setFocused(false)
    inputRef.current?.blur()
    env.navigate(o.row.href)
    onDone?.()
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return
    const n = opts.length
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!n) return
      e.preventDefault()
      if (isHome) setFocused(true)
      setActive((cur + (e.key === 'ArrowDown' ? 1 : n - 1)) % n)
    } else if (e.key === 'Enter') {
      const o = opts[cur]
      if (!o) {
        if (typing) setTried(true)
        return
      }
      e.preventDefault()
      choose(o)
    } else if (e.key === 'Escape' && isHome && focused) {
      setFocused(false)
    } else if (e.key === 'Delete' && !typing) {
      const o = opts[cur]
      if (o?.recent) {
        e.preventDefault()
        setRecents(removeRecent(o.row.key))
      }
    }
  }

  const list = (
    <div
      className={cn(
        'overflow-y-auto overscroll-contain bg-raised p-1.5 text-14 motion-safe:animate-[fc-drop-in_150ms_ease-out]',
        isHome
          ? 'absolute inset-x-0 top-[calc(100%+6px)] z-30 max-h-[min(70dvh,32rem)] rounded-fc seam'
          : 'mt-2 min-h-0 flex-1 max-md:mt-0 max-md:bg-ground md:max-h-[min(60dvh,28rem)] md:flex-none md:p-0',
      )}
    >
      {loading && (
        <p role="status" className="px-2.5 py-2 text-12 text-fg-faint">
          Loading champions, items and runes…
        </p>
      )}
      {typing && failed && !index && (
        <p role="status" className="flex items-center gap-2 px-2.5 py-2 text-12 text-fg-faint">
          Champions, items and runes didn’t load. Players still work.
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={load}
            className="label-caps text-12 text-accent hover:underline"
          >
            Try again
          </button>
        </p>
      )}
      {/* The listbox holds only options and groups; every other state is a sibling so screen readers read it as it is. */}
      <div id={listId} role="listbox" aria-label="Search results" onMouseDown={(e) => e.preventDefault()}>
        {!typing && opts[0]?.id.endsWith('-me') && (
          <YouCard
            opt={opts[0]}
            active={cur === 0}
            onPick={() => opts[0] && choose(opts[0])}
            onHover={() => setActive(0)}
          />
        )}
        {!typing && (favRows.length > 0 || recents.length > 0) && (
          // Decision 10 D: Favourites | Recent side by side from md, stacked below.
          <div className={cn(favRows.length > 0 && recents.length > 0 && 'md:grid md:grid-cols-2')}>
            {favRows.length > 0 && (
              // biome-ignore lint/a11y/useSemanticElements: a group inside a listbox; fieldset is not allowed there
              <div role="group" aria-label="Favourites" className="min-w-0">
                <p aria-hidden="true" className="px-2.5 pt-2 pb-1 label-caps text-11 text-fg-faint">
                  Favourites
                </p>
                {opts.flatMap((o, i) =>
                  o.fav ? (
                    <SearchRow
                      key={o.row.key}
                      opt={o}
                      active={cur === i}
                      onPick={() => choose(o)}
                      onHover={() => setActive(i)}
                    />
                  ) : (
                    []
                  ),
                )}
              </div>
            )}
            {recents.length > 0 && (
              // biome-ignore lint/a11y/useSemanticElements: a group inside a listbox; fieldset is not allowed there
              <div role="group" aria-label="Recent" className="min-w-0">
                <p aria-hidden="true" className="px-2.5 pt-2 pb-1 label-caps text-11 text-fg-faint">
                  Recent
                </p>
                {opts.flatMap((o, i) =>
                  o.recent ? (
                    <SearchRow
                      key={o.row.key}
                      opt={o}
                      active={cur === i}
                      onPick={() => choose(o)}
                      onHover={() => setActive(i)}
                      onRemove={() => setRecents(removeRecent(o.row.key))}
                    />
                  ) : (
                    []
                  ),
                )}
              </div>
            )}
          </div>
        )}
        {typing &&
          opts.map((o, i) => (
            <SearchRow
              key={o.row.key}
              opt={o}
              active={cur === i}
              onPick={() => choose(o)}
              onHover={() => setActive(i)}
            />
          ))}
      </div>
      {typing && idError && rows.length === 0 && (
        <p role={tried ? 'alert' : 'status'} className={cn('px-2.5 py-2 text-13', tried ? 'text-loss' : 'text-fg-sub')}>
          {idError}
        </p>
      )}
      {noMatch && (
        <div role="status" className="px-3.5 py-4.5 text-center">
          <h2 className="mb-1 font-label text-20 leading-tight font-bold">Nothing in the brush.</h2>
          <p className="mx-auto max-w-[44ch] text-13 text-fg-sub">
            No champion, item or rune matches “{text}”. Searching a player? Add the tag, like Name#EUW.
          </p>
        </div>
      )}
      {opts.length > 0 && (
        <div className="mt-1.5 flex gap-3.5 px-2.5 pt-2 pb-0.5 text-12 text-fg-faint seam-t max-md:hidden">
          <span>↑ ↓ move</span>
          <span>Enter open</span>
          <span>Esc close</span>
        </div>
      )}
    </div>
  )

  const box = (
    <div
      className={cn(
        'flex min-w-0 flex-1 items-center rounded-fc bg-raised seam hover:border-seam-strong focus-within:border-accent focus-within:hover:border-accent',
        isHome ? 'h-14 gap-2.5 px-3.5 text-17' : 'h-9 gap-2 px-2.5 text-14 max-md:h-10 max-md:text-16',
        idError && tried && 'border-loss hover:border-loss focus-within:border-loss',
      )}
    >
      <Search aria-hidden="true" className={cn('shrink-0 text-fg-faint', isHome ? 'size-4.5' : 'size-4')} />
      {showChip && (
        <label
          className={cn(
            'relative inline-flex shrink-0 items-center gap-1 rounded-[4px] bg-seam font-label font-bold tracking-[0.08em] text-fg focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent',
            isHome ? 'h-7.5 px-2 text-13' : 'h-6 px-1.5 text-12',
          )}
        >
          <span className="sr-only">Region</span>
          {region.toUpperCase()}
          <ChevronDown aria-hidden="true" className="size-3 opacity-70" />
          <select
            value={region}
            onChange={(e) => {
              const r = platformSlugSchema.safeParse(e.target.value)
              if (!r.success) return
              setRegion(r.data)
              writeRegion(r.data)
              setPlayers(NO_PLAYERS)
              inputRef.current?.focus()
            }}
            aria-label="Region"
            className="absolute inset-0 w-full cursor-pointer appearance-none opacity-0"
          >
            {SEARCH_REGIONS.map((r) => (
              <option key={r} value={r} className="bg-raised text-fg">
                {r.toUpperCase()}
              </option>
            ))}
          </select>
        </label>
      )}
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-label="Search players, champions, items and runes"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={open ? opts[cur]?.id : undefined}
        aria-describedby={open && opts[cur]?.recent ? `${uid}-del` : undefined}
        aria-invalid={idError && tried ? true : undefined}
        value={q}
        maxLength={40}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        placeholder={PLACEHOLDER[variant]}
        onChange={(e) => {
          setQ(e.target.value)
          setActive(0)
          setTried(false)
          setFocused(true)
        }}
        onFocus={(e) => {
          if (interceptFocus?.()) {
            e.currentTarget.blur()
            return
          }
          setFocused(true)
          load()
        }}
        onKeyDown={onKeyDown}
        className="h-full min-w-0 flex-1 bg-transparent text-fg text-ellipsis outline-none placeholder:text-fg-faint focus-visible:outline-none"
      />
      {isHome && !typing && (
        <span
          aria-hidden="true"
          className="shrink-0 rounded-[4px] px-1.5 text-12 leading-5 font-semibold text-fg-faint seam border-seam-strong max-sm:hidden"
        >
          /
        </span>
      )}
    </div>
  )

  return (
    <search
      className={cn('relative block w-full', !isHome && 'flex min-h-0 flex-1 flex-col')}
      onBlur={(e) => {
        if (isHome && !e.currentTarget.contains(e.relatedTarget)) setFocused(false)
      }}
    >
      {leading ? (
        <div className="flex items-center gap-1.5 max-md:p-2.5 max-md:seam-b">
          {leading}
          {box}
        </div>
      ) : (
        <div className="flex">{box}</div>
      )}
      <span id={`${uid}-del`} className="sr-only">
        Press Delete to remove the highlighted recent search.
      </span>
      {open && list}
    </search>
  )
}

const rankLine = (r: NonNullable<ProfileSuggestion['rank']>) => {
  const games = r.wins + r.losses
  return `${rankName(r)} · ${r.lp} LP${games ? ` · ${Math.round((100 * r.wins) / games)}% this season` : ''}`
}

function YouCard({
  opt,
  active,
  onPick,
  onHover,
}: {
  opt: Opt
  active: boolean
  onPick: () => void
  onHover: () => void
}) {
  const [name, tag] = opt.row.name.split('#')
  const info = opt.me
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: keys are handled by the combobox input
    <div
      id={opt.id}
      role="option"
      tabIndex={-1}
      aria-selected={active}
      onClick={onPick}
      onPointerMove={onHover}
      className={cn(
        'm-1 flex min-h-11 cursor-pointer items-center gap-3 rounded-fc p-3 seam',
        active ? 'bg-seam' : 'bg-raised-2',
      )}
    >
      {info ? (
        <ProfileIcon iconId={info.profileIconId} size={44} className="rounded-full!" />
      ) : (
        <span
          aria-hidden="true"
          className="grid size-11 shrink-0 place-items-center rounded-full bg-seam label-caps text-16 text-fg-sub"
        >
          {(name ?? '?').slice(0, 1)}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block label-caps text-11 text-fg-faint">You</span>
        <span className="block truncate font-label text-20 leading-tight font-bold">
          {name}
          <span className="text-fg-faint">#{tag}</span>
        </span>
        <span className="block truncate text-12 text-fg-sub">
          {info ? (info.rank ? rankLine(info.rank) : 'Unranked') : opt.row.meta}
        </span>
      </span>
      <span className="shrink-0 label-caps text-12 text-fg-faint">
        Open <span aria-hidden="true">›</span>
      </span>
    </div>
  )
}

function SearchRow({
  opt,
  active,
  onPick,
  onHover,
  onRemove,
}: {
  opt: Opt
  active: boolean
  onPick: () => void
  onHover: () => void
  onRemove?: (() => void) | undefined
}) {
  const { row } = opt
  const [name, tag] = row.type === 'player' ? row.name.split('#') : [row.name, undefined]
  return (
    <div role="presentation" className="relative">
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: keys are handled by the combobox input */}
      <div
        id={opt.id}
        role="option"
        tabIndex={-1}
        aria-selected={active}
        onClick={onPick}
        onPointerMove={onHover}
        className={cn(
          'flex min-h-11 cursor-pointer items-center gap-2.5 rounded-[4px] px-2.5 py-1.5',
          active && 'bg-seam',
          onRemove && 'pr-11 max-md:pr-12',
        )}
      >
        <RowIcon row={row} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-semibold">
            {opt.recent || row.typed ? row.name.split('#')[0] : name}
            {tag !== undefined && <span className="font-normal text-fg-faint">#{tag}</span>}
          </span>
          <span className="truncate text-12 text-fg-faint">
            {opt.recent ? `${TYPE_LABEL[row.type]} · ${row.meta}` : row.meta}
          </span>
        </span>
        {!opt.recent && !row.typed && (
          <span
            className={cn(
              'shrink-0 rounded-[3px] px-1.5 label-caps text-11 leading-[18px] text-fg-sub',
              active ? 'bg-seam-strong' : 'bg-seam',
            )}
          >
            {TYPE_LABEL[row.type]}
          </span>
        )}
      </div>
      {onRemove && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Remove ${row.name} from recent searches`}
          onMouseDown={(e) => e.preventDefault()}
          onClick={onRemove}
          className="absolute top-1/2 right-1 grid size-9 max-md:size-11 -translate-y-1/2 place-items-center rounded-[4px] text-fg-faint hover:bg-seam hover:text-fg"
        >
          <X aria-hidden="true" className="size-3.5" />
        </button>
      )}
    </div>
  )
}

function RowIcon({ row }: { row: Row }) {
  const size = 28
  if (row.type === 'champion') return <ChampionIcon championId={row.icon} name={row.name} size={size} />
  if (row.type === 'item') return <ItemIcon itemId={Number(row.icon)} size={size} />
  if (row.type === 'player')
    return row.typed ? (
      <span
        aria-hidden="true"
        className="grid shrink-0 place-items-center rounded-[4px] bg-seam text-fg-faint"
        style={{ width: size, height: size }}
      >
        <Search className="size-4" />
      </span>
    ) : row.icon === '' ? (
      <InitialAvatar name={row.name} size={size} className="bg-seam text-fg-sub" />
    ) : (
      <ProfileIcon iconId={Number(row.icon)} size={size} className="rounded-full!" />
    )
  return (
    <Art src={`${ART}/${row.icon}`} fallback={row.name.slice(0, 2)} size={size} className="rounded-full bg-raised-2" />
  )
}
