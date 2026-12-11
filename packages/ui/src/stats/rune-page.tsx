import { Icon } from '../components/icon.tsx'
import { LowSampleTag } from '../components/low-sample.tsx'
import { Panel } from '../components/panel.tsx'
import { isStatsLow, STATS_LOW_SAMPLE } from '../lib/sample.ts'
import { runeHref } from '../lib/slug.ts'
import { cn } from '../lib/utils.ts'
import { AppLink, compact } from '../tiers/parts.tsx'
import {
  ChampionsPanel,
  EntityHeader,
  EntityIcon,
  EntityLayout,
  type EntityNav,
  EntityShell,
  NoGames,
  type PageChampion,
  type PageStat,
  StatStrip,
} from './entity-parts.tsx'
import { pc } from './parts.tsx'

export type RuneSibling = { id: number; name: string; icon: string; current: boolean } & PageStat
/** What `getRunePage` returns (packages/client/src/client.ts). */
export type RunePageData = {
  id: number
  name: string
  tree: string
  /** 0 = keystone, 1–3 = minor rows. */
  row: number
  /** Path under Data Dragon `cdn/img/`. */
  icon: string
  /** Plain text, lines split by "\n". */
  description: string
  stat: PageStat
  /** Every rune in this rune's tree row, including itself. */
  sameRow: RuneSibling[]
  champions: PageChampion[]
}
export type RunePageProps = { data: RunePageData } & EntityNav

export const perkArt = (icon: string) => `https://ddragon.leagueoflegends.com/cdn/img/${icon}`
const rowName = (row: number) => (row === 0 ? 'Keystone' : `Row ${row}`)

export function RunePage({ data, onNavigate }: RunePageProps) {
  const hasGames = data.stat.games > 0
  return (
    <EntityShell current="runes" onNavigate={onNavigate}>
      <EntityLayout
        side={
          <>
            <EntityHeader
              icon={<EntityIcon src={perkArt(data.icon)} name={data.name} round />}
              name={data.name}
              meta={`${data.tree} · ${rowName(data.row)}`}
              description={data.description}
            />
            {hasGames && <StatStrip stat={data.stat} />}
          </>
        }
      >
        {hasGames ? (
          <>
            <Panel title="Same row" aside={`${data.tree} · ${data.row === 0 ? 'keystones' : rowName(data.row)}`}>
              <ul className="grid grid-cols-[repeat(auto-fit,minmax(110px,1fr))] gap-2 p-4">
                {data.sameRow.map((r) => (
                  <li key={r.id} className="grid">
                    <Card rune={r} onNavigate={onNavigate} />
                  </li>
                ))}
              </ul>
            </Panel>
            <ChampionsPanel champions={data.champions} onNavigate={onNavigate} />
          </>
        ) : (
          <NoGames name={data.name} />
        )}
      </EntityLayout>
    </EntityShell>
  )
}

/** One rune of the row: icon, win rate, name, pick · games. This rune has a mauve border; the others open their page. */
function Card({ rune: r, onNavigate }: { rune: RuneSibling; onNavigate?: EntityNav['onNavigate'] }) {
  const low = isStatsLow(r.games)
  return (
    <div
      aria-current={r.current ? 'page' : undefined}
      // `seam` sets the border colour after any utility, so the mauve border is inline.
      style={r.current ? { borderColor: 'var(--color-accent)' } : undefined}
      className={cn(
        'relative flex min-w-0 flex-col items-start gap-0.5 rounded-fc bg-raised-2 p-2.5 seam transition-colors duration-150',
        !r.current && 'hover:border-seam-strong',
        low && 'text-fg-faint',
      )}
    >
      <Icon round src={perkArt(r.icon)} name={r.name} size={28} decorative title={false} />
      <b className="mt-1.5 flex items-center gap-1.5 font-label text-20 leading-tight font-bold">
        {r.win != null ? pc(r.win) : '–'}
        {low && r.games > 0 && <LowSampleTag short threshold={STATS_LOW_SAMPLE} />}
      </b>
      {r.current ? (
        <span className="max-w-full truncate text-12 text-fg-faint">{r.name}</span>
      ) : (
        <AppLink
          href={runeHref(r.id, r.name)}
          onNavigate={onNavigate}
          className="max-w-full truncate rounded-[3px] text-12 text-fg-faint outline-none after:absolute after:inset-0 hover:text-fg hover:underline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent"
        >
          {r.name}
        </AppLink>
      )}
      <small className="text-12 text-fg-faint">
        {r.games ? `${r.pick != null ? pc(r.pick) : '–'} pick · ${compact(r.games)}` : 'No games'}
      </small>
    </div>
  )
}
