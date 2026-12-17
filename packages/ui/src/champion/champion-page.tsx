import { type BuildVariant, type MergedBuild, type PatchStat, type Role, resolveBuildVariants } from '@towerdive/shared'
import { ChevronDown } from 'lucide-react'
import { Popover } from 'radix-ui'
import { Fragment, type ReactNode, useState } from 'react'
import { useRunesImport } from '../client/import-ui.tsx'
import { CountUp } from '../components/count-up.tsx'
import { Icon } from '../components/icon.tsx'
import { IconLink } from '../components/icon-link.tsx'
import { Panel } from '../components/panel.tsx'
import { Art, SplashBand } from '../components/riot-art.tsx'
import { ShareButton } from '../components/share-button.tsx'
import { ROLE_ORDER, roleLabel } from '../lib/format.ts'
import { SHARD, SHARD_ROWS, shardIconPath } from '../lib/shards.ts'
import { itemHref, runeHref, shardHref } from '../lib/slug.ts'
import { cn } from '../lib/utils.ts'
import { TopNav } from '../profile/nav.tsx'
import { NoData, pc } from '../stats/parts.tsx'
import { type Navigate, NavigateContext } from '../tiers/parts.tsx'
import { BuildSwitcher } from './build-switcher.tsx'
import { ItemsPanel, SlotsPanel } from './stats-panels.tsx'
import { type PatchStart, TrendPanel } from './trend-panel.tsx'

type Skill = 'Q' | 'W' | 'E' | 'R'

/** Data Dragon names/art for the ids a champion's builds use, resolved server-side for one patch. */
export type ChampionStatic = {
  /** Data Dragon version the art URLs use, e.g. "16.24.1". */
  version: string
  champion: { id: string; key: number; name: string; title: string }
  items: Record<number, string>
  /** Data Dragon tags per item ("CriticalStrike", "OnHit"…), for playstyle build names. */
  itemTags: Record<number, string[]>
  runes: Record<number, { name: string; icon: string }>
  /** Rune ids per style, one array per slot row (keystones first). */
  trees: Record<number, number[][]>
  spells: Record<number, { name: string; image: string }>
  abilities: Record<Skill, { name: string; image: string }>
}

export type ChampionPageProps = {
  data: ChampionStatic
  builds: MergedBuild[]
  role: Role
  onRole: (role: Role) => void
  /** Optional initial build variant id (e.g. from `?build=...`). */
  initialBuild?: string | undefined
  /** The Matchups panel for `role`, beside Items by buy slot under the build. */
  matchups?: ReactNode
  onNavigate?: Navigate | undefined
  /** Games and wins per stored patch for every role (the newest two), from `/builds/:key`. */
  patches?: PatchStat[] | undefined
  /** When each patch went live, to mark the boundary on the trend charts. */
  patchStarts?: PatchStart[] | undefined
}

const SOURCE_NAME: Record<MergedBuild['sources'][number]['source'], string> = {
  ugg: 'u.gg',
  opgg: 'op.gg',
  blitz: 'Blitz',
  lolalytics: 'lolalytics',
  deeplol: 'deeplol',
  riot: 'Riot',
}
const CDN = 'https://ddragon.leagueoflegends.com/cdn'

/** Normalise pick/game counts: 71000 → "71k", 20063 → "20.1k", 738 → "738". */
export const formatPicks = (n: number) =>
  n >= 1_000_000
    ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
    : n >= 1000
      ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`
      : String(n)
const count = formatPicks
const winRate = (wins: number, games: number) => (games ? `${((100 * wins) / games).toFixed(1)}%` : '–')
/** Win rate at 52%+ reads as strong (blue); below stays neutral. */
const strong = (wins: number, games: number) => games > 0 && wins / games >= 0.52

export function Wr({ wins, games, className }: { wins: number; games: number; className?: string }) {
  return (
    <span className={cn('font-semibold', strong(wins, games) && 'text-win', className)}>{winRate(wins, games)}</span>
  )
}

/** Keys an icon list by position: the same id can repeat (a starter of two Doran's Rings, two of one rune). */
const keyed = (xs: ReactNode[]) =>
  // biome-ignore lint/suspicious/noArrayIndexKey: position is identity, ids repeat
  xs.map((x, i) => <Fragment key={i}>{x}</Fragment>)

export function useArt(d: ChampionStatic, onNavigate?: Navigate) {
  const v = `${CDN}/${d.version}/img`
  return {
    // Items, runes and shards open their stats page (ring + name tip); tree icons and spells don't.
    item: (id: number, size = 32, decorative?: boolean, tabIndex?: number) => {
      const name = d.items[id]
      const icon = (
        <Icon
          src={`${v}/item/${id}.png`}
          name={name ?? `Item ${id}`}
          size={size}
          decorative={decorative}
          title={!name}
        />
      )
      return name ? (
        <IconLink href={itemHref(id, name)} name={name} size={size} onNavigate={onNavigate} tabIndex={tabIndex}>
          {icon}
        </IconLink>
      ) : (
        icon
      )
    },
    rune: (id: number, size = 32, className?: string) => {
      const rune = d.runes[id]
      const isTree = id in d.trees
      const icon = (
        <Icon
          className={className}
          src={`${CDN}/img/${rune?.icon}`}
          name={rune?.name ?? `Rune ${id}`}
          size={size}
          round
          title={!rune || isTree}
        />
      )
      return rune && !isTree ? (
        <IconLink
          href={runeHref(id, rune.name)}
          name={rune.name}
          size={size}
          onNavigate={onNavigate}
          className="rounded-full"
        >
          {icon}
        </IconLink>
      ) : (
        icon
      )
    },
    shard: (id: number, size = 32, className?: string) => (
      <IconLink
        href={shardHref(id)}
        name={SHARD[id] ?? `Shard ${id}`}
        size={size}
        onNavigate={onNavigate}
        className="rounded-full"
      >
        <Icon
          className={className}
          src={`${CDN}/img/${shardIconPath(id)}`}
          name={SHARD[id] ?? `Shard ${id}`}
          size={size}
          round
          title={false}
        />
      </IconLink>
    ),
    spell: (id: number, size = 32) => (
      <Icon src={`${v}/spell/${d.spells[id]?.image}`} name={d.spells[id]?.name ?? `Spell ${id}`} size={size} />
    ),
    ability: (s: Skill, size = 24) => (
      <Icon key={s} src={`${v}/spell/${d.abilities[s].image}`} name={`${s}: ${d.abilities[s].name}`} size={size} />
    ),
  }
}
export type ArtFns = ReturnType<typeof useArt>

function Sample({ wins, games }: { wins: number; games: number }) {
  return (
    <span className="ml-auto flex shrink-0 items-center gap-1.5 text-right whitespace-nowrap">
      <Wr wins={wins} games={games} />
      <span className="text-12 text-fg-faint">· {count(games)} games</span>
    </span>
  )
}

/* ── Header ── */

function Header({ d, build }: { d: ChampionStatic; build: MergedBuild | undefined }) {
  return (
    <section
      aria-label="Champion"
      data-enter=""
      className="flex flex-wrap items-center gap-4 px-4 pt-6 md:px-10 md:pt-10"
    >
      <Art
        src={`${CDN}/${d.version}/img/champion/${d.champion.id}.png`}
        fallback={d.champion.name.slice(0, 2)}
        size={72}
        eager
        imgClassName="scale-110"
        className="rounded-fc bg-raised-2 seam"
      />
      <div className="min-w-0">
        <h1 className="font-label text-30 leading-[0.95] font-bold md:text-40">{d.champion.name}</h1>
        <p className="mt-1 text-13 text-fg-faint">
          {build
            ? `${roleLabel[build.role]} · Patch ${build.patch} · Emerald+ · All regions`
            : `${d.champion.title} · Emerald+ · All regions`}
        </p>
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-5">
        {build && (
          <dl className="flex flex-wrap gap-5">
            <div>
              <dt className="label-caps text-11 text-fg-faint">Win rate</dt>
              <dd className="font-label text-24 leading-tight font-bold">
                <CountUp value={winRate(build.wins, build.games)} />
              </dd>
            </div>
            <div>
              <dt className="label-caps text-11 text-fg-faint">Games</dt>
              <dd className="font-label text-24 leading-tight font-bold">
                <CountUp value={count(build.games)} />
              </dd>
            </div>
          </dl>
        )}
        <ShareButton
          title={
            build ? `${d.champion.name} ${roleLabel[build.role]} build · towerdive` : `${d.champion.name} · towerdive`
          }
        />
      </div>
      {build && build.sources.length > 0 && <SourcesMenu build={build} />}
    </section>
  )
}

/** One "Sources" trigger with the summed sample; the popover lists each source's patch, games and share. */
function SourcesMenu({ build }: { build: MergedBuild }) {
  const total = build.sources.reduce((s, x) => s + x.games, 0)
  const old = build.sources.filter((s) => s.patch !== build.patch).length
  const sources = [...build.sources].sort((a, b) => b.games - a.games)
  const sites = build.sources.filter((s) => s.source !== 'riot').length
  const crawler = sites < build.sources.length
  // The Riot crawler is our own match sample, not a site: "4 sites + Riot crawler".
  const label = [sites ? `${sites} ${sites === 1 ? 'site' : 'sites'}` : '', crawler ? 'Riot crawler' : '']
    .filter(Boolean)
    .join(' + ')
  return (
    <div className="basis-full">
      <Popover.Root>
        <Popover.Trigger className="inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] bg-raised px-2 py-0.5 text-12 text-fg-sub seam hover:border-seam-strong hover:bg-raised-2 data-[state=open]:bg-raised-2">
          <span className="font-semibold text-fg">Sources</span>
          <span>
            {label} · {build.patch}
            {old > 0 && <span className="text-warn"> · {old} on last patch</span>} · {count(total)} games
          </span>
          <ChevronDown className="size-3.5 text-fg-faint" aria-hidden="true" />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            align="start"
            sideOffset={6}
            collisionPadding={8}
            aria-label="Data sources"
            className="z-50 w-[300px] max-w-[calc(100vw-16px)] rounded-fc bg-raised p-1 seam data-[state=open]:animate-[fc-fade-in_150ms_ease-out]"
          >
            <p className="px-3 pt-2 pb-1.5 text-11 text-fg-faint">
              Merged from {label}, weighted by games. Samples overlap, so the total isn't real games.
            </p>
            <ul>
              {sources.map((s) => {
                const share = total ? (100 * s.games) / total : 0
                return (
                  <li key={s.source} className="flex flex-col gap-1 rounded-[4px] px-3 py-2">
                    <span className="flex items-baseline gap-2 text-13">
                      <span className="font-medium text-fg">{SOURCE_NAME[s.source]}</span>
                      <span className={cn('text-12', s.patch === build.patch ? 'text-fg-faint' : 'text-warn')}>
                        {s.patch}
                        {s.patch !== build.patch && ' · last patch'}
                      </span>
                      <span className="ml-auto text-12 text-fg-sub tabular-nums">
                        {count(s.games)} games · {Math.round(share)}%
                      </span>
                    </span>
                    <span className="h-1 overflow-hidden rounded-full bg-seam">
                      <span className="block h-full rounded-full bg-accent" style={{ width: `${share}%` }} />
                    </span>
                  </li>
                )
              })}
            </ul>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  )
}

/* ── Roles ── */

function RoleCards({ builds, role, onRole }: { builds: MergedBuild[]; role: Role; onRole: (r: Role) => void }) {
  const total = builds.reduce((s, b) => s + b.games, 0)
  return (
    <nav
      aria-label="Role"
      data-enter=""
      className="grid grid-cols-5 gap-2 px-4 max-sm:auto-cols-[120px] max-sm:grid-flow-col max-sm:grid-cols-none max-sm:overflow-x-auto md:px-10"
    >
      {ROLE_ORDER.map((r) => {
        const b = builds.find((x) => x.role === r)
        const on = r === role
        return (
          <button
            key={r}
            type="button"
            disabled={!b}
            aria-pressed={on}
            onClick={() => onRole(r)}
            // Inline so the accent border always beats the seam utility's border shorthand.
            style={on ? { borderColor: 'var(--color-accent)' } : undefined}
            className="flex cursor-pointer flex-col gap-0.5 rounded-fc bg-raised px-3 py-2.5 text-left seam transition-colors duration-150 hover:border-seam-strong hover:bg-raised-2 disabled:cursor-default disabled:opacity-50"
          >
            <span className={cn('label-caps text-13', on && 'text-accent')}>{roleLabel[r]}</span>
            {b ? (
              <>
                <Wr wins={b.wins} games={b.games} />
                <span className="text-12 text-fg-faint">
                  {count(b.games)} games · {Math.round((100 * b.games) / total)}% of picks
                </span>
              </>
            ) : (
              <span className="text-12 text-fg-faint">No data</span>
            )}
          </button>
        )
      })}
    </nav>
  )
}

/* ── Sections ── */

/** Canonical League client 3×3 stat shard layout: Offense, Flex, Defense. */
const SHARD_CLIENT_GRID: Record<(typeof SHARD_ROWS)[number], readonly [number, number, number]> = {
  offense: [5008, 5005, 5007],
  flex: [5008, 5010, 5001],
  defense: [5011, 5013, 5001],
}

function RuneStatLines({ r, on }: { r: { wins: number; games: number } | undefined; on: boolean }) {
  const has = Boolean(r?.games)
  return (
    <>
      <span
        className={cn(
          'text-11 leading-tight whitespace-nowrap max-sm:text-10',
          on && r && strong(r.wins, r.games)
            ? 'font-semibold text-win'
            : on
              ? 'font-semibold text-fg'
              : 'text-fg-faint',
        )}
      >
        {has && r ? `${pc((100 * r.wins) / r.games)} WR` : '–'}
      </span>
      <span className="text-10 leading-tight whitespace-nowrap text-fg-faint">
        {has && r ? formatPicks(r.games) : '\u00A0'}
      </span>
    </>
  )
}

export function RunesBody({
  b,
  d,
  art,
  pageIdx,
  onPage,
  stats = true,
  compact = false,
}: {
  b: MergedBuild
  d: ChampionStatic
  art: ArtFns
  pageIdx: number
  onPage: (idx: number) => void
  /** Per-rune win rate / picks under each icon (off in the champ select companion, client-style). */
  stats?: boolean
  /** Champ select companion: the page summary as plain text (no card inside its card), 12px floor. */
  compact?: boolean
}) {
  const pages = b.runes.slice(0, 3)
  const activeIdx = pageIdx < pages.length ? pageIdx : 0
  const active = pages[activeIdx]
  if (!active) return <NoData />
  const v = active.value
  const primaryName = d.runes[v.primaryStyle]?.name ?? 'Primary'
  const subName = d.runes[v.subStyle]?.name ?? 'Secondary'
  const keystoneId = v.perks[0] ?? v.primaryStyle
  const pickShare = active.score > 0 ? Math.round(active.score * 100) : null

  // Standalone stats per rune (any page) and per shard slot (lolalytics, Blitz).
  const single = new Map(b.runeStats.filter((r) => !r.value.shard).map((r) => [r.value.id, r]))
  const shardStat = new Map(b.runeStats.filter((r) => r.value.shard).map((r) => [`${r.value.shard}:${r.value.id}`, r]))
  const showWr = stats && b.runeStats.length > 0

  const tree = (style: number, rows: number[][], keystones: boolean, extra?: ReactNode) => (
    <div className="min-w-0">
      <div className="mb-2 flex items-center gap-2 text-13 font-semibold">
        {art.rune(style, 24)}
        <span className="truncate">{d.runes[style]?.name}</span>
      </div>
      <div className={cn('flex flex-col', showWr ? 'gap-2' : 'gap-2.5')}>
        {rows.map((row, i) => (
          <div key={row.join()} className="flex justify-around gap-1">
            {row.map((id) => {
              const on = v.perks.includes(id)
              const r = single.get(id)
              return (
                <span key={id} className="flex min-w-0 flex-col items-center gap-[3px] text-center">
                  <span className={cn('rounded-full', on && 'outline-2 outline-offset-1 outline-accent')}>
                    {/* Keystones drop to 32px on phones so four fit in half the panel. */}
                    {keystones && i === 0
                      ? art.rune(id, 40, cn('max-sm:!size-8', !on && 'opacity-25 grayscale'))
                      : art.rune(id, 32, !on ? 'opacity-25 grayscale' : undefined)}
                  </span>
                  {showWr && <RuneStatLines r={r} on={on} />}
                </span>
              )
            })}
          </div>
        ))}
      </div>
      {extra}
    </div>
  )

  const shardsGrid = (
    <section aria-label="Stat shards" className="mt-3 flex flex-col gap-2 pt-3 seam-t">
      {SHARD_ROWS.map((slot, idx) => (
        <div key={slot} className="flex justify-around gap-1">
          {SHARD_CLIENT_GRID[slot].map((id) => {
            const on = v.shards[idx] === id
            const r = shardStat.get(`${slot}:${id}`)
            return (
              <span key={`${slot}-${id}`} className="flex min-w-0 flex-col items-center gap-[3px] text-center">
                <span className={cn('rounded-full', on && 'outline-2 outline-offset-1 outline-accent')}>
                  {art.shard(id, 24, !on ? 'opacity-25 grayscale' : undefined)}
                </span>
                {showWr && <RuneStatLines r={r} on={on} />}
              </span>
            )
          })}
        </div>
      ))}
    </section>
  )

  return (
    <div className="p-4">
      {pages.length > 1 && (
        <nav aria-label="Rune pages" className="mb-3 flex flex-wrap gap-2">
          {pages.map((p, i) => {
            const on = i === activeIdx
            const ks = p.value.perks[0] ?? p.value.primaryStyle
            const ksIcon = d.runes[ks]?.icon
            const subIcon = d.runes[p.value.subStyle]?.icon
            const ksName = d.runes[ks]?.name ?? `Page ${i + 1}`
            return (
              <button
                key={`${p.value.primaryStyle}-${p.value.subStyle}-${p.value.perks.join('-')}`}
                type="button"
                aria-pressed={on}
                onClick={() => onPage(i)}
                style={on ? { borderColor: 'var(--color-accent)' } : undefined}
                className={cn(
                  'flex cursor-pointer items-center gap-2 rounded-fc bg-raised-2 px-2.5 py-1.5 text-left seam transition-colors duration-150 hover:border-seam-strong',
                  on && 'bg-accent/10',
                )}
              >
                <span className="relative flex shrink-0 items-center">
                  {ksIcon && (
                    <Icon src={`${CDN}/img/${ksIcon}`} name={ksName} size={26} round decorative title={false} />
                  )}
                  {subIcon && (
                    <span className="-ml-1.5 mt-3 rounded-full bg-ground p-[1px] seam">
                      <Icon
                        src={`${CDN}/img/${subIcon}`}
                        name={d.runes[p.value.subStyle]?.name ?? ''}
                        size={14}
                        round
                        decorative
                        title={false}
                      />
                    </span>
                  )}
                </span>
                <span className="flex flex-col leading-tight">
                  <span className="text-12 font-semibold whitespace-nowrap">
                    <Wr wins={p.wins} games={p.games} /> <span className="font-normal text-fg-faint">WR</span>
                  </span>
                  <span className="text-11 text-fg-faint whitespace-nowrap">{formatPicks(p.games)} picks</span>
                </span>
              </button>
            )
          })}
        </nav>
      )}

      {compact ? (
        <div className="mb-3 grid gap-1.5">
          <span className="label-caps text-12 text-fg-faint">
            Runes · {primaryName} + {subName}
          </span>
          <div className="flex flex-wrap items-end gap-x-4.5 gap-y-1">
            <span className="grid gap-0.5">
              <span className="label-caps text-12 text-fg-faint">Win rate</span>
              <b className="font-label text-20 leading-none font-bold tabular-nums">
                <Wr wins={active.wins} games={active.games} />
              </b>
            </span>
            <span className="grid gap-0.5">
              <span className="label-caps text-12 text-fg-faint">Games</span>
              <b className="font-label text-20 leading-none font-bold tabular-nums">{formatPicks(active.games)}</b>
            </span>
            <span className="text-12 text-fg-faint">
              {activeIdx === 0 ? 'Most played page' : `Alt page ${activeIdx + 1}`}
              {pickShare != null ? ` · ${pickShare}% pick` : ''}
            </span>
          </div>
        </div>
      ) : (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-fc bg-raised-2 px-3 py-2 seam">
          <div className="flex min-w-0 items-center gap-2.5">
            {art.rune(keystoneId, 28)}
            <div className="min-w-0 leading-tight">
              <div className="truncate text-13 font-semibold">
                {primaryName} + {subName}
              </div>
              <div className="text-11 text-fg-faint">
                {activeIdx === 0 ? 'Most played page' : `Alt page ${activeIdx + 1}`}
                {pickShare != null ? ` · ${pickShare}% pick` : ''}
              </div>
            </div>
          </div>
          <dl className="flex shrink-0 items-center gap-4">
            <div className="text-right">
              <dt className="label-caps text-10 text-fg-faint">Win rate</dt>
              <dd className="font-label text-20 leading-tight font-bold">
                <Wr wins={active.wins} games={active.games} />
              </dd>
            </div>
            <div className="text-right">
              <dt className="label-caps text-10 text-fg-faint">Games</dt>
              <dd className="font-label text-20 leading-tight font-bold">{formatPicks(active.games)}</dd>
            </div>
          </dl>
        </div>
      )}

      {showWr && (
        <p className="mb-2.5 text-11 text-fg-faint">
          Top: <strong className="font-semibold text-fg">WR</strong> · Bottom:{' '}
          <strong className="font-semibold text-fg">Picks</strong> (standalone, any page)
        </p>
      )}

      <div className="grid grid-cols-2 gap-4 max-sm:gap-2">
        {tree(v.primaryStyle, d.trees[v.primaryStyle] ?? [], true)}
        {tree(v.subStyle, (d.trees[v.subStyle] ?? []).slice(1), false, shardsGrid)}
      </div>
    </div>
  )
}

function SpellsBody({ b, art }: { b: MergedBuild; art: ArtFns }) {
  if (!b.spells.length) return <NoData />
  return (
    <div>
      {b.spells.slice(0, 2).map((o) => (
        <div key={o.value.join()} className="flex min-w-0 items-center gap-2.5 px-4 py-2.5 not-first:seam-t">
          <div className="flex gap-1">{keyed(o.value.map((id) => art.spell(id)))}</div>
          <Sample wins={o.wins} games={o.games} />
        </div>
      ))}
    </div>
  )
}

/** Core path with the top boots as the 2nd buy when it has none (same rule as the imported item set, import-map fullBuild). */
export function itemPath(b: MergedBuild): number[] {
  const path = [...(b.coreItems[0]?.value ?? [])]
  const boots = b.boots[0]?.value
  const bootIds = new Set(b.boots.map((o) => o.value))
  if (boots && !path.some((id) => bootIds.has(id))) path.splice(Math.min(1, path.length), 0, boots)
  return path
}

type ItemOption = { id: number; wins: number; games: number }
/** 4th / 5th / situational options after the core path (top 3 each). */
export function itemOptions(b: MergedBuild, slots: MergedBuild['itemSlots'], path: number[]): [string, ItemOption[]][] {
  // itemSlots count non-boots items, so the core path's items fill slots 1-3 and 4th/5th follow.
  const slot = (k: number) =>
    slots
      .filter((r) => r.value.slot === k)
      .sort((x, y) => y.games - x.games)
      .slice(0, 3)
      .map((r) => ({ id: r.value.item, wins: r.wins, games: r.games }))
  const situational = b.situationalItems
    .filter((o) => !path.includes(o.value))
    .slice(0, 3)
    .map((o) => ({ id: o.value, wins: o.wins, games: o.games }))
  return [
    ['4th item', slot(4)],
    ['5th item', slot(5)],
    ['Situational', situational],
  ]
}

/** One option card (4th / 5th / situational): item, win rate, games. */
export function ItemOptionCard({ label, rows, art }: { label: string; rows: ItemOption[]; art: ArtFns }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-fc bg-raised-2 p-2.5 seam">
      <span className="label-caps text-11 text-fg-faint">{label}</span>
      {rows.length === 0 && <span className="text-12 text-fg-faint">No data</span>}
      {rows.map((r) => (
        <div key={r.id} className="flex items-center gap-2 text-13">
          {art.item(r.id, 24)}
          <Wr wins={r.wins} games={r.games} className="ml-auto" />
          <span className="text-12 text-fg-faint">{count(r.games)}</span>
        </div>
      ))}
    </div>
  )
}

/** Blitz-style build path: starter → core path (top boots as 2nd buy when the path has none), then 4th / 5th / situational options. */
function ItemsBody({ b, slots, art }: { b: MergedBuild; slots: MergedBuild['itemSlots']; art: ArtFns }) {
  const core = b.coreItems[0]
  const starter = b.starterItems[0]?.value ?? []
  const path = itemPath(b)
  if (!path.length && !starter.length) return <NoData />
  const cards = itemOptions(b, slots, path)
  const arrow = (c: string) => (
    <span aria-hidden="true" className="text-12 text-fg-faint">
      {c}
    </span>
  )
  return (
    <div className="flex flex-col gap-3.5 p-4">
      <div className="flex flex-wrap items-end gap-x-2.5 gap-y-3">
        {starter.length > 0 && (
          <>
            <div className="flex flex-col gap-1">
              <span className="label-caps text-11 text-fg-faint">Starter</span>
              <div className="flex gap-1">{keyed(starter.map((id) => art.item(id, 30)))}</div>
            </div>
            {path.length > 0 && <span className="pb-2">{arrow('→')}</span>}
          </>
        )}
        {path.length > 0 && (
          <div className="flex flex-col gap-1">
            <span className="label-caps text-11 text-fg-faint">Core path</span>
            <div className="flex items-center gap-1">
              {path.map((id, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: position is identity
                <Fragment key={i}>
                  {i > 0 && arrow('›')}
                  {art.item(id, 36)}
                </Fragment>
              ))}
            </div>
          </div>
        )}
        {core && (
          <div className="ml-auto text-right">
            <Wr wins={core.wins} games={core.games} className="block font-label text-20 leading-tight" />
            <span className="text-12 text-fg-faint">{count(core.games)} games</span>
          </div>
        )}
      </div>
      <div className="grid grid-cols-3 gap-2.5 max-sm:grid-cols-1">
        {cards.map(([label, rows]) => (
          <ItemOptionCard key={label} label={label} rows={rows} art={art} />
        ))}
      </div>
    </div>
  )
}

function SkillsBody({ b, art }: { b: MergedBuild; art: ArtFns }) {
  const o = b.skillOrder[0]
  if (!o) return <NoData />
  const lv = o.value.levels
  return (
    <div className="flex flex-col gap-2.5 p-4">
      <div className="overflow-x-auto">
        <div
          role="img"
          aria-label={`Skill order by level: ${lv.join(' ')}`}
          className="grid gap-[3px]"
          // Min width = label column + every level at 18px + gaps, so a long order scrolls instead of clipping.
          style={{ gridTemplateColumns: `28px repeat(${lv.length}, minmax(13px, 1fr))`, minWidth: 28 + lv.length * 16 }}
        >
          <span />
          {lv.map((_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: level numbers are positional
            <span key={i} className="text-center text-10 text-fg-faint">
              {i + 1}
            </span>
          ))}
          {(['Q', 'W', 'E', 'R'] as const).map((s) => (
            <Row key={s} s={s} lv={lv} art={art} />
          ))}
        </div>
      </div>
      <span className="text-12 text-fg-faint">
        <Wr wins={o.wins} games={o.games} /> · {count(o.games)} games
      </span>
    </div>
  )
}

function Row({ s, lv, art }: { s: Skill; lv: Skill[]; art: ArtFns }) {
  return (
    <>
      <span className="flex items-center">{art.ability(s)}</span>
      {lv.map((x, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: one cell per level
          key={i}
          className={cn(
            'flex aspect-square items-center justify-center rounded-[3px] bg-raised-2 font-label text-12 font-semibold',
            x === s && (s === 'R' ? 'bg-warn/22 text-fg' : 'bg-accent/22 text-fg'),
          )}
        >
          {x === s ? s : ''}
        </span>
      ))}
    </>
  )
}

function Glance({ b, art }: { b: MergedBuild; art: ArtFns }) {
  const rune = b.runes[0]?.value
  const group = (label: string, body: ReactNode) => (
    <div className="flex flex-col gap-1.5">
      <span className="label-caps text-11 text-fg-faint">{label}</span>
      <div className="flex items-center gap-1">{body}</div>
    </div>
  )
  return (
    <Panel title="Build at a glance">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4 p-4">
        {rune && group('Runes', keyed([art.rune(rune.perks[0] ?? rune.primaryStyle), art.rune(rune.subStyle, 24)]))}
        {b.spells[0] && group('Spells', keyed(b.spells[0].value.map((id) => art.spell(id, 24))))}
        {b.coreItems[0] && group('Core', keyed(b.coreItems[0].value.map((id) => art.item(id))))}
        {b.skillOrder[0] &&
          group(
            'Skills',
            <span className="font-label text-16 leading-none font-bold">
              {b.skillOrder[0].value.maxOrder.join(' › ')}
            </span>,
          )}
      </div>
    </Panel>
  )
}

/** Phone: a panel whose header row folds its body. */
function Fold({
  title,
  open,
  aside,
  children,
}: {
  title: string
  open?: boolean
  aside?: ReactNode
  children: ReactNode
}) {
  return (
    <details open={open} className="group overflow-hidden rounded-fc bg-raised seam">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 bg-raised-2 px-4 label-caps text-13 seam-b [&::-webkit-details-marker]:hidden">
        {title}
        <span className="flex items-center gap-2.5">
          {aside}
          <ChevronDown aria-hidden="true" className="size-4 text-fg-faint transition-transform group-open:rotate-180" />
        </span>
      </summary>
      {children}
    </details>
  )
}

/** Project a selected BuildVariant onto a MergedBuild view so Runes/Items/Skills/Spells/Glance render that variant. */
export function projectVariant(b: MergedBuild, v: BuildVariant | undefined): MergedBuild {
  if (!v) return b
  const opt = <T,>(value: T) => ({ games: v.games, wins: v.wins, score: v.pickRate || 1, value })
  return {
    ...b,
    runes: v.runes ? [opt(v.runes)] : b.runes,
    spells: v.spells ? [opt(v.spells)] : b.spells,
    starterItems: v.starterItems.length ? [opt(v.starterItems)] : b.starterItems,
    coreItems: v.coreItems.length ? [opt(v.coreItems)] : b.coreItems,
    boots: v.boots.length ? v.boots.map(opt) : b.boots,
    situationalItems: v.situationalItems.length ? v.situationalItems.map(opt) : b.situationalItems,
    skillOrder: v.skillOrder ? [opt(v.skillOrder)] : b.skillOrder,
  }
}

export function ChampionPage({
  data,
  builds,
  role,
  onRole,
  initialBuild,
  matchups,
  onNavigate,
  patches = [],
  patchStarts,
}: ChampionPageProps) {
  const art = useArt(data, onNavigate)
  const b = builds.find((x) => x.role === role)
  const resolved = b ? resolveBuildVariants(b, data) : { standard: [], otp: [], all: [] }
  const defaultVariantId =
    (initialBuild && resolved.all.some((v) => v.id === initialBuild) ? initialBuild : resolved.standard[0]?.id) ?? ''
  const scopeKey = `${data.champion.id}:${role}:${initialBuild ?? ''}`
  const [picked, setPicked] = useState<{ scope: string; id: string } | null>(null)
  const selectedVariantId = picked?.scope === scopeKey ? picked.id : defaultVariantId

  const activeVariant = resolved.all.find((v) => v.id === selectedVariantId) ?? resolved.standard[0]
  const viewBuild = b ? projectVariant(b, activeVariant) : undefined

  const styles = viewBuild?.runes[0]
    ? `${data.runes[viewBuild.runes[0].value.primaryStyle]?.name} · ${data.runes[viewBuild.runes[0].value.subStyle]?.name}`
    : undefined
  // Desktop only: auto-import status row + build-switch sync (null on web, or without a build).
  const imp = useRunesImport(b, data)
  const handleSelectVariant = (v: BuildVariant) => {
    setPicked({ scope: scopeKey, id: v.id })
    imp?.importVariant(v.id)
  }
  const showSwitcher = resolved.standard.length > 1 || resolved.otp.length > 0
  const runesTitle = activeVariant ? `Runes · ${activeVariant.name}` : 'Runes'
  const noopPage = () => {}
  return (
    <NavigateContext value={onNavigate}>
      <div className="min-h-dvh">
        <TopNav onNavigate={onNavigate} />
        <main className="mx-auto flex min-w-0 max-w-[1440px] flex-col gap-4">
          <div className="relative isolate flex flex-col gap-4 pb-2">
            <SplashBand championId={data.champion.id} />
            <Header d={data} build={b} />
            <RoleCards builds={builds} role={role} onRole={onRole} />
          </div>
          {!b || !viewBuild ? (
            <div className="px-4 md:px-10">
              <Panel title="Builds">
                <p className="p-4 text-fg-sub">
                  No {roleLabel[role]} builds for {data.champion.name} yet. They refresh every 4 hours.
                </p>
              </Panel>
            </div>
          ) : (
            <>
              {/* lg+: 280px Blitz-style left rail + 2-column detail area (Runes+Skills | Spells+Items) */}
              <div
                className={cn(
                  'grid items-start gap-5 px-10 pb-6 max-lg:hidden',
                  showSwitcher ? 'grid-cols-[280px_minmax(0,1fr)]' : 'grid-cols-1',
                )}
              >
                {showSwitcher && (
                  <BuildSwitcher
                    championName={data.champion.name}
                    standard={resolved.standard}
                    otp={resolved.otp}
                    selectedId={activeVariant?.id ?? ''}
                    onSelect={handleSelectVariant}
                    renderRune={(id, size) => art.rune(id, size)}
                    renderItem={(id, size) => art.item(id, size)}
                  />
                )}
                <div className="grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] items-start gap-5">
                  <Panel title={runesTitle} aside={styles}>
                    {imp?.row}
                    <RunesBody b={viewBuild} d={data} art={art} pageIdx={0} onPage={noopPage} />
                  </Panel>
                  <div className="flex flex-col gap-5">
                    <Panel title="Summoner spells">
                      <SpellsBody b={viewBuild} art={art} />
                    </Panel>
                    <Panel title="Items">
                      <ItemsBody b={viewBuild} slots={b.itemSlots} art={art} />
                    </Panel>
                    <Panel title="Skill order" aside={viewBuild.skillOrder[0]?.value.maxOrder.join(' › ')}>
                      <SkillsBody b={viewBuild} art={art} />
                    </Panel>
                  </div>
                </div>
              </div>
              {/* below lg: horizontal build switcher, glance, then foldable details */}
              <div className="flex flex-col gap-4 px-4 pb-4 md:px-10 lg:hidden">
                {showSwitcher && (
                  <BuildSwitcher
                    championName={data.champion.name}
                    standard={resolved.standard}
                    otp={resolved.otp}
                    selectedId={activeVariant?.id ?? ''}
                    onSelect={handleSelectVariant}
                    renderRune={(id, size) => art.rune(id, size)}
                    renderItem={(id, size) => art.item(id, size)}
                  />
                )}
                <Glance b={viewBuild} art={art} />
                <Fold title={runesTitle} open aside={styles}>
                  {imp?.row}
                  <RunesBody b={viewBuild} d={data} art={art} pageIdx={0} onPage={noopPage} />
                </Fold>
                <Fold title="Spells">
                  <SpellsBody b={viewBuild} art={art} />
                </Fold>
                <Fold title="Items">
                  <ItemsBody b={viewBuild} slots={b.itemSlots} art={art} />
                </Fold>
                <Fold title="Skill order">
                  <SkillsBody b={viewBuild} art={art} />
                </Fold>
              </div>
            </>
          )}
          {/* lg+: two columns per row — buy slot | matchups, then item win rates | patch & trend */}
          <div className="flex flex-col gap-4 px-4 pb-6 md:px-10 lg:gap-5">
            <div className={cn('grid gap-4 lg:items-start lg:gap-5', b && 'lg:grid-cols-2')}>
              {b && <SlotsPanel b={b} item={art.item} />}
              {matchups}
            </div>
            {b && (
              <div className="grid gap-4 lg:grid-cols-2 lg:items-start lg:gap-5">
                <ItemsPanel b={b} item={art.item} name={(id) => data.items[id] ?? `Item ${id}`} />
                <TrendPanel
                  patches={patches.filter((p) => p.role === role)}
                  history={b.history}
                  patchStarts={patchStarts}
                />
              </div>
            )}
          </div>
        </main>
      </div>
    </NavigateContext>
  )
}
