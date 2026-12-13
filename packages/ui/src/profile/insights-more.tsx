import type { Insights, MatchSummary, StatLine } from '@towerdive/shared'
import { ChevronDown } from 'lucide-react'
import { Collapsible } from 'radix-ui'
import { type ReactNode, useState } from 'react'
import { LowSampleTag } from '../components/low-sample.tsx'
import { Panel } from '../components/panel.tsx'
import { ChampionIcon } from '../components/riot-art.tsx'
import { duration, games, pct, record, roleLabel } from '../lib/format.ts'
import { isLowSample } from '../lib/sample.ts'
import { cn } from '../lib/utils.ts'
import { Columns } from './insight-parts.tsx'
import { ProvingGames } from './win-levers.tsx'

export const COLLAPSE =
  'overflow-hidden data-[state=closed]:animate-[fc-collapse_180ms_ease-out] data-[state=open]:animate-[fc-expand_200ms_cubic-bezier(0.16,1,0.3,1)]'

/** Newest-first matches behind a set of ids (ids not in the loaded window are dropped). */
const provingFor = (byId: Map<string, MatchSummary>, ids: string[]) => ids.flatMap((id) => byId.get(id) ?? [])

// ── Win conditions ──────────────────────────────────────────────────────────────────────────────────────────────

/** Signed difference (wins − losses) at `dp` places; a true minus sign, nothing for zero. */
function signed(n: number, dp: number) {
  const r = Number(n.toFixed(dp))
  return r > 0 ? `+${r.toFixed(dp)}` : r < 0 ? `\u2212${Math.abs(r).toFixed(dp)}` : (0).toFixed(dp)
}

const dragonShare = ({ firstDragon: f }: StatLine) => (f.known ? Math.round((f.taken / f.known) * 100) : null)

type WcRow = { label: string; win: string; loss: string; winSub?: string; lossSub?: string; gap: string }

function wcRows(w: StatLine, l: StatLine): WcRow[] {
  const secs = Math.round(w.minutes * 60) - Math.round(l.minutes * 60)
  const dw = dragonShare(w)
  const dl = dragonShare(l)
  const one = (a: number, b: number) => ({ win: a.toFixed(1), loss: b.toFixed(1), gap: signed(a - b, 1) })
  const rows = [
    { label: 'Deaths', ...one(w.deaths, l.deaths) },
    { label: 'KDA', ...one(w.kda, l.kda) },
    { label: 'CS/min', ...one(w.csPerMin, l.csPerMin) },
    {
      label: 'Game length',
      win: duration(Math.round(w.minutes * 60)),
      loss: duration(Math.round(l.minutes * 60)),
      gap: `${secs < 0 ? '\u2212' : secs > 0 ? '+' : ''}${duration(Math.abs(secs))}`,
    },
    {
      label: 'First drake',
      win: dw === null ? '\u2014' : `${dw}%`,
      loss: dl === null ? '\u2014' : `${dl}%`,
      winSub: dw === null ? 'not known' : `${w.firstDragon.taken} of ${w.firstDragon.known}`,
      lossSub: dl === null ? 'not known' : `${l.firstDragon.taken} of ${l.firstDragon.known}`,
      gap: dw === null || dl === null ? '\u2014' : `${signed(dw - dl, 0)} pts`,
    },
  ]
  // A side with no games has no averages, so nothing to compare.
  if (!w.games || !l.games) {
    const dash = '—'
    return rows.map((r) => ({
      label: r.label,
      win: w.games ? r.win : dash,
      loss: l.games ? r.loss : dash,
      ...(w.games && 'winSub' in r && { winSub: r.winSub }),
      ...(l.games && 'lossSub' in r && { lossSub: r.lossSub }),
      gap: dash,
    }))
  }
  return rows
}

const CELL = 'flex items-center px-4 py-2 seam-t'
const HEAD = 'flex items-center gap-1.5 px-4 pt-2.5 pb-1.5 label-caps text-11 font-semibold text-fg-faint'

export function WinConditions({
  conditions: { wins, losses },
  notice,
}: {
  conditions: Insights['winConditions']
  notice: ReactNode
}) {
  const lowW = isLowSample(wins.games)
  const lowL = isLowSample(losses.games)
  const value = (v: string, sub: string | undefined, low: boolean) => (
    // biome-ignore lint/a11y/noRedundantRoles: explicit because display:grid/contents drops table semantics
    <td role="cell" className={cn(CELL, 'justify-end text-right')}>
      <span className="flex flex-col items-end">
        <span className={cn('font-label text-20 leading-none font-bold', low && 'text-fg-faint')}>{v}</span>
        {sub && <span className="mt-0.5 text-11 text-fg-faint">{sub}</span>}
      </span>
    </td>
  )
  return (
    <Panel id="winconditions-h" title="Win conditions" aside={`${wins.games} wins · ${losses.games} losses`}>
      {notice}
      {/* A table turned into a grid so the three figure columns size to their content. */}
      {/* biome-ignore-start lint/a11y/noRedundantRoles: display:grid/contents drops table semantics in some browsers, so the roles are explicit */}
      <table
        role="table"
        aria-label="Averages in wins and losses"
        className="grid grid-cols-[minmax(0,1fr)_repeat(3,minmax(56px,auto))] text-left"
      >
        <thead role="rowgroup" className="contents">
          <tr role="row" className="contents">
            <th role="columnheader" scope="col" className={HEAD}>
              Per game
            </th>
            <th role="columnheader" scope="col" className={cn(HEAD, 'justify-end')}>
              <span aria-hidden="true" className="size-2 rounded-full bg-win" />
              In wins {lowW && <LowSampleTag short />}
            </th>
            <th role="columnheader" scope="col" className={cn(HEAD, 'justify-end')}>
              <span aria-hidden="true" className="size-[7px] rotate-45 bg-loss" />
              In losses {lowL && <LowSampleTag short />}
            </th>
            <th role="columnheader" scope="col" className={cn(HEAD, 'justify-end')}>
              Gap
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup" className="contents">
          {wcRows(wins, losses).map((r) => (
            <tr key={r.label} role="row" className="contents">
              <th role="rowheader" scope="row" className={cn(CELL, 'text-14 font-semibold')}>
                {r.label}
              </th>
              {value(r.win, r.winSub, lowW)}
              {value(r.loss, r.lossSub, lowL)}
              <td role="cell" className={cn(CELL, 'justify-end text-right text-13 text-fg-sub')}>
                {r.gap}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {/* biome-ignore-end lint/a11y/noRedundantRoles: end of table */}
    </Panel>
  )
}

// ── Champions & roles ───────────────────────────────────────────────────────────────────────────────────────────

const CHAMPS_SHOWN = 5
const MAX_PATCHES = 6

export function ChampionsRoles({
  insights,
  matches,
  asOf,
  notice,
}: {
  insights: Insights
  matches: MatchSummary[]
  asOf: string
  notice: ReactNode
}) {
  const byId = new Map(matches.map((m) => [m.id, m]))
  // Roles come in Role Order, so a tie goes to the earlier role.
  const mostGames = Math.max(...insights.roles.map((r) => r.games))
  const main = insights.roles.find((r) => r.games === mostGames)?.role
  return (
    <Panel id="roles-h" title="Champions & roles" aside={`Last ${games(insights.games)} \u00b7 all SR queues`}>
      <p className="px-4 py-2 text-13 text-fg-faint seam-b">
        Counts every Summoner's Rift queue. Your season list on Overview is ranked only.
      </p>
      {notice}
      <ul>
        {insights.roles.map((r) => {
          const low = isLowSample(r.games)
          return (
            <Collapsible.Root key={r.role} asChild defaultOpen={r.role === main}>
              <li className="group/role seam-b last:border-b-0">
                <Collapsible.Trigger className="grid w-full grid-cols-[minmax(0,1fr)_auto_16px] items-center gap-x-4 px-4 py-3 text-left transition-colors duration-150 hover:bg-raised-2">
                  <span className="min-w-0">
                    <span className="block font-semibold text-fg">{roleLabel[r.role]}</span>
                    <span className="flex flex-wrap items-center gap-2 text-13 text-fg-faint">
                      {games(r.games)} · {r.champions.length} {r.champions.length === 1 ? 'champion' : 'champions'}
                      {low && <LowSampleTag />}
                    </span>
                  </span>
                  <span className="text-right leading-tight">
                    <span className={cn('block font-label text-24 font-bold', low ? 'text-fg-sub' : 'text-fg')}>
                      {pct(r.wins, r.games)}
                    </span>
                    <span className="block text-11 text-fg-faint">{record(r.wins, r.games - r.wins)}</span>
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className="size-4 text-fg-faint transition-transform duration-200 group-data-[state=open]/role:rotate-180"
                  />
                </Collapsible.Trigger>
                <Collapsible.Content className={COLLAPSE}>
                  <RoleChampions champions={r.champions} byId={byId} asOf={asOf} />
                </Collapsible.Content>
              </li>
            </Collapsible.Root>
          )
        })}
      </ul>
    </Panel>
  )
}

function RoleChampions({
  champions,
  byId,
  asOf,
}: {
  champions: Insights['roles'][number]['champions']
  byId: Map<string, MatchSummary>
  asOf: string
}) {
  const [all, setAll] = useState(false)
  const shown = all ? champions : champions.slice(0, CHAMPS_SHOWN)
  return (
    <div className="bg-raised-2 px-4 pt-0.5 pb-2 seam-t">
      <ul>
        {shown.map((c) => {
          const low = isLowSample(c.games)
          return (
            <Collapsible.Root key={c.championId} asChild>
              <li className="group/champ seam-t first:border-t-0">
                <Collapsible.Trigger className="grid w-full grid-cols-[24px_minmax(0,1fr)_auto_16px] items-center gap-x-3 py-1.5 text-left text-13 transition-colors duration-150 hover:bg-raised">
                  <ChampionIcon championId={c.championId} name={c.championName} size={24} />
                  <span className="min-w-0">
                    <span className="block truncate">{c.championName}</span>
                    <span className="flex items-center gap-2 text-12 text-fg-faint">
                      {games(c.games)} {low && <LowSampleTag />}
                    </span>
                  </span>
                  <span className="text-right leading-tight">
                    <span className={cn('block font-label text-16 font-bold', low && 'text-fg-faint')}>
                      {pct(c.wins, c.games)}
                    </span>
                    <span className="block text-11 text-fg-faint">{record(c.wins, c.games - c.wins)}</span>
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className="size-4 text-fg-faint transition-transform duration-200 group-data-[state=open]/champ:rotate-180"
                  />
                </Collapsible.Trigger>
                <Collapsible.Content className={COLLAPSE}>
                  <div className="pl-9">
                    <ProvingGames
                      proving={provingFor(byId, c.matchIds)}
                      games={c.games}
                      wins={c.wins}
                      asOf={asOf}
                      champion={{ id: c.championId, name: c.championName }}
                      className="bg-transparent px-0 pt-0.5 pb-1.5"
                    />
                  </div>
                </Collapsible.Content>
              </li>
            </Collapsible.Root>
          )
        })}
      </ul>
      {champions.length > CHAMPS_SHOWN && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className="pt-1.5 label-caps text-12 text-accent hover:text-fg"
        >
          {all ? 'Show fewer' : `Show all ${champions.length}`}
        </button>
      )}
    </div>
  )
}

// ── Patch drift ─────────────────────────────────────────────────────────────────────────────────────────────────

export function PatchDrift({
  patches,
  matches,
  asOf,
  notice,
}: {
  patches: Insights['patches']
  matches: MatchSummary[]
  asOf: string
  notice: ReactNode
}) {
  const [open, setOpen] = useState<string | null>(null)
  const byId = new Map(matches.map((m) => [m.id, m]))
  const shown = patches.slice(0, MAX_PATCHES)
  const [only] = shown
  const sel = shown.find((p) => p.patch === open)
  const aside =
    only && shown.length === 1
      ? `Patch ${only.patch}`
      : patches.length > MAX_PATCHES
        ? `Last ${MAX_PATCHES} of ${patches.length} patches`
        : `${patches.length} patches · newest first`
  return (
    <Panel id="patches-h" title="Patch drift" aside={aside}>
      {notice}
      {only && shown.length === 1 ? (
        <>
          <PatchRow patch={only}>
            <ProvingGames proving={provingFor(byId, only.matchIds)} games={only.games} wins={only.wins} asOf={asOf} />
          </PatchRow>
          <p className="px-4 py-2.5 text-13 text-fg-sub seam-t">
            All your games here are on {only.patch}, so there's nothing to compare yet. Drift shows once the next patch
            lands.
          </p>
        </>
      ) : (
        <>
          <Columns
            // Oldest to newest, left to right, like time on any chart.
            cols={[...shown].reverse().map((p) => {
              const on = p.patch === open
              return {
                key: p.patch,
                label: <b className="font-semibold text-fg">{p.patch}</b>,
                sub: `KDA ${p.kda.toFixed(1)}`,
                games: p.games,
                wins: p.wins,
                toggle: {
                  expanded: on,
                  controls: 'patch-games',
                  label: `Patch ${p.patch}: ${pct(p.wins, p.games)} win rate, ${record(p.wins, p.games - p.wins)}, KDA ${p.kda.toFixed(1)}, ${games(p.games)}. ${on ? 'Hide' : 'Show'} its games`,
                  onClick: () => setOpen(on ? null : p.patch),
                },
              }
            })}
          />
          <div id="patch-games">
            {sel ? (
              <div className="pb-2.5">
                <ProvingGames
                  key={sel.patch}
                  heading={`Patch ${sel.patch}`}
                  proving={provingFor(byId, sel.matchIds)}
                  games={sel.games}
                  wins={sel.wins}
                  asOf={asOf}
                />
              </div>
            ) : (
              <p className="px-4 pb-2.5 text-center text-12 text-fg-faint">Tap a patch to see its games.</p>
            )}
          </div>
        </>
      )}
    </Panel>
  )
}

/** The lone-patch row: a lever-style trigger plus the games it opens to. */
function PatchRow({ patch, children }: { patch: Insights['patches'][number]; children: ReactNode }) {
  const low = isLowSample(patch.games)
  return (
    <Collapsible.Root className="group/patch">
      <Collapsible.Trigger className="grid w-full grid-cols-[minmax(0,1fr)_auto_16px] items-center gap-x-4 px-4 py-3 text-left transition-colors duration-150 hover:bg-raised-2">
        <span className="min-w-0">
          <span className="block font-semibold text-fg">Patch {patch.patch}</span>
          <span className="flex flex-wrap items-center gap-2 text-13 text-fg-faint">
            {games(patch.games)} · KDA {patch.kda.toFixed(1)}
            {low && <LowSampleTag />}
          </span>
        </span>
        <span className="text-right leading-tight">
          <span className={cn('block font-label text-24 font-bold', low ? 'text-fg-sub' : 'text-fg')}>
            {pct(patch.wins, patch.games)}
          </span>
          <span className="block text-11 text-fg-faint">{record(patch.wins, patch.games - patch.wins)}</span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className="size-4 text-fg-faint transition-transform duration-200 group-data-[state=open]/patch:rotate-180"
        />
      </Collapsible.Trigger>
      <Collapsible.Content className={COLLAPSE}>{children}</Collapsible.Content>
    </Collapsible.Root>
  )
}
