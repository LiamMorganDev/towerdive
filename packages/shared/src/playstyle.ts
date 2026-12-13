import type { Playstyle, PlaystyleAxis, PlaystyleAxisId, Role } from './profile.ts'

export type PlaystyleGame = {
  result: 'WIN' | 'LOSS' | 'REMAKE'
  role: Role | null
  kills: number
  deaths: number
  assists: number
  cs: number
  damage: number
  visionScore: number
  durationSec: number
  gold?: number
  teamKills?: number
  teamDamage?: number
  teamGold?: number
}

const ROLE_ORDER: Role[] = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']

const ROLE_NAME: Record<Role, string> = {
  TOP: 'Top',
  JUNGLE: 'Jungle',
  MIDDLE: 'Mid',
  BOTTOM: 'Bottom',
  UTILITY: 'Support',
}

type RoleBaseline = {
  kp: [number, number]
  dmgShare: [number, number]
  dpm: [number, number]
  cs: [number, number]
  deaths: [number, number]
  vision: [number, number]
  gpm: [number, number]
  goldShare: [number, number]
}

/** Typical [base50, span] per role so 50 = typical for that role, base50 + span = 100. */
const BASELINE: Record<Role, RoleBaseline> = {
  TOP: {
    kp: [45, 25],
    dmgShare: [22, 10],
    dpm: [680, 340],
    cs: [6.5, 2.5],
    deaths: [5.2, 3.5],
    vision: [0.7, 0.45],
    gpm: [405, 115],
    goldShare: [21, 5.5],
  },
  JUNGLE: {
    kp: [60, 25],
    dmgShare: [19, 9],
    dpm: [560, 280],
    cs: [5.8, 2.2],
    deaths: [4.8, 3.5],
    vision: [0.9, 0.55],
    gpm: [390, 110],
    goldShare: [20, 5.5],
  },
  MIDDLE: {
    kp: [52, 25],
    dmgShare: [25, 10],
    dpm: [760, 360],
    cs: [6.8, 2.5],
    deaths: [4.8, 3.5],
    vision: [0.78, 0.48],
    gpm: [410, 115],
    goldShare: [21.5, 5.5],
  },
  BOTTOM: {
    kp: [55, 25],
    dmgShare: [27, 10],
    dpm: [800, 380],
    cs: [7.2, 2.5],
    deaths: [4.9, 3.5],
    vision: [0.72, 0.45],
    gpm: [435, 120],
    goldShare: [23, 5.5],
  },
  UTILITY: {
    kp: [64, 25],
    dmgShare: [11, 7],
    dpm: [310, 200],
    cs: [1.3, 1.5],
    deaths: [5.4, 3.5],
    vision: [1.95, 0.85],
    gpm: [275, 90],
    goldShare: [14.5, 4.5],
  },
}

const TRAIT_LABEL: Record<PlaystyleAxisId, string> = {
  combat: 'High Combat',
  damage: 'High Damage',
  farming: 'Strong Farm',
  survival: 'Low Deaths',
  vision: 'High Vision',
  economy: 'High Econ',
}

const scale = (value: number, [base50, span]: [number, number]): number =>
  Math.max(0, Math.min(100, Math.round(50 + ((value - base50) / span) * 50)))

const sum = (gs: PlaystyleGame[], f: (g: PlaystyleGame) => number) => gs.reduce((a, g) => a + f(g), 0)

function mainRole(gs: PlaystyleGame[]): Role {
  const counts = new Map<Role, number>()
  for (const g of gs) {
    if (g.role) counts.set(g.role, (counts.get(g.role) ?? 0) + 1)
  }
  let best: Role = 'MIDDLE'
  let bestCount = -1
  for (const r of ROLE_ORDER) {
    const c = counts.get(r) ?? 0
    if (c > bestCount) {
      best = r
      bestCount = c
    }
  }
  return best
}

function statsFor(gs: PlaystyleGame[]) {
  const n = gs.length
  if (n === 0) return null
  const minutes = Math.max(sum(gs, (g) => g.durationSec) / 60, 1)
  const kills = sum(gs, (g) => g.kills)
  const deaths = sum(gs, (g) => g.deaths)
  const assists = sum(gs, (g) => g.assists)
  const csPerMin = sum(gs, (g) => g.cs) / minutes
  const dpm = sum(gs, (g) => g.damage) / minutes
  const visPerMin = sum(gs, (g) => g.visionScore) / minutes
  const avgVis = sum(gs, (g) => g.visionScore) / n
  const avgDeaths = deaths / n
  const avgKills = kills / n
  const avgAssists = assists / n
  const kda = (kills + assists) / Math.max(deaths, 1)

  const kpGames = gs.filter((g) => (g.teamKills ?? 0) > 0)
  const kp = kpGames.length
    ? (kpGames.reduce((a, g) => a + Math.min(1, (g.kills + g.assists) / (g.teamKills as number)), 0) / kpGames.length) *
      100
    : Math.min(100, ((kills + assists) / (n * 22)) * 100)

  const dmgShareGames = gs.filter((g) => (g.teamDamage ?? 0) > 0)
  const dmgShare = dmgShareGames.length
    ? (dmgShareGames.reduce((a, g) => a + g.damage / (g.teamDamage as number), 0) / dmgShareGames.length) * 100
    : null

  const goldGames = gs.filter((g) => g.gold !== undefined && g.gold > 0)
  const goldMinutes = goldGames.length ? Math.max(sum(goldGames, (g) => g.durationSec) / 60, 1) : minutes
  const gpm = goldGames.length
    ? sum(goldGames, (g) => g.gold ?? 0) / goldMinutes
    : 220 + csPerMin * 24 + (kills * 300 + assists * 120) / minutes

  const goldShareGames = gs.filter((g) => (g.gold ?? 0) > 0 && (g.teamGold ?? 0) > 0)
  const goldShare = goldShareGames.length
    ? (goldShareGames.reduce((a, g) => a + (g.gold as number) / (g.teamGold as number), 0) / goldShareGames.length) *
      100
    : null

  return {
    kp,
    avgKills,
    avgAssists,
    dmgShare,
    dpm,
    csPerMin,
    avgDeaths,
    kda,
    visPerMin,
    avgVis,
    gpm,
    goldShare,
  }
}

/**
 * Six-axis Summoner's Rift playstyle shape calibrated so 50 = typical baseline for the player's main role (SPEC §3.1).
 * Pure; remakes should be filtered out before calling (or are ignored here).
 */
export function computePlaystyle(all: PlaystyleGame[]): Playstyle {
  const games = all.filter((g) => g.result !== 'REMAKE')
  if (games.length === 0) return { role: null, traits: [], axes: [] }

  const role = mainRole(games)
  const roleName = ROLE_NAME[role]
  const base = BASELINE[role]
  const overall = statsFor(games)
  if (!overall) return { role: null, traits: [], axes: [] }
  const w = statsFor(games.filter((g) => g.result === 'WIN'))
  const l = statsFor(games.filter((g) => g.result === 'LOSS'))
  const dash = '—'

  const combatScore = scale(overall.kp, base.kp)
  const dmgScore =
    overall.dmgShare !== null
      ? Math.round((scale(overall.dmgShare, base.dmgShare) + scale(overall.dpm, base.dpm)) / 2)
      : scale(overall.dpm, base.dpm)
  const farmScore = role === 'UTILITY' ? scale(overall.gpm, base.gpm) : scale(overall.csPerMin, base.cs)
  const survScore = scale(-overall.avgDeaths, [-base.deaths[0], base.deaths[1]])
  const visScore = scale(overall.visPerMin, base.vision)
  const econScore =
    overall.goldShare !== null
      ? Math.round((scale(overall.gpm, base.gpm) + scale(overall.goldShare, base.goldShare)) / 2)
      : scale(overall.gpm, base.gpm)

  const axes: PlaystyleAxis[] = [
    {
      id: 'combat',
      label: 'Combat',
      score: combatScore,
      raw:
        role === 'UTILITY'
          ? `${Math.round(overall.kp)}% KP · ${overall.avgAssists.toFixed(1)} A/g`
          : `${Math.round(overall.kp)}% KP · ${overall.avgKills.toFixed(1)} K/g`,
      winRaw: w ? `${Math.round(w.kp)}% KP` : dash,
      lossRaw: l ? `${Math.round(l.kp)}% KP` : dash,
      note: role === 'UTILITY' ? 'Kill participation and assists per game' : 'Kill participation and kills per game',
    },
    {
      id: 'damage',
      label: 'Damage',
      score: dmgScore,
      raw:
        overall.dmgShare !== null
          ? `${overall.dmgShare.toFixed(1)}% team · ${Math.round(overall.dpm)}/m`
          : `${Math.round(overall.dpm)} dmg/m`,
      winRaw: w ? (w.dmgShare !== null ? `${w.dmgShare.toFixed(1)}%` : `${Math.round(w.dpm)}/m`) : dash,
      lossRaw: l ? (l.dmgShare !== null ? `${l.dmgShare.toFixed(1)}%` : `${Math.round(l.dpm)}/m`) : dash,
      note: `Scaled to ${roleName} damage output`,
    },
    {
      id: 'farming',
      label: 'Farming',
      score: farmScore,
      raw: `${overall.csPerMin.toFixed(1)} CS/m · ${Math.round(overall.gpm)} g/m`,
      winRaw: w ? (role === 'UTILITY' ? `${Math.round(w.gpm)} g/m` : `${w.csPerMin.toFixed(1)} CS/m`) : dash,
      lossRaw: l ? (role === 'UTILITY' ? `${Math.round(l.gpm)} g/m` : `${l.csPerMin.toFixed(1)} CS/m`) : dash,
      note: role === 'UTILITY' ? 'Support scales on gold/min instead of CS' : `CS/min scaled to ${roleName} role`,
    },
    {
      id: 'survival',
      label: 'Survival',
      score: survScore,
      raw: `${overall.avgDeaths.toFixed(1)} deaths/g · ${overall.kda.toFixed(1)} KDA`,
      winRaw: w ? `${w.avgDeaths.toFixed(1)} d/g` : dash,
      lossRaw: l ? `${l.avgDeaths.toFixed(1)} d/g` : dash,
      note: 'Lower deaths per game raise Survival',
    },
    {
      id: 'vision',
      label: 'Vision',
      score: visScore,
      raw: `${overall.visPerMin.toFixed(2)} vis/m · ${Math.round(overall.avgVis)}/g`,
      winRaw: w ? `${w.visPerMin.toFixed(2)}/m` : dash,
      lossRaw: l ? `${l.visPerMin.toFixed(2)}/m` : dash,
      note: `Vision score per minute for ${roleName}`,
    },
    {
      id: 'economy',
      label: 'Economy',
      score: econScore,
      raw:
        overall.goldShare !== null
          ? `${Math.round(overall.gpm)} gold/m · ${overall.goldShare.toFixed(1)}%`
          : `${Math.round(overall.gpm)} gold/m`,
      winRaw: w ? `${Math.round(w.gpm)} g/m` : dash,
      lossRaw: l ? `${Math.round(l.gpm)} g/m` : dash,
      note: 'Gold/min and share of team gold',
    },
  ]

  const traits =
    games.length >= 10
      ? [...axes]
          .filter((a) => a.score >= 68)
          .sort((a, b) => b.score - a.score)
          .slice(0, 2)
          .map((a) => TRAIT_LABEL[a.id])
      : []

  return { role, traits, axes }
}
