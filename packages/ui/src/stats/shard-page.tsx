import type { ShardSlot } from '@towerdive/shared'
import { LowSampleTag } from '../components/low-sample.tsx'
import { Panel } from '../components/panel.tsx'
import { isStatsLow, STATS_LOW_SAMPLE } from '../lib/sample.ts'
import { cn } from '../lib/utils.ts'
import { compact } from '../tiers/parts.tsx'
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
import { perkArt } from './rune-page.tsx'

/** What `getShardPage` returns (packages/client/src/client.ts). */
export type ShardPageData = {
  id: number
  name: string
  description: string
  /** Path under Data Dragon `cdn/img/`. */
  icon: string
  /** Offense / flex / defense; `offered` false = the shard can't be taken in that row. */
  rows: ({ slot: ShardSlot; offered: boolean } & PageStat)[]
  champions: PageChampion[]
}
export type ShardPageProps = { data: ShardPageData } & EntityNav

const ROW_LABEL: Record<ShardSlot, string> = { offense: 'Offense', flex: 'Flex', defense: 'Defense' }

/** One strip for the whole shard: games summed over the rows, win rate games-weighted, pick share averaged over the rows that offer it. */
function overall(rows: ShardPageData['rows']): PageStat {
  const played = rows.filter((r) => r.offered && r.games > 0)
  const games = played.reduce((a, r) => a + r.games, 0)
  const weigh = (f: (r: PageStat) => number | null) =>
    games ? played.reduce((a, r) => a + (f(r) ?? 0) * r.games, 0) / games : null
  const offered = rows.filter((r) => r.offered)
  return {
    games,
    win: weigh((r) => r.win),
    avgWin: weigh((r) => r.avgWin),
    pick: offered.length ? offered.reduce((a, r) => a + (r.pick ?? 0), 0) / offered.length : null,
  }
}

export function ShardPage({ data, onNavigate }: ShardPageProps) {
  const stat = overall(data.rows)
  const hasGames = stat.games > 0
  return (
    <EntityShell current="runes" onNavigate={onNavigate}>
      <EntityLayout
        side={
          <>
            <EntityHeader
              icon={<EntityIcon src={perkArt(data.icon)} name={data.name} round />}
              name={data.name}
              meta="Stat shard"
              description={data.description}
            />
            {hasGames && <StatStrip stat={stat} />}
          </>
        }
      >
        {hasGames ? (
          <>
            <Panel title="By shard row">
              <table className="w-full border-collapse text-14">
                <thead>
                  <tr>
                    {['Shard row', 'Win', 'Pick', 'Games'].map((h, i) => (
                      <th
                        key={h}
                        scope="col"
                        className={cn(
                          'px-2 py-2 label-caps text-11 font-semibold whitespace-nowrap text-fg-faint seam-b',
                          i === 0 ? 'pl-4 text-left' : 'text-right',
                          i === 3 && 'pr-4',
                        )}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r) => {
                    const low = r.games > 0 && isStatsLow(r.games)
                    return (
                      <tr key={r.slot} className="[&>*]:seam-b last:[&>*]:border-b-0">
                        <th
                          scope="row"
                          className={cn('py-2.5 pr-2 pl-4 text-left font-normal', !r.offered && 'text-fg-faint')}
                        >
                          {ROW_LABEL[r.slot]}
                        </th>
                        {r.offered ? (
                          <>
                            <td className={cn('px-2 py-2.5 text-right', low && 'text-fg-faint')}>
                              {r.win != null ? pc(r.win) : '–'}
                            </td>
                            <td className={cn('px-2 py-2.5 text-right', low && 'text-fg-faint')}>
                              {r.pick != null ? pc(r.pick) : '–'}
                            </td>
                            <td className={cn('py-2.5 pr-4 pl-2 text-right', low && 'text-fg-faint')}>
                              <span className="inline-flex items-center justify-end gap-1.5">
                                {low && <LowSampleTag short threshold={STATS_LOW_SAMPLE} />}
                                {r.games ? compact(r.games) : '–'}
                              </span>
                            </td>
                          </>
                        ) : (
                          <td colSpan={3} className="py-2.5 pr-4 pl-2 text-right text-fg-faint">
                            Not offered in this row
                          </td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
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
