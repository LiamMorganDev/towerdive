// PoC scraper (SPEC §2): private deploy only, replaced by the Riot crawler before public launch.
// Endpoint and shape: docs/BUILD_SOURCES.md#opgg.
import { type BuildCandidate, type BuildSource, buildCandidateSchema, type Role } from '@towerdive/shared'

const POSITIONS = { TOP: 'TOP', JUNGLE: 'JUNGLE', MID: 'MIDDLE', ADC: 'BOTTOM', SUPPORT: 'UTILITY' } as const
type Position = keyof typeof POSITIONS

type Option = { ids: number[]; play: number; win: number }
export type OpggChampion = {
  meta: { version: string }
  data: {
    summary: { positions: { name: Position; stats: { play: number; win_rate: number } }[] }
    summoner_spells: Option[]
    starter_items: Option[]
    core_items: Option[]
    boots: Option[]
    last_items: Option[]
    runes: {
      primary_page_id: number
      primary_rune_ids: number[]
      secondary_page_id: number
      secondary_rune_ids: number[]
      stat_mod_ids: number[]
      play: number
      win: number
    }[]
    skill_masteries: { ids: string[]; builds: { order: string[]; play: number; win: number }[] }[]
  }
}

const opt = <T>(o: Option, value: T) => ({ games: o.play, wins: o.win, value })

export function parseOpggChampion(championKey: number, position: Position, res: OpggChampion): BuildCandidate {
  const d = res.data
  const stats = d.summary.positions.find((p) => p.name === position)?.stats
  if (!stats) throw new Error(`op.gg ${championKey}: no ${position} stats`)
  return buildCandidateSchema.parse({
    source: 'opgg',
    championKey,
    role: POSITIONS[position],
    patch: res.meta.version,
    games: stats.play,
    wins: Math.round(stats.play * stats.win_rate),
    runes: d.runes.map((r) => ({
      games: r.play,
      wins: r.win,
      value: {
        primaryStyle: r.primary_page_id,
        subStyle: r.secondary_page_id,
        perks: [...r.primary_rune_ids, ...r.secondary_rune_ids],
        shards: r.stat_mod_ids,
      },
    })),
    spells: d.summoner_spells.map((o) => opt(o, o.ids)),
    starterItems: d.starter_items.map((o) => opt(o, o.ids)),
    coreItems: d.core_items.map((o) => opt(o, o.ids)),
    boots: d.boots.map((o) => opt(o, o.ids[0])),
    situationalItems: d.last_items.map((o) => opt(o, o.ids[0])),
    skillOrder: d.skill_masteries.flatMap((m) =>
      m.builds.map((b) => ({ games: b.play, wins: b.win, value: { levels: b.order, maxOrder: m.ids } })),
    ),
  })
}

export function opggUrl(championKey: number, position: Position): string {
  return `https://lol-api-champion.op.gg/api/GLOBAL/champions/ranked/${championKey}/${position}?tier=emerald_plus`
}

export function createOpgg(fetchJson: (url: string) => Promise<unknown> = getJson): BuildSource {
  return {
    id: 'opgg',
    async fetchChampion(championKey) {
      // Any position's response lists the roles the champion is played in; fetch TOP first to learn them.
      const first = (await fetchJson(opggUrl(championKey, 'TOP'))) as OpggChampion
      const positions = first.data.summary.positions.map((p) => p.name).filter((p) => p in POSITIONS)
      const out: BuildCandidate[] = []
      for (const p of positions) {
        const res = p === 'TOP' ? first : ((await fetchJson(opggUrl(championKey, p))) as OpggChampion)
        out.push(parseOpggChampion(championKey, p, res))
      }
      return out
    },
  }
}

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`GET ${url} → ${res.status}`)
  return res.json()
}

export const opgg = createOpgg()
