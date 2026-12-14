import type { Role, TierRow } from '@towerdive/shared'

/** Role Order (ties go to the earlier role). */
export const ROLES: readonly Role[] = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']

/** Champion key → share of its games per role (0–1), from the tier list rows (one row per champion × role). */
export type RoleShares = Map<number, Partial<Record<Role, number>>>

export function roleShares(rows: TierRow[]): RoleShares {
  const games = new Map<number, Partial<Record<Role, number>>>()
  for (const r of rows) {
    const m = games.get(r.championKey) ?? {}
    m[r.role] = (m[r.role] ?? 0) + r.games
    games.set(r.championKey, m)
  }
  const out: RoleShares = new Map()
  for (const [key, m] of games) {
    const total = Object.values(m).reduce((a, b) => a + (b ?? 0), 0)
    out.set(key, Object.fromEntries(Object.entries(m).map(([r, g]) => [r, total ? (g ?? 0) / total : 0])))
  }
  return out
}

/** Every way to give `n` distinct roles out of `pool`, in Role Order first. */
function* arrangements(pool: Role[], n: number): Generator<Role[]> {
  if (n === 0) return yield []
  for (const [i, r] of pool.entries()) {
    for (const rest of arrangements([...pool.slice(0, i), ...pool.slice(i + 1)], n - 1)) yield [r, ...rest]
  }
}

/**
 * Enemy champion key → its guessed role: the assignment of distinct roles with the highest total role share (ties →
 * Role Order). `fixed` (the user's role dropdowns) wins for those champions; the rest share the roles left over.
 */
export function guessRoles(enemies: number[], shares: RoleShares, fixed: ReadonlyMap<number, Role>): Map<number, Role> {
  const out = new Map<number, Role>()
  const free: number[] = []
  for (const k of enemies) {
    const f = fixed.get(k)
    if (f) out.set(k, f)
    else free.push(k)
  }
  const left = ROLES.filter((r) => ![...out.values()].includes(r))
  // More free champions than roles left (the user put two on one role): the spares fall back to their best role.
  const n = Math.min(free.length, left.length)
  let best: Role[] = []
  let bestScore = -1
  for (const a of arrangements(left, n)) {
    const score = a.reduce((s, r, i) => s + (shares.get(free[i] ?? 0)?.[r] ?? 0), 0)
    if (score > bestScore + 1e-9) {
      best = a
      bestScore = score
    }
  }
  for (const [i, k] of free.entries()) out.set(k, best[i] ?? mainRole(shares, k) ?? 'TOP')
  return out
}

/** The champion's most-played role (ties → Role Order); null when it has no tier rows. */
export function mainRole(shares: RoleShares, key: number): Role | null {
  const m = shares.get(key)
  if (!m) return null
  let best: Role | null = null
  for (const r of ROLES) if ((m[r] ?? 0) > (best ? (m[best] ?? 0) : 0)) best = r
  return best
}

/** Under this share of a champion's games, its role is "off-role". */
export const OFF_ROLE_SHARE = 0.2

/** "Off-role · mostly Mid (71%)": `role` holds under 20% of the champion's games. Null when on-role or unknown. */
export function offRole(shares: RoleShares, key: number, role: Role): { mostly: Role; share: number } | null {
  const m = shares.get(key)
  const mostly = mainRole(shares, key)
  if (!m || !mostly || (m[role] ?? 0) >= OFF_ROLE_SHARE || mostly === role) return null
  return { mostly, share: m[mostly] ?? 0 }
}
