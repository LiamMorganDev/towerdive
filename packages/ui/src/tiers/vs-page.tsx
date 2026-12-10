import type { RiotId, Role, VsResponse } from '@towerdive/shared'
import { LowSampleTag } from '../components/low-sample.tsx'
import { Panel } from '../components/panel.tsx'
import { ResultMark } from '../components/result-mark.tsx'
import { ChampionIcon } from '../components/riot-art.tsx'
import { ago, roleLabel } from '../lib/format.ts'
import { isLowSample } from '../lib/sample.ts'
import { cn } from '../lib/utils.ts'
import { TopNav } from '../profile/nav.tsx'
import type { Me } from './me.ts'
import {
  AppLink,
  BRACKET_LABEL,
  champHref,
  compact,
  MATCHUP_LOW_SAMPLE,
  type Navigate,
  REGION_LABEL,
  Segmented,
} from './parts.tsx'

type Side = { id: string; name: string }
export type VsPageProps = {
  a: Side
  b: Side
  vs: VsResponse
  me: Me | null
  /** The player's own games; null until fetched (or when no `me`). */
  you: VsResponse['you']
  onRole: (role: Role) => void
  onNavigate?: Navigate | undefined
  onSearch?: ((id: RiotId) => void) | undefined
}

const DISCLAIMER =
  "towerdive isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties."
/** Bar length at full width per lane stat, per game. */
const LANE = [
  { key: 'goldAt15', label: 'Gold @15', full: 400, unit: 'g', digits: 0 },
  { key: 'xpAt15', label: 'XP @15', full: 400, unit: '', digits: 0 },
  { key: 'csAt15', label: 'CS @15', full: 6, unit: '', digits: 1 },
] as const

/** Champion vs champion in one lane: who wins, how the lane goes at 15, and the player's own games. */
export function VsPage({ a, b, vs, me, you, onRole, onNavigate, onSearch }: VsPageProps) {
  const m = vs.matchup
  const role = vs.role
  return (
    <div className="min-h-dvh">
      <TopNav onOpenProfile={onSearch} onNavigate={onNavigate} />
      <main className="mx-auto flex max-w-[896px] min-w-0 flex-col gap-4 px-4 pt-4 pb-6 md:px-10 md:pt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <AppLink
            href={`${champHref(a.id, role ?? undefined)}`}
            onNavigate={onNavigate}
            className="text-12 text-fg-faint hover:text-fg hover:underline"
          >
            ← {a.name} matchups
          </AppLink>
          {vs.roles.length > 0 && role && (
            <Segmented
              label="Role"
              value={role}
              options={vs.roles.map((r) => ({ value: r, label: roleLabel[r] }))}
              onChange={onRole}
            />
          )}
        </div>

        <section aria-labelledby="vs-h">
          <div className="mb-1.5 flex items-center justify-between gap-3">
            <ChampionIcon championId={a.id} name={a.name} size={40} />
            <h1 id="vs-h" className="text-center font-label text-22 leading-tight font-bold">
              {a.name} vs {b.name}
            </h1>
            <ChampionIcon championId={b.id} name={b.name} size={40} />
          </div>
          {m ? (
            <>
              <SplitBar a={a} b={b} wins={m.wins} games={m.games} />
              <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-12 text-fg-faint">
                {compact(m.games)} games · {roleLabel[m.role]} · {REGION_LABEL[m.region]} · {BRACKET_LABEL[m.bracket]}
                {m.games < MATCHUP_LOW_SAMPLE && <LowSampleTag short />}
              </p>
            </>
          ) : (
            <p className="rounded-fc bg-raised px-3 py-2 text-13 text-fg-sub seam">
              No stored lane games for {a.name} against {b.name} yet. Matchups refresh once a day.
            </p>
          )}
        </section>

        {m && (
          <Panel title="Lane at 15 min" aside={`u.gg · ${compact(m.games)} games`}>
            <div className="grid gap-1 px-4 py-2.5">
              {LANE.map((s) => (
                <LaneRow key={s.key} stat={s} value={m[s.key]} a={a} b={b} />
              ))}
            </div>
          </Panel>
        )}

        {me ? (
          <Panel title={`Your games vs ${b.name}`} aside="this season" busy={!you}>
            <YourGames you={you} asOf={vs.asOf} />
          </Panel>
        ) : (
          <p className="rounded-fc bg-raised px-3 py-2 text-13 text-fg-sub seam">
            Set your profile to see your own games vs {b.name}.{' '}
            <button
              type="button"
              className="cursor-pointer text-accent underline-offset-2 hover:underline"
              onClick={() => document.querySelector<HTMLInputElement>('header input[type="search"]')?.focus()}
            >
              Find your profile
            </button>
          </p>
        )}

        <Panel
          title="Build adjustments"
          aside={<span className="rounded-[3px] bg-seam px-1.5 label-caps text-11 text-fg-sub">Soon</span>}
        >
          <span className="sr-only">Coming later.</span>
        </Panel>
      </main>
      <footer className="px-4 py-6 text-12 text-fg-faint seam-t md:px-10">
        <p className="mx-auto max-w-[896px]">{DISCLAIMER}</p>
      </footer>
    </div>
  )
}

/** One bar split by win rate: round mark = the champion's share, diamond = the opponent's. */
function SplitBar({ a, b, wins, games }: { a: Side; b: Side; wins: number; games: number }) {
  const pa = games ? (100 * wins) / games : 50
  return (
    <div
      role="img"
      aria-label={`${a.name} wins ${pa.toFixed(1)}%, ${b.name} wins ${(100 - pa).toFixed(1)}%`}
      className="flex h-7 overflow-hidden rounded-fc font-label text-14 font-bold text-accent-ink"
    >
      <span
        className="flex items-center gap-1.5 bg-win px-2.5 motion-safe:animate-[fc-grow_600ms_cubic-bezier(0.16,1,0.3,1)]"
        style={{ width: `${pa}%` }}
      >
        {pa.toFixed(1)}% <span className="inline-block size-2 shrink-0 rounded-full bg-current" />
      </span>
      <span className="flex flex-1 items-center justify-end gap-1.5 bg-loss px-2.5">
        <span className="inline-block size-[7px] shrink-0 rotate-45 bg-current" />
        {(100 - pa).toFixed(1)}%
      </span>
    </div>
  )
}

function LaneRow({ stat, value, a, b }: { stat: (typeof LANE)[number]; value: number | null; a: Side; b: Side }) {
  const w = value === null ? 0 : Math.min(100, (100 * Math.abs(value)) / stat.full)
  const shown = value === null ? '–' : `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(stat.digits)}${stat.unit}`
  const even = value === null || Math.abs(value) < (stat.digits ? 0.05 : 0.5)
  return (
    <div className="grid grid-cols-[64px_1fr_1fr_88px] items-center gap-1.5 py-1 text-13">
      <span className="col-span-full text-center text-11 text-fg-faint">{stat.label}</span>
      <b className={cn('font-semibold', even ? 'text-fg-faint' : value >= 0 ? 'text-win' : 'text-loss')}>{shown}</b>
      <span aria-hidden="true" className="relative h-2.5 rounded-[3px] bg-seam">
        {value !== null && value < 0 && (
          <span className="absolute inset-y-0 right-0 rounded-[3px] bg-loss" style={{ width: `${w}%` }} />
        )}
      </span>
      <span aria-hidden="true" className="relative h-2.5 rounded-[3px] bg-seam">
        {value !== null && value > 0 && (
          <span className="absolute inset-y-0 left-0 rounded-[3px] bg-win" style={{ width: `${w}%` }} />
        )}
      </span>
      <span className="text-right text-12 text-fg-faint">
        {even ? 'Even' : `${value >= 0 ? a.name : b.name} ahead`}
      </span>
    </div>
  )
}

function YourGames({ you, asOf }: { you: VsResponse['you']; asOf: string }) {
  if (!you) return <p className="p-4 text-13 text-fg-faint">Loading your games…</p>
  if (!you.games) return <p className="p-4 text-13 text-fg-sub">No ranked games in this matchup this season yet.</p>
  return (
    <>
      <div className="px-4 py-2 seam-b">
        <div className="font-label text-22 font-bold">
          {you.wins}W {you.games - you.wins}L
        </div>
        <div className="flex items-center gap-1.5 text-12 text-fg-faint">
          {Math.round((100 * you.wins) / you.games)}% · {you.games} {you.games === 1 ? 'game' : 'games'}
          {isLowSample(you.games) && <LowSampleTag short />}
        </div>
      </div>
      <ul>
        {you.matches.map((g) => (
          <li key={g.id} className="flex items-center gap-2.5 px-4 py-2 text-13 seam-b last:border-b-0">
            <ResultMark result={g.result} withLabel labelClassName="normal-case tracking-normal font-normal text-fg" />
            <span className="text-fg-faint">
              {g.kills}/{g.deaths}/{g.assists}
            </span>
            <span className="ml-auto text-fg-faint">{ago(g.playedAt, asOf)}</span>
          </li>
        ))}
      </ul>
    </>
  )
}
