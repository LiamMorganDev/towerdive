import type { Role } from '@towerdive/shared'

const ROLES: Role[] = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']
const SMITE = 11

function* permutations<T>(xs: T[]): Generator<T[]> {
  if (xs.length <= 1) yield xs
  else
    for (const [i, x] of xs.entries())
      for (const rest of permutations([...xs.slice(0, i), ...xs.slice(i + 1)])) yield [x, ...rest]
}

/**
 * Spectator gives no positions: Smite → Jungle, the rest by each champion's role share (Emerald+ tier data),
 * picking the assignment with the highest total share. A team that isn't five players gets no roles. Pure.
 */
export function guessRoles(
  team: { championKey: number; spells: [number, number] }[],
  games: Map<number, Partial<Record<Role, number>>>,
): (Role | null)[] {
  if (team.length !== 5) return team.map(() => null)
  const share = (key: number, role: Role) => {
    const g = games.get(key) ?? {}
    const total = Object.values(g).reduce((a, b) => a + (b ?? 0), 0)
    return total ? (g[role] ?? 0) / total : 0
  }
  const jungler = team.findIndex((p) => p.spells.includes(SMITE))
  const rest = team.map((_, i) => i).filter((i) => i !== jungler)
  const open = jungler >= 0 ? ROLES.filter((r) => r !== 'JUNGLE') : ROLES
  let best: Role[] = open
  let bestScore = -1
  for (const perm of permutations(open)) {
    const score = perm.reduce((a, r, j) => a + share(team[rest[j] as number]?.championKey ?? 0, r), 0)
    if (score > bestScore) {
      best = perm
      bestScore = score
    }
  }
  const out: (Role | null)[] = team.map(() => null)
  if (jungler >= 0) out[jungler] = 'JUNGLE'
  rest.forEach((i, j) => {
    out[i] = best[j] ?? null
  })
  return out
}
