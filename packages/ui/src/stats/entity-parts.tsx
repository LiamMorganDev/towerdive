import type { Role } from '@towerdive/shared'
import type { ReactNode } from 'react'
import { CountUp } from '../components/count-up.tsx'
import { Icon } from '../components/icon.tsx'
import { LowSampleTag } from '../components/low-sample.tsx'
import { Panel } from '../components/panel.tsx'
import { ChampionIcon } from '../components/riot-art.tsx'
import { roleLabel } from '../lib/format.ts'
import { isStatsLow, STATS_LOW_SAMPLE } from '../lib/sample.ts'
import { cn } from '../lib/utils.ts'
import { TopNav } from '../profile/nav.tsx'
import { AppLink, champHref, compact, type Navigate } from '../tiers/parts.tsx'
import { StatsFooter, StatsMessage } from './page-shell.tsx'
import { pc } from './parts.tsx'

/** What the api and Data Dragon give an item / rune / shard page (mirrors `PageStat` / `PageChampion` in the web server). */
export type PageStat = { win: number | null; pick: number | null; games: number; avgWin: number | null }
export type PageChampion = {
  championKey: number
  /** Data Dragon id: the champion icon and the page URL. */
  championId: string
  name: string
  role: Role
  win: number
  games: number
}

export type EntityNav = {
  onNavigate?: Navigate | undefined
}
export type EntitySection = 'items' | 'runes'

/** Page frame: navbar, the padded 1440 column, the Riot disclaimer. */
export function EntityShell({
  current,
  children,
  ...nav
}: { current: EntitySection; children: ReactNode } & EntityNav) {
  return (
    <div className="min-h-dvh">
      <TopNav current={current} onNavigate={nav.onNavigate} />
      <main className="mx-auto min-w-0 max-w-[1440px] px-4 pt-4 pb-6 md:px-10 md:pt-6">{children}</main>
      <StatsFooter />
    </div>
  )
}

/** lg+: a 340px sidebar (header, figures, build path) beside the main column; below lg one column in that order. */
export function EntityLayout({ side, children }: { side: ReactNode; children: ReactNode }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[340px_minmax(0,1fr)] lg:gap-5">
      <div className="flex min-w-0 flex-col gap-4 lg:gap-5">{side}</div>
      <div className="flex min-w-0 flex-col gap-4 lg:gap-5">{children}</div>
    </div>
  )
}

/** The 72px (56px on phones) art beside an entity's name; runes and shards are round. */
export function EntityIcon({ src, name, round = false }: { src: string; name: string; round?: boolean }) {
  return <Icon round={round} src={src} name={name} size={72} decorative title={false} className="max-md:!size-14" />
}

/** A run of description text; `strong` marks a stat value (rendered bold, never as HTML). */
export type TextPart = { text: string; strong?: boolean | undefined }

/** Icon, name, one meta line and the game's own description (plain text, one line per stat or passive). */
export function EntityHeader({
  icon,
  name,
  meta,
  description,
}: {
  icon: ReactNode
  name: string
  meta: string
  description?: string | TextPart[] | undefined
}) {
  return (
    <header data-enter="" className="flex items-start gap-4">
      {icon}
      <div className="min-w-0 flex-1">
        <h1 className="font-label text-30 leading-[0.95] font-bold [overflow-wrap:anywhere] md:text-40">{name}</h1>
        <p className="mt-1.5 text-13 text-fg-sub">{meta}</p>
        {description && (
          <p className="mt-2 max-w-[60ch] text-14 whitespace-pre-line text-fg-sub [overflow-wrap:anywhere]">
            {typeof description === 'string'
              ? description
              : description.map((p, i) =>
                  p.strong ? (
                    // biome-ignore lint/suspicious/noArrayIndexKey: parts are positional and never reorder
                    <b key={i} className="font-semibold text-fg">
                      {p.text}
                    </b>
                  ) : (
                    // biome-ignore lint/suspicious/noArrayIndexKey: parts are positional and never reorder
                    <span key={i}>{p.text}</span>
                  ),
                )}
          </p>
        )}
      </div>
    </header>
  )
}

/** "▲ +1.2 vs avg": the shape and sign carry better / worse, colour only backs them. */
function VsAvg({ delta }: { delta: number }) {
  return (
    <>
      <span aria-hidden="true" className={delta > 0 ? 'text-win' : 'text-loss'}>
        {`${delta > 0 ? '▲ +' : '▼ −'}${Math.abs(delta).toFixed(1)} vs avg`}
      </span>
      <span className="sr-only">{`${Math.abs(delta).toFixed(1)} points ${delta > 0 ? 'above' : 'below'} average`}</span>
    </>
  )
}

/** Win rate, pick share and games as three big figures; under STATS_LOW_SAMPLE games they dim and carry the Low tag. */
export function StatStrip({ stat }: { stat: PageStat }) {
  const low = isStatsLow(stat.games)
  // Within 0.3 points of the average is "level": nothing to say, so no delta is shown.
  const gap = stat.win != null && stat.avgWin != null ? stat.win - stat.avgWin : null
  const delta = gap != null && Math.abs(gap) >= 0.3 ? gap : null
  const figure = 'font-label text-30 leading-none font-bold'
  const label = 'mt-1 text-12 text-fg-faint'
  return (
    <dl className={cn('flex flex-wrap gap-x-7 gap-y-4', low && 'text-fg-faint')}>
      <div className="flex flex-col-reverse">
        <dt className={label}>
          Win rate
          {delta != null && (
            <>
              {' · '}
              <VsAvg delta={delta} />
            </>
          )}
        </dt>
        <dd className={cn(figure, 'flex items-center gap-2')}>
          {stat.win != null ? <CountUp value={pc(stat.win)} /> : '–'}
          {low && <LowSampleTag short threshold={STATS_LOW_SAMPLE} />}
        </dd>
      </div>
      <div className="flex flex-col-reverse">
        <dt className={label}>Pick share</dt>
        <dd className={figure}>{stat.pick != null ? <CountUp value={pc(stat.pick)} /> : '–'}</dd>
      </div>
      <div className="flex flex-col-reverse">
        <dt className={label}>Games</dt>
        <dd className={figure}>
          <CountUp value={compact(stat.games)} />
        </dd>
      </div>
    </dl>
  )
}

/** Average buy minute as game-clock m:ss; minute 0 is the starting purchase. */
export function clock(min: number) {
  const s = Math.round(min * 60)
  return s === 0 ? 'Start' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

const ORD = ['1st', '2nd', '3rd', '4th', '5th']
const BAR_AREA = 130
/** Px of bar per win-rate point at most: a few points of spread still reads, a wide one still fits. */
const MAX_PX_PER_POINT = 22

export type SlotStat = { slot: number; win: number | null; games: number; minute: number | null }

/** Win rate per buy slot as five columns; the best slot is win blue, its figure is always printed above. */
export function SlotChart({ slots }: { slots: SlotStat[] }) {
  const wins = slots.flatMap((s) => (s.win == null ? [] : [s.win]))
  // The axis starts a little under the lowest slot (win rates cluster near 50%), so a column's height is only
  // comparable inside this chart; the figures above carry the real values.
  const base = Math.max(0, Math.floor(Math.min(...wins, 100)) - 4)
  const k = Math.min(MAX_PX_PER_POINT, BAR_AREA / Math.max(Math.max(...wins, 0) - base, 1))
  const sure = slots.filter((s) => s.win != null && !isStatsLow(s.games))
  const best = sure.length ? Math.max(...sure.map((s) => s.win ?? 0)) : null
  return (
    <ul className="flex gap-3.5 px-4 pt-3 pb-3.5">
      {slots.map((s) => {
        const low = isStatsLow(s.games)
        const isBest = best != null && s.win === best && !low
        return (
          <li key={s.slot} className="flex min-w-0 flex-1 flex-col items-center text-center">
            <span className="flex w-full flex-col items-center justify-end gap-1" style={{ height: BAR_AREA + 22 }}>
              <span className={cn('text-13 font-semibold', low && 'text-fg-faint')}>
                {s.win != null ? pc(s.win) : '–'}
                {isBest && <span className="sr-only"> best slot</span>}
              </span>
              <span
                aria-hidden="true"
                className={cn('w-full max-w-14 rounded-t-[3px]', isBest ? 'bg-win' : 'bg-fg-sub')}
                style={{ height: s.win != null ? Math.max(3, (s.win - base) * k) : 0 }}
              />
            </span>
            <span className="mt-1.5 text-12 text-fg">
              {ORD[s.slot - 1]}
              <span className="sr-only"> item</span>
            </span>
            <span className="text-12 text-fg-faint">
              {s.games ? compact(s.games) : '–'}
              <span aria-hidden="true"> · </span>
              <span className="sr-only"> games, bought at </span>
              {s.minute == null ? (
                <>
                  <span aria-hidden="true">–</span>
                  <span className="sr-only">no buy time</span>
                </>
              ) : (
                clock(s.minute)
              )}
            </span>
            {low && s.games > 0 && <LowSampleTag short threshold={STATS_LOW_SAMPLE} className="mt-1" />}
          </li>
        )
      })}
    </ul>
  )
}

const HEAD = 'px-2 py-2 label-caps text-11 font-semibold text-fg-faint whitespace-nowrap seam-b'

/** The 10 champions (and roles) that use this most; every row opens that champion's page at that role. */
export function ChampionsPanel({
  champions,
  onNavigate,
}: {
  champions: PageChampion[]
  onNavigate?: Navigate | undefined
}) {
  return (
    <Panel title="Most built on" aside="Top 10 · Emerald+">
      {champions.length === 0 ? (
        <p className="p-4 text-13 text-fg-faint">No champions use this yet.</p>
      ) : (
        <table className="w-full border-collapse text-14">
          <thead>
            <tr>
              <th scope="col" className={cn(HEAD, 'pl-4 text-left')}>
                Champion
              </th>
              <th scope="col" className={cn(HEAD, 'text-right')}>
                Win
              </th>
              <th scope="col" className={cn(HEAD, 'pr-4 text-right')}>
                Games
              </th>
            </tr>
          </thead>
          <tbody>
            {champions.map((c) => {
              const low = isStatsLow(c.games)
              return (
                <tr
                  key={`${c.championKey}-${c.role}`}
                  className={cn(
                    'relative transition-colors duration-150 hover:bg-raised-2 [&>td]:seam-b last:[&>td]:border-b-0',
                    low && 'text-fg-faint',
                  )}
                >
                  <td className="w-full max-w-0 py-1.5 pr-2 pl-4">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <ChampionIcon championId={c.championId} name={c.name} />
                      <span className="min-w-0 leading-tight">
                        <AppLink
                          href={champHref(c.championId, c.role)}
                          onNavigate={onNavigate}
                          className="block truncate rounded-[3px] font-semibold outline-none after:absolute after:inset-0 hover:underline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent"
                        >
                          {c.name}
                        </AppLink>
                        <span className="block truncate text-12 font-normal text-fg-faint">{roleLabel[c.role]}</span>
                      </span>
                    </span>
                  </td>
                  <td className="px-2 py-1.5 text-right font-semibold whitespace-nowrap">{pc(c.win)}</td>
                  <td className="py-1.5 pr-4 pl-2 text-right whitespace-nowrap">
                    <span className="inline-flex items-center justify-end gap-1.5">
                      {low && <LowSampleTag short threshold={STATS_LOW_SAMPLE} />}
                      {compact(c.games)}
                    </span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </Panel>
  )
}

/** The whole entity page in one panel: used when the api has no games for it (static info stays above). */
export function NoGames({ name }: { name: string }) {
  return (
    <StatsMessage
      title="No games stored yet"
      body={`Win rates for ${name} appear after the next build refresh, every 4 hours.`}
    />
  )
}

/** An unknown id or a failed load, inside the normal page frame. `kind` names what was looked for. */
export function EntityMessagePage({
  current,
  kind,
  state,
  onRetry,
  ...nav
}: {
  current: EntitySection
  kind: 'item' | 'rune' | 'shard'
  state: 'not-found' | 'error'
  onRetry?: (() => void) | undefined
} & EntityNav) {
  const list =
    current === 'items' ? { label: 'Browse items', href: '/items' } : { label: 'Browse runes', href: '/runes' }
  return (
    <EntityShell current={current} {...nav}>
      {state === 'not-found' ? (
        <StatsMessage
          title={`${kind[0]?.toUpperCase()}${kind.slice(1)} not found`}
          body={`That link doesn't match ${kind === 'item' ? 'an' : 'a'} ${kind}. Search for it, or browse the full list.`}
          action={{ ...list, onNavigate: nav.onNavigate }}
        />
      ) : (
        <StatsMessage
          error
          title={`Couldn't load this ${kind}`}
          body="The stats server or Data Dragon didn't answer. Nothing is lost; try again in a minute."
          action={onRetry && { label: 'Try again', onClick: onRetry }}
        />
      )}
    </EntityShell>
  )
}
