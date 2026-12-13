import type { BuildCandidate, BuildSource, MergedBuild } from '@towerdive/shared'
import { blitz } from './blitz.ts'
import { deeplol } from './deeplol.ts'
import { lolalytics } from './lolalytics.ts'
import { hasOptions, mergeBuilds } from './merge.ts'
import { opgg } from './opgg.ts'
import { ugg } from './ugg.ts'

export const BUILD_SOURCES: BuildSource[] = [ugg, opgg, blitz, lolalytics, deeplol]

/**
 * Fetch one champion from every source, merge per role, save each role.
 * One source failing still saves the others' data; all failing throws so BullMQ retries.
 */
export async function refreshChampionBuilds(
  championKey: number,
  save: (b: MergedBuild) => Promise<void>,
  sources = BUILD_SOURCES,
  onResult?: (id: string, ok: boolean) => void,
): Promise<{ roles: number; failed: string[] }> {
  const results = await Promise.allSettled(sources.map((s) => s.fetchChampion(championKey)))
  sources.forEach((s, i) => {
    onResult?.(s.id, results[i]?.status === 'fulfilled')
  })
  const failed = sources.flatMap((s, i) => {
    const r = results[i]
    return r?.status === 'rejected' ? [`${s.id}: ${String(r.reason)}`] : []
  })
  if (failed.length === sources.length)
    throw new Error(`all build sources failed for ${championKey}: ${failed.join('; ')}`)

  const byRole = new Map<string, BuildCandidate[]>()
  for (const r of results) {
    if (r.status !== 'fulfilled') continue
    for (const c of r.value) byRole.set(c.role, [...(byRole.get(c.role) ?? []), c])
  }
  // Totals-only sources (deeplol) must not keep a role alive or count as a success on their own:
  // saving a role without options would overwrite a good build.
  const roles = [...byRole.values()].filter((cs) => cs.some(hasOptions))
  if (roles.length === 0) {
    throw new Error(
      `no build source returned options for ${championKey}${failed.length ? `: ${failed.join('; ')}` : ''}`,
    )
  }
  for (const candidates of roles) await save(mergeBuilds(candidates))
  return { roles: roles.length, failed }
}

/** Every champion's numeric key from the latest Data Dragon patch. */
export async function championKeys(): Promise<number[]> {
  const [version] = (await (await fetch('https://ddragon.leagueoflegends.com/api/versions.json')).json()) as string[]
  const res = await fetch(`https://ddragon.leagueoflegends.com/cdn/${version}/data/en_US/champion.json`)
  if (!res.ok) throw new Error(`ddragon champion.json → ${res.status}`)
  const { data } = (await res.json()) as { data: Record<string, { key: string }> }
  return Object.values(data).map((c) => Number(c.key))
}
