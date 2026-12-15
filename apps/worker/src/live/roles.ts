import type { Role } from '@towerdive/shared'

const ROLES: Role[] = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']
const SMITE = 11
type Counts = Partial<Record<Role, number>>

function* permutations<T>(xs: T[]): Generator<T[]> {
  if (xs.length <= 1) yield xs
  else
    for (const [i, x] of xs.entries())
      for (const rest of permutations([...xs.slice(0, i), ...xs.slice(i + 1)])) yield [x, ...rest]
}

/** Spectator omits lanes. Give global shares five games of weight so one off-role game cannot dominate. */
export function guessRoles(
  team: { championKey: number; spells: [number, number]; history?: Counts | undefined }[],
  games: Map<number, Counts>,
): (Role | null)[] {
  if (team.length !== 5) return team.map(() => null)
  const smites = team.filter((p) => p.spells.includes(SMITE))
  const scores = team.map(({ championKey, history = {} }) => {
    const global = games.get(championKey) ?? {}
    const total = Object.values(global).reduce((a, b) => a + b, 0)
    const prior = total ? 5 : 0
    const n = Object.values(history).reduce((a, b) => a + b, prior)
    return (role: Role) => (n ? ((history[role] ?? 0) + (prior * (global[role] ?? 0)) / (total || 1)) / n : 0)
  })
  let best: (Role | null)[] = []
  let bestScore = -1
  for (const perm of permutations(ROLES)) {
    if (smites.length === 1 && team[perm.indexOf('JUNGLE')] !== smites[0]) continue
    const score = perm.reduce((sum, role, i) => sum + (scores[i]?.(role) ?? 0), 0)
    if (score > bestScore + 1e-9) {
      best = perm
      bestScore = score
    } else if (Math.abs(score - bestScore) < 1e-9) {
      best = best.map((role, i) => (role === perm[i] ? role : null))
    }
  }
  return best
}
