import type { MergedBuild, Role } from '@towerdive/shared'
import { ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'
import { LowSampleTag } from '../components/low-sample.tsx'
import { Panel } from '../components/panel.tsx'
import { Art } from '../components/riot-art.tsx'
import { ROLE_ORDER, roleLabel } from '../lib/format.ts'
import { isLowSample, LOW_SAMPLE } from '../lib/sample.ts'
import { cn } from '../lib/utils.ts'
import { TopNav } from '../profile/nav.tsx'
import type { Navigate } from '../tiers/parts.tsx'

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
  onSearch?: ((id: { gameName: string; tagLine: string }) => void) | undefined
  /** The Matchups panel for `role`, shown full width under the build. */
  matchups?: ReactNode
  onNavigate?: Navigate | undefined
}

const DISCLAIMER =
  "towerdive isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties."
const SOURCE_NAME: Record<MergedBuild['sources'][number]['source'], string> = {
  ugg: 'u.gg',
  opgg: 'op.gg',
  blitz: 'Blitz',
  lolalytics: 'lolalytics',
  deeplol: 'deeplol',
}
const SHARD: Record<number, string> = {
  5001: 'Health Scaling',
  5005: 'Attack Speed',
  5007: 'Ability Haste',
  5008: 'Adaptive Force',
  5010: 'Move Speed',
  5011: 'Health',
  5013: 'Tenacity and Slow Resist',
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

function Icon({
  src,
  name,
  size = 32,
  round,
  className,
}: {
  src: string
  name: string
  size?: number
  round?: boolean
  className?: string | undefined
}) {
  return (
    <span title={name} className="inline-flex shrink-0">
      <Art
        src={src}
        fallback={name.slice(0, 2)}
        size={size}
        className={cn('bg-raised-2', round ? 'rounded-full' : 'rounded-[3px]', className)}
      />
      <span className="sr-only">{name}</span>
    </span>
  )
}

function useArt(d: ChampionStatic) {
  const v = `${CDN}/${d.version}/img`
  return {
    item: (id: number, size = 32) => (
      <Icon key={id} src={`${v}/item/${id}.png`} name={d.items[id] ?? `Item ${id}`} size={size} />
    ),
    rune: (id: number, size = 32, className?: string) => (
      <Icon
        key={id}
        className={className}
        src={`${CDN}/img/${d.runes[id]?.icon}`}
        name={d.runes[id]?.name ?? `Rune ${id}`}
        size={size}
        round
      />
    ),
    spell: (id: number, size = 32) => (
      <Icon key={id} src={`${v}/spell/${d.spells[id]?.image}`} name={d.spells[id]?.name ?? `Spell ${id}`} size={size} />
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
    <section aria-label="Champion" className="flex flex-wrap items-center gap-4 px-4 pt-4 md:px-10 md:pt-6">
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
      {build && (
        <>
          <dl className="ml-auto flex flex-wrap gap-5">
            <div>
              <dt className="label-caps text-11 text-fg-faint">Win rate</dt>
              <dd className="font-label text-24 leading-tight font-bold">{winRate(build.wins, build.games)}</dd>
            </div>
            <div>
              <dt className="label-caps text-11 text-fg-faint">Games</dt>
              <dd className="font-label text-24 leading-tight font-bold">{count(build.games)}</dd>
            </div>
          </dl>
          <ul aria-label="Data sources" className="flex basis-full flex-wrap gap-1.5">
            {build.sources.map((s) => (
              <li key={s.source} className="rounded-[3px] bg-raised px-2 py-0.5 text-12 text-fg-sub seam">
                {SOURCE_NAME[s.source]} · {s.patch}
                {s.patch !== build.patch && <span className="text-warn"> last patch</span>} · {count(s.games)} games
              </li>
            ))}
          </ul>
        </>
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
            className="flex cursor-pointer flex-col gap-0.5 rounded-fc bg-raised px-3 py-2.5 text-left seam transition-colors duration-150 hover:bg-raised-2 disabled:cursor-default disabled:opacity-50"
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
  if (!top) return <Empty />
  const v = top.value
  const tree = (style: number, rows: number[][], keystones: boolean) => (
    <div>
      <div className="mb-2 flex items-center gap-2 text-13 font-semibold">
        {art.rune(style, 24)}
        {d.runes[style]?.name}
      </div>
      <div className="flex flex-col gap-2.5">
        {rows.map((row, i) => (
          <div key={row.join()} className="flex justify-around gap-1.5">
            {row.map((id) => (
              <span
                key={id}
                className={cn(
                  'rounded-full',
                  v.perks.includes(id) ? 'outline-2 outline-offset-1 outline-accent' : 'opacity-25 grayscale',
                )}
              >
                {/* Keystones drop to 32px on phones so four fit in half the panel. */}
                {keystones && i === 0 ? art.rune(id, 40, 'max-sm:!size-8') : art.rune(id)}
              </span>
            ))}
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
      <ul aria-label="Stat shards" className="mt-3 flex flex-wrap gap-1.5">
        {v.shards.map((s, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: shards repeat (e.g. two Adaptive Force); position is identity
          <li key={i} className="rounded-[3px] px-1.5 py-0.5 text-12 text-fg-sub seam">
            {SHARD[s] ?? `Shard ${s}`}
          </li>
        ))}
      </ul>
    </div>
  )
}

function SpellsBody({ b, art }: { b: MergedBuild; art: ArtFns }) {
  if (!b.spells.length) return <Empty />
  return (
    <div>
      {b.spells.slice(0, 2).map((o) => (
        <div key={o.value.join()} className="flex min-w-0 items-center gap-2.5 px-4 py-2.5 not-first:seam-t">
          <div className="flex gap-1">{o.value.map((id) => art.spell(id))}</div>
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
          {itemOptions(opts).map((o) => {
            const ids = Array.isArray(o.value) ? o.value : [o.value]
            return (
              // Wraps so a Low sample tag drops to its own right-aligned line in narrow cards instead of squeezing.
              <div key={ids.join()} className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-13">
                <div className="mr-auto flex gap-1">{ids.map((id) => art.item(id, 24))}</div>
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
  if (!o) return <Empty />
  const lv = o.value.levels
  return (
    <div className="flex flex-col gap-2.5 p-4">
      <div className="overflow-x-auto">
        <div
          role="img"
          aria-label={`Skill order by level: ${lv.join(' ')}`}
          className="grid min-w-[330px] gap-[3px]"
          style={{ gridTemplateColumns: `28px repeat(${lv.length}, minmax(18px, 1fr))` }}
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
        {rune && group('Runes', [art.rune(rune.perks[0] ?? rune.primaryStyle), art.rune(rune.subStyle, 24)])}
        {b.spells[0] &&
          group(
            'Spells',
            b.spells[0].value.map((id) => art.spell(id, 24)),
          )}
        {b.coreItems[0] &&
          group(
            'Core',
            b.coreItems[0].value.map((id) => art.item(id)),
          )}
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
function Fold({ title, open, children }: { title: string; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="group overflow-hidden rounded-fc bg-raised seam">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 bg-raised-2 px-4 label-caps text-13 seam-b [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown aria-hidden="true" className="size-4 text-fg-faint transition-transform group-open:rotate-180" />
      </summary>
      {children}
    </details>
  )
}

function Empty() {
  return <p className="p-4 text-13 text-fg-faint">No data for this yet.</p>
}

export function ChampionPage({ data, builds, role, onRole, onSearch, matchups, onNavigate }: ChampionPageProps) {
  const art = useArt(data)
  const b = builds.find((x) => x.role === role)
  const runesAside = b?.runes[0]
    ? `${data.runes[b.runes[0].value.primaryStyle]?.name} · ${data.runes[b.runes[0].value.subStyle]?.name}`
    : undefined
  return (
    <div className="min-h-dvh">
      <TopNav onOpenProfile={onSearch} onNavigate={onNavigate} />
      <main className="mx-auto flex min-w-0 max-w-[1440px] flex-col gap-4">
        <Header d={data} build={b} />
        <RoleCards builds={builds} role={role} onRole={onRole} />
        {!b ? (
          <div className="px-4 md:px-10">
            <Panel title="Builds">
              <p className="p-4 text-fg-sub">
                No {roleLabel[role]} builds for {data.champion.name} yet. They refresh every 4 hours.
              </p>
            </Panel>
          </div>
        ) : (
          <>
            {/* lg+: Runes | Items | Skills + spells */}
            <div className="grid grid-cols-3 items-start gap-5 px-10 pb-6 max-lg:hidden">
              <Panel title="Runes" aside={runesAside}>
                <RunesBody b={b} d={data} art={art} />
              </Panel>
              <Panel title="Items">
                <ItemsBody b={b} art={art} />
              </Panel>
              <div className="flex flex-col gap-5">
                <Panel title="Skill order" aside={b.skillOrder[0]?.value.maxOrder.join(' › ')}>
                  <SkillsBody b={b} art={art} />
                </Panel>
                <Panel title="Summoner spells">
                  <SpellsBody b={b} art={art} />
                </Panel>
              </div>
            </div>
            {/* below lg: the answer first, details fold */}
            <div className="flex flex-col gap-4 px-4 pb-4 md:px-10 lg:hidden">
              <Glance b={b} art={art} />
              <Fold title="Runes" open>
                <RunesBody b={b} d={data} art={art} />
              </Fold>
              <Fold title="Spells">
                <SpellsBody b={b} art={art} />
              </Fold>
              <Fold title="Items">
                <ItemsBody b={b} art={art} />
              </Fold>
              <Fold title="Skill order">
                <SkillsBody b={b} art={art} />
              </Fold>
            </div>
          </>
        )}
        {matchups && <div className="px-4 pb-6 md:px-10">{matchups}</div>}
        <footer className="px-4 py-6 text-12 text-fg-faint seam-t md:px-10">
          <p className="max-w-[90ch]">{DISCLAIMER}</p>
        </footer>
      </main>
    </div>
  )
}
