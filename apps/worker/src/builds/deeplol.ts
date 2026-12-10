// PoC scraper (SPEC §2): private deploy only, replaced by the Riot crawler before public launch.
// Endpoint and shape: docs/BUILD_SOURCES.md#deeplol.
// Champion-level sample only: its build_lst has tiny samples and per-option win rates of 0, so every option list is empty.
// shortcut: pick/ban rate are dropped (BuildCandidate has no field for them); add when the champion page shows them.
import { type BuildCandidate, type BuildSource, buildCandidateSchema, type Role } from '@towerdive/shared'
import { getJson, mainRoles } from './http.ts'

const API = 'https://b2c-api-cdn.deeplol.gg'
const LANES: Record<string, Role> = {
  Top: 'TOP',
  Jungle: 'JUNGLE',
  Middle: 'MIDDLE',
  Bot: 'BOTTOM',
  Supporter: 'UTILITY',
}

export type DeeplolBuild = {
  build_by_lane: Record<string, { games: number | null; win_rate: number }>
}

export function parseDeeplol(championKey: number, patch: string, res: DeeplolBuild): BuildCandidate[] {
  const out = Object.entries(LANES).flatMap(([lane, role]) => {
    const l = res.build_by_lane[lane]
    if (!l || typeof l.games !== 'number' || l.games === 0) return []
    return buildCandidateSchema.parse({
      source: 'deeplol',
      championKey,
      role,
      patch,
      games: l.games,
      wins: Math.round(l.games * l.win_rate),
      runes: [],
      spells: [],
      starterItems: [],
      coreItems: [],
      boots: [],
      situationalItems: [],
      skillOrder: [],
    })
  })
  return mainRoles(out)
}

export function createDeeplol(fetchJson: (url: string) => Promise<unknown> = getJson): BuildSource {
  // One version lookup per run (10 min), not per champion.
  let version: { at: number; v: Promise<string> } | undefined
  const patch = () => {
    if (!version || Date.now() - version.at > 600_000) {
      const v = fetchJson(`${API}/champion/version?cnt=1`).then((r) => (r as { recent_version: string }).recent_version)
      version = { at: Date.now(), v }
      v.catch(() => (version = undefined))
    }
    return version.v
  }
  return {
    id: 'deeplol',
    async fetchChampion(championKey) {
      const recent_version = await patch()
      // KR only: ALL returns {}. Emerald+ matches the other sources.
      const url = `${API}/champion/build?champion_id=${championKey}&tier=Emerald%2B&platform_id=KR&game_version=${recent_version}`
      return parseDeeplol(championKey, recent_version, (await fetchJson(url)) as DeeplolBuild)
    },
  }
}

export const deeplol = createDeeplol()
