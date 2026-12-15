import { type DuoPartner, RANKED_QUEUES } from '@towerdive/shared'
import { type EncounterRow, nameKey } from './encounters.ts'

/** The window and threshold (SPEC §3.1 Duo partners). */
const WINDOW = 20
const MIN_GAMES = 5
const RANKED: ReadonlySet<string> = new Set(RANKED_QUEUES)

const winRate = (d: DuoPartner) => (d.wins + d.losses ? d.wins / (d.wins + d.losses) : 0)

/**
 * Overview "Duo partners": players on the owner's team in 5+ of the owner's newest 20 ranked games (remakes excluded
 * from the window). Figures cover every stored game together, owner's view; remakes count as games, not in W–L.
 * Identity rules match encounters(): puuid, else lowercased Riot ID; a null-puuid row joins the same-name puuid player.
 */
export function duoPartners(ownerPuuid: string, rows: EncounterRow[]): DuoPartner[] {
  const mates = rows.filter((r) => r.p.puuid !== ownerPuuid && r.p.team === r.ownerTeam)
  const puuidByName = new Map<string, string>()
  for (const r of rows) if (r.p.puuid) puuidByName.set(nameKey(r.p), r.p.puuid)
  const keyOf = (r: EncounterRow) => {
    const puuid = r.p.puuid ?? puuidByName.get(nameKey(r.p)) ?? null
    return { puuid, key: puuid ?? `name:${nameKey(r.p)}` }
  }

  const newest = new Map<string, number>()
  for (const r of rows) if (RANKED.has(r.queue) && !r.remake) newest.set(r.matchId, r.startedAt.getTime())
  const window = new Set(
    [...newest]
      .sort((a, b) => b[1] - a[1])
      .slice(0, WINDOW)
      .map(([id]) => id),
  )
  const inWindow = new Map<string, Set<string>>()
  for (const r of mates) {
    if (!window.has(r.matchId)) continue
    const { key } = keyOf(r)
    inWindow.set(key, (inWindow.get(key) ?? new Set()).add(r.matchId))
  }
  const qualify = new Set([...inWindow].filter(([, ids]) => ids.size >= MIN_GAMES).map(([k]) => k))

  const out = new Map<
    string,
    DuoPartner & { at: number; iconAt: number; champs: Map<string, DuoPartner['champions'][number]> }
  >()
  for (const r of mates) {
    const { puuid, key } = keyOf(r)
    if (!qualify.has(key)) continue
    let d = out.get(key)
    if (!d) {
      d = {
        puuid,
        riotId: { gameName: r.p.gameName, tagLine: r.p.tagLine },
        profileIconId: null,
        rank: null,
        games: 0,
        remakes: 0,
        wins: 0,
        losses: 0,
        champions: [],
        at: -Infinity,
        iconAt: -Infinity,
        champs: new Map(),
      }
      out.set(key, d)
    }
    const t = r.startedAt.getTime()
    if (r.rank) d.rank = { tier: r.rank.tier, division: r.rank.division, lp: r.rank.lp }
    if (r.p.profileIconId !== null && t > d.iconAt) {
      d.iconAt = t
      d.profileIconId = r.p.profileIconId
    }
    if (t > d.at) {
      d.at = t
      d.riotId = { gameName: r.p.gameName, tagLine: r.p.tagLine }
    }
    d.games++
    if (r.remake) d.remakes++
    else if (r.ownerWin) d.wins++
    else d.losses++
    const c = d.champs.get(r.p.championId) ?? { championId: r.p.championId, championName: r.p.championName, games: 0 }
    c.games++
    d.champs.set(r.p.championId, c)
  }
  return [...out.values()]
    .map(
      ({ at: _, iconAt: __, champs, ...d }): DuoPartner => ({
        ...d,
        champions: [...champs.values()].sort((a, b) => b.games - a.games),
      }),
    )
    .sort((a, b) => b.games - a.games || winRate(b) - winRate(a))
}
