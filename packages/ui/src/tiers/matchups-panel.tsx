import type { MatchupRow, Role, YouMatchup } from '@towerdive/shared'
import { ChevronDown } from 'lucide-react'
import { Collapsible } from 'radix-ui'
import { type FormEvent, useId } from 'react'
import { LowSampleTag } from '../components/low-sample.tsx'
import { Panel } from '../components/panel.tsx'
import { ChampionIcon } from '../components/riot-art.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { roleLabel } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'
import { COLLAPSE } from '../profile/insights-more.tsx'
import { AppLink, champHref, compact, MATCHUP_LOW_SAMPLE, type Navigate, vsHref } from './parts.tsx'

export type MatchupsPanelProps = {
  champion: { id: string; name: string }
  role: Role
  /** Null while loading. */
  rows: MatchupRow[] | null
  you: YouMatchup[] | null
  /** Data Dragon id → name, every champion (the vs… box searches these). */
  names: Record<string, string>
  onNavigate?: Navigate | undefined
}

const SHOWN = 4
const wr = (r: { wins: number; games: number }) => (r.games ? r.wins / r.games : 0)
const signed = (v: number | null, digits = 0) =>
  v === null ? '–' : `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(digits)}`

/** Champion page: best and worst lane matchups in the selected role, each opening lane stats in place. */
export function MatchupsPanel({ champion, role, rows, you, names, onNavigate }: MatchupsPanelProps) {
  // Thin matchups swing wildly; rank only the ones with a real sample unless that leaves nothing.
  const solid = rows?.filter((r) => r.games >= MATCHUP_LOW_SAMPLE) ?? []
  const pool = solid.length ? solid : (rows ?? [])
  const byWr = [...pool].sort((a, b) => wr(b) - wr(a) || b.games - a.games)
  // Under 2 × SHOWN matchups (early patch), split them so neither column steals the other's.
  const half = Math.min(SHOWN, Math.ceil(byWr.length / 2))
  const best = byWr.slice(0, half)
  const worst = byWr.slice(half).reverse().slice(0, SHOWN)
  const ctx = { champion, role, you, names, onNavigate }
  return (
    <Panel
      title={`Matchups · ${roleLabel[role]}`}
      aside={<VsSearch champion={champion} role={role} names={names} onNavigate={onNavigate} />}
      busy={!rows}
    >
      {!rows ? (
        <div className="grid gap-3 p-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-9" />
          ))}
        </div>
      ) : !pool.length ? (
        <p className="p-4 text-fg-sub">
          No {roleLabel[role]} matchups for {champion.name} yet. They refresh once a day.
        </p>
      ) : (
        <div className="grid md:grid-cols-2">
          <Column title="Best matchups" rows={best} ctx={ctx} />
          <Column title="Worst matchups" rows={worst} ctx={ctx} className="max-md:seam-t md:seam-l" />
        </div>
      )}
    </Panel>
  )
}

type Ctx = Pick<MatchupsPanelProps, 'champion' | 'role' | 'you' | 'names' | 'onNavigate'>

function Column({ title, rows, ctx, className }: { title: string; rows: MatchupRow[]; ctx: Ctx; className?: string }) {
  return (
    <div className={className}>
      <h3 className="px-4 py-2 label-caps text-12 text-fg-faint">{title}</h3>
      {rows.length ? (
        <ul>
          {rows.map((r) => (
            <MatchupItem key={r.opponentKey} r={r} ctx={ctx} />
          ))}
        </ul>
      ) : (
        <p className="px-4 pb-3 text-13 text-fg-faint">Not enough matchups yet.</p>
      )}
    </div>
  )
}

function MatchupItem({ r, ctx }: { r: MatchupRow; ctx: Ctx }) {
  const name = ctx.names[r.opponentId] ?? r.opponentId
  const mine = ctx.you?.find((y) => y.opponentId === r.opponentId)
  const up = wr(r) >= 0.5
  return (
    <Collapsible.Root asChild>
      <li className="group/mu seam-t">
        <Collapsible.Trigger className="grid w-full grid-cols-[28px_minmax(0,1fr)_auto_16px] items-center gap-x-2.5 px-4 py-2 text-left transition-colors duration-150 hover:bg-raised-2">
          <ChampionIcon championId={r.opponentId} name={name} size={28} />
          <span className="min-w-0">
            <span className="block truncate font-semibold text-fg">{name}</span>
            <span className="flex flex-wrap items-center gap-x-1.5 text-12 text-fg-faint">
              {compact(r.games)} games
              {r.games < MATCHUP_LOW_SAMPLE && <LowSampleTag short />}
              {mine && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="rounded-[3px] bg-accent/18 px-1.5 text-11 text-accent">
                    You {mine.wins}W {mine.games - mine.wins}L
                  </span>
                </>
              )}
            </span>
          </span>
          <span className="font-label text-20 font-bold whitespace-nowrap text-fg">
            <span aria-hidden="true" className={up ? 'text-win' : 'text-loss'}>
              {up ? '▲' : '▼'}
            </span>{' '}
            {(100 * wr(r)).toFixed(1)}%
          </span>
          <ChevronDown
            aria-hidden="true"
            className="size-4 text-fg-faint transition-transform duration-200 group-data-[state=open]/mu:rotate-180"
          />
        </Collapsible.Trigger>
        <Collapsible.Content className={COLLAPSE}>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 bg-raised-2 py-2 pr-4 pl-[54px] text-12 text-fg-sub seam-t">
            <Lane label="Gold @15" value={r.goldAt15} />
            <Lane label="XP @15" value={r.xpAt15} />
            <Lane label="CS @15" value={r.csAt15} digits={1} />
            <AppLink
              href={vsHref(ctx.champion.id, r.opponentId, ctx.role)}
              onNavigate={ctx.onNavigate}
              className="text-accent hover:underline"
            >
              Full matchup →
            </AppLink>
            <AppLink
              href={champHref(r.opponentId, ctx.role)}
              onNavigate={ctx.onNavigate}
              className="text-accent hover:underline"
            >
              {name} →
            </AppLink>
          </div>
        </Collapsible.Content>
      </li>
    </Collapsible.Root>
  )
}

function Lane({ label, value, digits = 0 }: { label: string; value: number | null; digits?: number }) {
  return (
    <span>
      {label}{' '}
      <b className={cn('font-semibold', value === null ? 'text-fg-faint' : value >= 0 ? 'text-win' : 'text-loss')}>
        {signed(value, digits)}
      </b>
    </span>
  )
}

/** "vs… champion": pick any opponent (native datalist, so typing and screen readers just work) → the vs page. */
function VsSearch({ champion, role, names, onNavigate }: Pick<Ctx, 'champion' | 'role' | 'names' | 'onNavigate'>) {
  const id = useId()
  const options = Object.entries(names)
    .filter(([k]) => k !== champion.id)
    .sort((a, b) => a[1].localeCompare(b[1]))
  const open = (value: string) => {
    const v = value.trim().toLowerCase()
    const hit = options.find(([k, n]) => n.toLowerCase() === v || k.toLowerCase() === v)
    if (!hit) return false
    const href = vsHref(champion.id, hit[0], role)
    if (onNavigate) onNavigate(href)
    else window.location.assign(href)
    return true
  }
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    open(new FormData(e.currentTarget).get('vs')?.toString() ?? '')
  }
  return (
    <search>
      <form onSubmit={submit} className="flex">
        <label htmlFor={id} className="sr-only">
          Open {champion.name} against a champion
        </label>
        <input
          id={id}
          name="vs"
          list={`${id}-list`}
          placeholder="vs… champion"
          autoComplete="off"
          // A datalist pick arrives as one replacement; typed letters don't navigate (Enter does).
          onInput={(e) =>
            (e.nativeEvent as InputEvent).inputType === 'insertReplacementText' && open(e.currentTarget.value)
          }
          className="h-8 w-36 rounded-fc bg-raised px-2.5 text-12 text-fg seam placeholder:text-fg-faint focus:border-accent focus:outline-none"
        />
        <datalist id={`${id}-list`}>
          {options.map(([k, n]) => (
            <option key={k} value={n} />
          ))}
        </datalist>
      </form>
    </search>
  )
}
