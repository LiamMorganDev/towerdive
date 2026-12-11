import { ArrowRight } from 'lucide-react'
import { Icon } from '../components/icon.tsx'
import { Panel } from '../components/panel.tsx'
import { itemHref } from '../lib/slug.ts'
import { AppLink, type Navigate } from '../tiers/parts.tsx'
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
  SlotChart,
  type SlotStat,
  StatStrip,
  type TextPart,
} from './entity-parts.tsx'
import type { ItemCategory } from './items-page.tsx'

export type ItemRef = { id: number; slug: string; name: string; cost: number }
/** What `getItemPage` returns (packages/client/src/client.ts). */
export type ItemPageData = {
  /** Data Dragon version for art URLs. */
  version: string
  /** Newest stored patch of the stats, e.g. "16.24"; null before any build is stored. */
  patch: string | null
  id: number
  name: string
  cost: number
  category: ItemCategory | null
  /** Shop tier from the build tree: Legendary, Epic, Basic, Starter or Boots. */
  rarity: string
  /** One line per stat or passive; stat values arrive as `strong` parts. */
  description: TextPart[]
  /** Components (repeats kept) and what it builds into. */
  from: ItemRef[]
  into: ItemRef[]
  stat: PageStat
  slots: SlotStat[]
  champions: PageChampion[]
}
export type ItemPageProps = { data: ItemPageData } & EntityNav

const CATEGORY: Record<ItemCategory, string> = {
  ad: 'Attack damage',
  ap: 'Ability power',
  def: 'Defense',
  boots: 'Boots',
}
const gold = (n: number) => `${n.toLocaleString('en-US')}g`
const art = (version: string, id: number) => `https://ddragon.leagueoflegends.com/cdn/${version}/img/item/${id}.png`

export function ItemPage({ data, onNavigate }: ItemPageProps) {
  const hasGames = data.stat.games > 0
  // Boots are both a tier and a category: say it once.
  const meta = [...new Set([gold(data.cost), data.rarity, data.category && CATEGORY[data.category]])]
    .filter(Boolean)
    .join(' · ')
  return (
    <EntityShell current="items" onNavigate={onNavigate}>
      <EntityLayout
        side={
          <>
            <EntityHeader
              icon={<EntityIcon src={art(data.version, data.id)} name={data.name} />}
              name={data.name}
              meta={meta}
              description={data.description}
            />
            {hasGames && <StatStrip stat={data.stat} />}
            <BuildPath data={data} onNavigate={onNavigate} />
          </>
        }
      >
        {hasGames ? (
          <>
            <Panel title="Win rate by buy slot" aside={data.patch ? `Emerald+ · ${data.patch}` : 'Emerald+'}>
              <SlotChart slots={data.slots} />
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

function ItemLink({
  item,
  version,
  onNavigate,
}: {
  item: ItemRef
  version: string
  onNavigate?: Navigate | undefined
}) {
  return (
    <AppLink
      href={itemHref(item.id, item.name)}
      onNavigate={onNavigate}
      className="flex min-w-0 items-center gap-2 rounded-[4px] text-13 hover:underline"
    >
      <Icon src={art(version, item.id)} name={item.name} size={28} decorative title={false} />
      <span className="min-w-0 leading-tight">
        {item.name} <small className="text-12 text-fg-faint">{gold(item.cost)}</small>
      </span>
    </AppLink>
  )
}

const Arrow = () => <ArrowRight aria-hidden="true" className="size-5 shrink-0 text-fg-faint" />

/** Components → this item → what it builds into; every icon opens that item's page. */
function BuildPath({ data, onNavigate }: { data: ItemPageData; onNavigate?: Navigate | undefined }) {
  const list = (items: ItemRef[], label: string, className: string) => (
    <ul aria-label={label} className={className}>
      {items.map((c, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: components repeat (two Long Swords); position is identity
        <li key={i} className="min-w-0">
          <ItemLink item={c} version={data.version} onNavigate={onNavigate} />
        </li>
      ))}
    </ul>
  )
  return (
    <Panel title="Build path">
      <div className="flex flex-wrap items-center gap-3.5 p-4">
        {data.from.length > 0 && list(data.from, 'Builds from', 'flex flex-col gap-1.5')}
        {/* Each arrow leads the step it points to, so a wrapped line never ends on a loose arrow. */}
        <span className="flex items-center gap-3.5">
          {data.from.length > 0 && <Arrow />}
          <Icon src={art(data.version, data.id)} name={data.name} size={40} decorative title={false} />
          <b className="font-semibold">{data.name}</b>
        </span>
        <span className="flex min-w-0 items-center gap-3.5">
          <Arrow />
          {data.into.length > 0 ? (
            list(data.into, 'Builds into', 'flex min-w-0 flex-col gap-1.5')
          ) : (
            <small className="text-12 text-fg-faint">Finished item</small>
          )}
        </span>
      </div>
    </Panel>
  )
}
