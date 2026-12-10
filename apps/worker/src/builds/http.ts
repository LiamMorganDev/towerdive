import { expectOk, http } from '../profiles/http.ts'

// Shared by the Blitz / lolalytics / deeplol adapters; profiles/http adds the browser UA, per-site origin and timeout.
export const getJson = async (url: string): Promise<unknown> => expectOk(url, await http(url))

/**
 * Drop off-meta roles: sources return a thin sample for every lane (Aatrox support: 117 games vs 13k top),
 * which would otherwise create a merged build for a role nobody plays. Keeps roles with >=5% of the busiest role's games.
 */
export function mainRoles<T extends { games: number }>(candidates: T[]): T[] {
  const max = Math.max(0, ...candidates.map((c) => c.games))
  return candidates.filter((c) => c.games > 0 && c.games >= max * 0.05)
}
