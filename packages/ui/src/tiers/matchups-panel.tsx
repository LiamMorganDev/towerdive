import type { MatchupRow, Role, YouMatchup } from '@towerdive/shared'
import { ChevronRight } from 'lucide-react'
import { type FormEvent, useId } from 'react'
import { Panel } from '../components/panel.tsx'
import { ChampionIcon } from '../components/riot-art.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { roleLabel } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'
import { AppLink, compact, MATCHUP_LOW_SAMPLE, type Navigate, vsHref } from './parts.tsx'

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

/** Champion page: best and worst lane matchups in the selected role, each linking to the full matchup page. */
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
        <div aria-hidden="true" className="grid md:grid-cols-2">
          {['Best matchups', 'Worst matchups'].map((t, c) => (
            <div key={t} className={cn(c === 1 && 'max-md:seam-t md:seam-l')}>
              <h3 className="px-4 py-2 label-caps text-12 text-fg-faint">{t}</h3>
              <ul>
                {Array.from({ length: SHOWN }, (_, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder rows
                  <li key={i} className="flex items-center gap-2.5 px-4 py-2 seam-t">
                    <Skeleton className="size-7 shrink-0 rounded-[4px]" />
                    <span className="flex flex-1 flex-col gap-1.5">
                      <Skeleton className="h-3.5 w-20" />
                      <Skeleton className="h-2.5 w-16" />
                    </span>
                    <Skeleton className="h-5 w-16" />
                    <span className="w-4" />
                  </li>
                ))}
              </ul>
            </div>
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
    <li className="seam-t">
      <AppLink
        href={vsHref(ctx.champion.id, r.opponentId, ctx.role)}
        onNavigate={ctx.onNavigate}
        className="grid w-full grid-cols-[28px_minmax(0,1fr)_auto_16px] items-center gap-x-2.5 px-4 py-2 transition-colors duration-150 hover:bg-raised-2"
      >
        <ChampionIcon championId={r.opponentId} name={name} size={28} />
        <span className="min-w-0">
          <span className="block truncate font-semibold text-fg">
            {name}
            <span className="sr-only"> matchup</span>
          </span>
          <span className="flex flex-wrap items-center gap-x-1.5 text-12 text-fg-faint">
            {compact(r.games)} games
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
        <ChevronRight aria-hidden="true" className="size-4 text-fg-faint" />
      </AppLink>
    </li>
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
