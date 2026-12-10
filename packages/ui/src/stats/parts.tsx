import { cn } from '../lib/utils.ts'

export const DISCLAIMER =
  "towerdive isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties."

export const pc = (x: number, digits = 1) => `${x.toFixed(digits)}%`
/** Win rate in percent (0 when there are no games). */
export const wrOf = (r: { wins: number; games: number }) => (r.games ? (100 * r.wins) / r.games : 0)
/** Games-weighted win rate of a set of rows: the "average" every ▲▼ compares against. */
export function avgWr(rows: { wins: number; games: number }[]) {
  const g = rows.reduce((s, r) => s + r.games, 0)
  return g ? (100 * rows.reduce((s, r) => s + r.wins, 0)) / g : 50
}
/** Whole game minutes: 12.4 → "12 min"; minute 0 is the starting purchase. */
export function mins(min: number) {
  return Math.round(min) === 0 ? 'Start' : `${Math.round(min)} min`
}

/** "Win rate vs the average": ▲ above (win blue), ▼ below (loss pink), ±0 within 0.3. The shape carries it, never colour alone. */
export function Vs({ delta, className }: { delta: number; className?: string | undefined }) {
  const flat = Math.abs(delta) < 0.3
  return (
    <span
      className={cn(
        'min-w-11 text-right text-12',
        flat ? 'text-fg-faint' : delta > 0 ? 'text-win' : 'text-loss',
        className,
      )}
    >
      {flat ? (
        '±0'
      ) : (
        <>
          <span aria-hidden="true">{delta > 0 ? '▲' : '▼'} </span>
          {Math.abs(delta).toFixed(1)}
        </>
      )}
      <span className="sr-only">{flat ? ' about average' : delta > 0 ? ' above average' : ' below average'}</span>
    </span>
  )
}

/** The win rate with its ▲▼ against `avg`. */
export function WrVs({
  wins,
  games,
  avg,
  className,
  vsClassName,
}: {
  wins: number
  games: number
  avg: number
  className?: string | undefined
  vsClassName?: string | undefined
}) {
  const wr = wrOf({ wins, games })
  return (
    <span className={cn('inline-flex items-center justify-end gap-1.5', className)}>
      <b className="font-semibold">{pc(wr)}</b>
      <Vs delta={wr - avg} className={vsClassName} />
    </span>
  )
}

export function NoData() {
  return <p className="p-4 text-13 text-fg-faint">No data for this yet.</p>
}

/** Footer toggle for a list cut to its top rows: "Show all N" in mauve, "Show fewer" once open. */
export function ShowAll({
  open,
  total,
  onToggle,
  className,
}: {
  open: boolean
  total: number
  onToggle: () => void
  className?: string | undefined
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className={cn('w-full py-2.5 label-caps text-12 text-accent seam-t hover:bg-raised-2 hover:text-fg', className)}
    >
      {open ? 'Show fewer' : `Show all ${total}`}
    </button>
  )
}
