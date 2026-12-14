import { type BuildVariant, type MergedBuild, type PatchStat, type Role, resolveBuildVariants } from '@towerdive/shared'
import { ChevronDown } from 'lucide-react'
import { Fragment, type ReactNode, useState } from 'react'
import { useRunesImport } from '../client/import-ui.tsx'
import { CountUp } from '../components/count-up.tsx'
import { Icon } from '../components/icon.tsx'
import { IconLink } from '../components/icon-link.tsx'
import { LowSampleTag } from '../components/low-sample.tsx'
import { Panel } from '../components/panel.tsx'
import { Art, SplashBand } from '../components/riot-art.tsx'
import { ShareButton } from '../components/share-button.tsx'
import { ROLE_ORDER, roleLabel } from '../lib/format.ts'
import { isLowSample, isStatsLow, LOW_SAMPLE, STATS_LOW_SAMPLE } from '../lib/sample.ts'
import { SHARD, SHARD_ROWS, shardIconPath } from '../lib/shards.ts'
import { itemHref, runeHref, shardHref } from '../lib/slug.ts'
import { cn } from '../lib/utils.ts'
import { TopNav } from '../profile/nav.tsx'
import { DISCLAIMER, NoData, pc } from '../stats/parts.tsx'
import { AppLink, type Navigate, NavigateContext } from '../tiers/parts.tsx'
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
  /** The Matchups panel for `role`, shown full width under the build. */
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
}
const CDN = 'https://ddragon.leagueoflegends.com/cdn'

/**
 * Item options to show in one block: always the top 3 (by weighted pick share `score`, fair across sources of
 * very different size), then up to 6 in total while an option has LOW_SAMPLE+ games and a 2%+ score.
 * Shown most-played first; `popular` marks a count at least twice the box's average.
 */
export function itemOptions<T extends { games: number; score: number }>(opts: T[]): (T & { popular: boolean })[] {
  const shown = opts.filter((o, i) => i < 3 || (o.games >= LOW_SAMPLE && o.score >= 0.02)).slice(0, 6)
  const avg = shown.reduce((s, o) => s + o.games, 0) / (shown.length || 1)
  return shown.map((o) => ({ ...o, popular: o.games >= 2 * avg })).sort((a, b) => b.games - a.games)
}

const count = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n))
const winRate = (wins: number, games: number) => (games ? `${((100 * wins) / games).toFixed(1)}%` : '–')
/** Win rate at 52%+ reads as strong (blue); below stays neutral. */
const strong = (wins: number, games: number) => games > 0 && wins / games >= 0.52

function Wr({ wins, games, className }: { wins: number; games: number; className?: string }) {
  return (
    <span className={cn('font-semibold', strong(wins, games) && 'text-win', className)}>{winRate(wins, games)}</span>
  )
}

/** Keys an icon list by position: the same id can repeat (a starter of two Doran's Rings, two of one rune). */
const keyed = (xs: ReactNode[]) =>
  // biome-ignore lint/suspicious/noArrayIndexKey: position is identity, ids repeat
  xs.map((x, i) => <Fragment key={i}>{x}</Fragment>)

function useArt(d: ChampionStatic, onNavigate?: Navigate) {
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
    shard: (id: number, size = 32) => (
      <IconLink
        href={shardHref(id)}
        name={SHARD[id] ?? `Shard ${id}`}
        size={size}
        onNavigate={onNavigate}
        className="rounded-full"
      >
        <Icon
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
type ArtFns = ReturnType<typeof useArt>

function Sample({ wins, games }: { wins: number; games: number }) {
  return (
    <span className="ml-auto flex shrink-0 items-center gap-1.5 text-right whitespace-nowrap">
      <Wr wins={wins} games={games} />
      <span className="text-12 text-fg-faint">· {count(games)} games</span>
      {isLowSample(games) && <LowSampleTag />}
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
      {build && (
        <ul aria-label="Data sources" className="flex basis-full flex-wrap gap-1.5">
          {build.sources.map((s) => (
            <li key={s.source} className="rounded-[3px] bg-raised px-2 py-0.5 text-12 text-fg-sub seam">
              {SOURCE_NAME[s.source]} · {s.patch}
              {s.patch !== build.patch && <span className="text-warn"> last patch</span>} · {count(s.games)} games
            </li>
          ))}
        </ul>
      )}
    </section>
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
            className="flex cursor-pointer flex-col gap-0.5 rounded-fc bg-raised px-3 py-2.5 text-left seam panel-rim transition-colors duration-150 hover:border-seam-strong hover:bg-raised-2 disabled:cursor-default disabled:opacity-50"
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

function RunesBody({ b, d, art }: { b: MergedBuild; d: ChampionStatic; art: ArtFns }) {
  const top = b.runes[0]
  if (!top) return <NoData />
  const v = top.value
  // Win rate of each rune on its own, any page (lolalytics, Blitz). Without it the panel stays as it was.
  const single = new Map(b.runeStats.filter((r) => !r.value.shard).map((r) => [r.value.id, r]))
  const showWr = b.runeStats.length > 0
  const tree = (style: number, rows: number[][], keystones: boolean) => (
    <div>
      <div className="mb-2 flex items-center gap-2 text-13 font-semibold">
        {art.rune(style, 24)}
        {d.runes[style]?.name}
      </div>
      <div className={cn('flex flex-col', showWr ? 'gap-1.5' : 'gap-2.5')}>
        {rows.map((row, i) => (
          <div key={row.join()} className="flex justify-around gap-1.5">
            {row.map((id) => {
              const on = v.perks.includes(id)
              const r = single.get(id)
              return (
                <span key={id} className="flex min-w-0 flex-col items-center gap-[3px] text-center">
                  <span
                    className={cn(
                      'rounded-full',
                      on ? 'outline-2 outline-offset-1 outline-accent' : 'opacity-25 grayscale',
                    )}
                  >
                    {/* Keystones drop to 32px on phones so four fit in half the panel. */}
                    {keystones && i === 0 ? art.rune(id, 40, 'max-sm:!size-8') : art.rune(id)}
                  </span>
                  {showWr && (
                    <>
                      <span
                        className={cn('text-11 leading-tight', (!on || isStatsLow(r?.games ?? 0)) && 'text-fg-faint')}
                      >
                        {r?.games ? pc((100 * r.wins) / r.games) : '–'}
                        <span className="sr-only">{r?.games ? ' win rate' : ' no data'}</span>
                      </span>
                      {r?.games && isStatsLow(r.games) ? <LowSampleTag short threshold={STATS_LOW_SAMPLE} /> : null}
                    </>
                  )}
                </span>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
  return (
    <div className="p-4">
      <div className="mb-3 flex items-baseline gap-3">
        <Wr wins={top.wins} games={top.games} className="font-label text-20 leading-none font-bold" />
        <span className="text-12 text-fg-faint">{count(top.games)} games with this page</span>
        {isLowSample(top.games) && <LowSampleTag />}
      </div>
      <div className="grid grid-cols-2 gap-4">
        {tree(v.primaryStyle, d.trees[v.primaryStyle] ?? [], true)}
        {tree(v.subStyle, (d.trees[v.subStyle] ?? []).slice(1), false)}
      </div>
      {showWr ? (
        <RuneExtras b={b} d={d} art={art} />
      ) : (
        <ul aria-label="Stat shards" className="mt-3 flex flex-wrap gap-1.5">
          {v.shards.map((s, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: shards repeat (e.g. two Adaptive Force); position is identity
            <li key={i} className="rounded-[3px] px-1.5 py-0.5 text-12 text-fg-sub seam">
              <AppLink href={shardHref(s)} className="hover:text-fg hover:underline">
                {SHARD[s] ?? `Shard ${s}`}
              </AppLink>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Under the two trees: the other keystones and every shard, each with its own win rate; the page's picks are ringed. */
const OTHER_SHOWN = 3

function RuneExtras({ b, d, art }: { b: MergedBuild; d: ChampionStatic; art: ArtFns }) {
  const [all, setAll] = useState(false)
  const v = b.runes[0]?.value
  if (!v) return null
  const keystones = new Set(Object.values(d.trees).flatMap((rows) => rows[0] ?? []))
  const singles = b.runeStats.filter((r) => !r.value.shard && keystones.has(r.value.id))
  const total = singles.reduce((s, r) => s + r.games, 0)
  const others = singles.filter((r) => !v.perks.includes(r.value.id)).sort((x, y) => y.games - x.games)
  const cell = (r: MergedBuild['runeStats'][number], on: boolean, shard: boolean) => {
    const name = shard
      ? (SHARD[r.value.id] ?? `Shard ${r.value.id}`)
      : (d.runes[r.value.id]?.name ?? `Rune ${r.value.id}`)
    return (
      <span
        key={`${r.value.shard}${r.value.id}`}
        title={`${name}: ${total ? pc((100 * r.games) / total) : '–'} pick, ${count(r.games)} sample`}
        className="flex flex-col items-center gap-[3px] text-center"
      >
        <span className={cn('rounded-full', on ? 'outline-2 outline-offset-1 outline-accent' : 'opacity-25 grayscale')}>
          {shard ? art.shard(r.value.id, 24) : art.rune(r.value.id, 24)}
        </span>
        <span className={cn('text-11 leading-tight', !on && 'text-fg-faint')}>
          {r.games ? pc((100 * r.wins) / r.games) : '–'}
          <span className="sr-only"> win rate{on ? ', on this page' : ''}</span>
        </span>
        {isStatsLow(r.games) && <LowSampleTag short threshold={STATS_LOW_SAMPLE} />}
      </span>
    )
  }
  const row = (label: string, cells: ReactNode[], more?: ReactNode) =>
    cells.length > 0 && (
      <div key={label} className="grid grid-cols-[64px_minmax(0,1fr)] items-start gap-2">
        <span className="label-caps pt-1 text-11 text-fg-faint">{label}</span>
        <div className="flex flex-wrap items-start gap-x-3.5 gap-y-2">
          {cells}
          {more}
        </div>
      </div>
    )
  return (
    <div className="mt-3 flex flex-col gap-2">
      {row(
        'Other',
        others.slice(0, all ? undefined : OTHER_SHOWN).map((r) => cell(r, false, false)),
        others.length > OTHER_SHOWN && (
          <button
            type="button"
            aria-expanded={all}
            onClick={() => setAll(!all)}
            className="cursor-pointer self-center label-caps text-12 text-accent hover:text-fg"
          >
            {all ? 'Show fewer' : `Show all ${others.length}`}
          </button>
        ),
      )}
      {SHARD_ROWS.map((k, idx) =>
        row(
          k,
          b.runeStats
            .filter((r) => r.value.shard === k)
            .sort((x, y) => y.games - x.games)
            .map((r) => cell(r, v.shards[idx] === r.value.id, true)),
        ),
      )}
      <p className="text-12 text-fg-faint">Under each rune: its win rate on its own, any page.</p>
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

function ItemsBody({ b, art }: { b: MergedBuild; art: ArtFns }) {
  const blocks: [string, { games: number; wins: number; score: number; value: number | number[] }[]][] = [
    ['Starter', b.starterItems],
    ['Core', b.coreItems],
    ['Boots', b.boots],
    ['Situational', b.situationalItems],
  ]
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] items-start gap-3 p-4">
      {blocks.map(([label, opts]) => (
        <div key={label} className="flex flex-col gap-2 rounded-fc bg-raised-2 p-3 seam">
          <span className="label-caps text-11 text-fg-faint">{label}</span>
          {opts.length === 0 && <span className="text-12 text-fg-faint">No data</span>}
          {itemOptions(opts).map((o, oi) => {
            const ids = Array.isArray(o.value) ? o.value : [o.value]
            return (
              // Wraps so a Low sample tag drops to its own right-aligned line in narrow cards instead of squeezing.
              <div
                // biome-ignore lint/suspicious/noArrayIndexKey: the same starter items can repeat across options
                key={`${oi}-${ids.join()}`}
                className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-13"
              >
                <div className="mr-auto flex gap-1">{keyed(ids.map((id) => art.item(id, 24)))}</div>
                <Wr wins={o.wins} games={o.games} />
                <span
                  title={o.popular ? 'Played far more than the other options here' : undefined}
                  className={o.popular ? 'font-semibold text-win' : 'text-fg-faint'}
                >
                  {count(o.games)}
                </span>
                {isLowSample(o.games) && <LowSampleTag />}
              </div>
            )
          })}
        </div>
      ))}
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
function projectVariant(b: MergedBuild, v: BuildVariant | undefined): MergedBuild {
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
  const resolved = b ? resolveBuildVariants(b, data.items) : { standard: [], otp: [], all: [] }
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
                  <div className="flex flex-col gap-5">
                    <Panel title={runesTitle} aside={styles}>
                      {imp?.row}
                      <RunesBody b={viewBuild} d={data} art={art} />
                    </Panel>
                    <Panel title="Skill order" aside={viewBuild.skillOrder[0]?.value.maxOrder.join(' › ')}>
                      <SkillsBody b={viewBuild} art={art} />
                    </Panel>
                  </div>
                  <div className="flex flex-col gap-5">
                    <Panel title="Summoner spells">
                      <SpellsBody b={viewBuild} art={art} />
                    </Panel>
                    <Panel title="Items">
                      <ItemsBody b={viewBuild} art={art} />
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
                  <RunesBody b={viewBuild} d={data} art={art} />
                </Fold>
                <Fold title="Spells">
                  <SpellsBody b={viewBuild} art={art} />
                </Fold>
                <Fold title="Items">
                  <ItemsBody b={viewBuild} art={art} />
                </Fold>
                <Fold title="Skill order">
                  <SkillsBody b={viewBuild} art={art} />
                </Fold>
              </div>
            </>
          )}
          {b && (
            <div className="flex flex-col gap-4 px-4 md:px-10 lg:gap-5">
              <TrendPanel
                patches={patches.filter((p) => p.role === role)}
                history={b.history}
                patchStarts={patchStarts}
              />
              <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:gap-5">
                <SlotsPanel b={b} item={art.item} />
                <ItemsPanel b={b} item={art.item} name={(id) => data.items[id] ?? `Item ${id}`} />
              </div>
            </div>
          )}
          {matchups && <div className="px-4 pb-6 md:px-10">{matchups}</div>}
          <footer className="px-4 py-6 text-[11px] leading-snug text-fg-faint seam-t md:px-10">
            <p className="max-w-[90ch]">{DISCLAIMER}</p>
          </footer>
        </main>
      </div>
    </NavigateContext>
  )
}
