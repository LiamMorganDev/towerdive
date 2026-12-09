// PoC scraper (SPEC §2): private deploy only, replaced by the Riot crawler before public launch.
// Endpoint and positional layout: docs/BUILD_SOURCES.md#ugg.
import { type BuildCandidate, type BuildSource, buildCandidateSchema, type Role } from '@towerdive/shared'

const VERSIONS_URL = 'https://static.bigbrain.gg/assets/lol/riot_patch_update/prod/ugg/ugg-api-versions.json'
const REGION_WORLD = '12'
const RANK_EMERALD_PLUS = '17'
const ROLES: Record<string, Role> = { '1': 'JUNGLE', '2': 'UTILITY', '3': 'BOTTOM', '4': 'TOP', '5': 'MIDDLE' }

// Positional arrays; most blocks are [games, wins, ...], item options and the total are [.., wins, games].
type Block<T> = [games: number, wins: number, value: T]
type UggBuild = [
  runes: [number, number, number, number, number[]],
  spells: Block<number[]>,
  starter: Block<number[]>,
  core: Block<number[]>,
  skills: [number, number, string[], string],
  itemSlots: [id: number, wins: number, games: number][][],
  total: [wins: number, games: number],
  unknown: unknown,
  shards: Block<string[]>,
  ...rest: unknown[],
]
export type UggOverview = Record<string, Record<string, Record<string, [UggBuild, string]>>>

/** Newest patch u.gg serves, as "16_23", with the overview file version. */
export async function latestUggPatch(fetchJson = getJson): Promise<{ patch: string; overview: string }> {
  const versions = (await fetchJson(VERSIONS_URL)) as Record<string, { overview: string }>
  const num = (p: string) => p.split('_').map(Number) as [number, number]
  const [patch] = Object.keys(versions).sort((a, b) => num(b)[0] - num(a)[0] || num(b)[1] - num(a)[1])
  const entry = patch && versions[patch]
  if (!patch || !entry) throw new Error('u.gg versions manifest is empty')
  return { patch, overview: entry.overview }
}

export function parseUggOverview(championKey: number, patch: string, overview: UggOverview): BuildCandidate[] {
  const roles = overview[REGION_WORLD]?.[RANK_EMERALD_PLUS]
  if (!roles) throw new Error(`u.gg ${championKey}: no world/emerald+ data`)
  return Object.entries(roles).flatMap(([roleId, [b]]) => {
    const role = ROLES[roleId]
    if (!role) return []
    const [runes, spells, starter, core, skills, itemSlots, [wins, games], , shards] = b
    const situational = new Map<number, { games: number; wins: number }>()
    // Slots 0-2 = 4th/5th/6th item; slot 3 = consumables (wards, pots, elixirs), skipped.
    // Summed across slots, so one game can count an item more than once; only used for ranking.
    for (const [id, w, g] of itemSlots.slice(0, 3).flat()) {
      const s = situational.get(id) ?? { games: 0, wins: 0 }
      situational.set(id, { games: s.games + g, wins: s.wins + w })
    }
    return buildCandidateSchema.parse({
      source: 'ugg',
      championKey,
      role,
      patch: patch.replace('_', '.'),
      games,
      wins,
      runes: [
        {
          games: runes[0],
          wins: runes[1],
          // shortcut: shards have their own sample on u.gg; reported under the rune page's. Fine for ranking pages.
          value: { primaryStyle: runes[2], subStyle: runes[3], perks: runes[4], shards: shards[2].map(Number) },
        },
      ],
      spells: [{ games: spells[0], wins: spells[1], value: spells[2] }],
      starterItems: [{ games: starter[0], wins: starter[1], value: starter[2] }],
      coreItems: [{ games: core[0], wins: core[1], value: core[2] }],
      boots: [],
      situationalItems: [...situational].map(([value, s]) => ({ ...s, value })).sort((x, y) => y.games - x.games),
      skillOrder: [{ games: skills[0], wins: skills[1], value: { levels: skills[2], maxOrder: [...skills[3]] } }],
    })
  })
}

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`GET ${url} → ${res.status}`)
  return res.json()
}

export const ugg: BuildSource = {
  id: 'ugg',
  async fetchChampion(championKey) {
    const { patch, overview } = await latestUggPatch()
    const url = `https://stats2.u.gg/lol/1.5/overview/${patch}/ranked_solo_5x5/${championKey}/${overview}.json`
    return parseUggOverview(championKey, patch, (await getJson(url)) as UggOverview)
  },
}
