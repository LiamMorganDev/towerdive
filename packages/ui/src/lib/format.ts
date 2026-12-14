import type { Queue, QueueFilter, Rank, Role } from '@towerdive/shared'

export const roleLabel: Record<Role, string> = {
  TOP: 'Top',
  JUNGLE: 'Jungle',
  MIDDLE: 'Mid',
  BOTTOM: 'Bottom',
  UTILITY: 'Support',
}

/** Three-letter role tags for tight centre columns (lane-pair rows). */
export const shortRole: Record<Role, string> = {
  TOP: 'Top',
  JUNGLE: 'Jgl',
  MIDDLE: 'Mid',
  BOTTOM: 'Bot',
  UTILITY: 'Sup',
}

/** Exact sub-queue label shown on every match history row. */
export const queueLabel: Record<Queue, string> = {
  RANKED_SOLO: 'Solo/Duo',
  RANKED_FLEX: 'Flex',
  RANKED_5S: 'Ranked 5s',
  NORMAL_DRAFT: 'Draft',
  NORMAL_BLIND: 'Blind',
  SWIFTPLAY: 'Swiftplay',
  QUICKPLAY: 'Quickplay',
  CLASH: 'Clash',
  ARAM: 'ARAM',
  ARAM_CLASH: 'ARAM Clash',
  ARURF: 'ARURF',
  ONE_FOR_ALL: 'One for All',
  ULT_SPELLBOOK: 'Spellbook',
  URF: 'URF',
  BRAWL: 'Brawl',
  ARAM_MAYHEM: 'ARAM Mayhem',
}

/** Match history filter pill labels (collapses the 4 Normal queues into "Normal"). */
export const queueFilterLabel: Record<QueueFilter, string> = {
  ALL: 'All',
  RANKED_SOLO: 'Solo/Duo',
  RANKED_FLEX: 'Flex',
  RANKED_5S: 'Ranked 5s',
  NORMAL: 'Normal',
  ARAM: 'ARAM',
  CLASH: 'Clash',
  ARAM_CLASH: 'ARAM Clash',
  ARURF: 'ARURF',
  URF: 'URF',
  ONE_FOR_ALL: 'One for All',
  ULT_SPELLBOOK: 'Spellbook',
  BRAWL: 'Brawl',
  ARAM_MAYHEM: 'ARAM Mayhem',
}

/** Canonical display order for match history queue filter pills. */
export const QUEUE_FILTER_ORDER: readonly QueueFilter[] = [
  'ALL',
  'RANKED_SOLO',
  'RANKED_FLEX',
  'RANKED_5S',
  'NORMAL',
  'ARAM',
  'CLASH',
  'ARAM_CLASH',
  'ARURF',
  'URF',
  'ONE_FOR_ALL',
  'ULT_SPELLBOOK',
  'BRAWL',
  'ARAM_MAYHEM',
]

export function pct(wins: number, games: number): string {
  return games === 0 ? '–' : `${Math.round((wins / games) * 100)}%`
}

export function record(wins: number, losses: number): string {
  return `${wins}–${losses}`
}

export function duration(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
}

/** Relative time measured from the response's own clock, so server and client render the same text. */
export function ago(iso: string, asOf: string): string {
  const min = Math.max(0, Math.round((Date.parse(asOf) - Date.parse(iso)) / 60_000))
  if (min < 60) return `${min}m ago`
  const h = Math.round(min / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.round(h / 24)}d ago`
}

export function rankName(rank: Pick<Rank, 'tier' | 'division'>): string {
  const tier = rank.tier.charAt(0) + rank.tier.slice(1).toLowerCase()
  return rank.division ? `${tier} ${rank.division}` : tier
}

const TIER_SHORT: Record<Rank['tier'], string> = {
  IRON: 'I',
  BRONZE: 'B',
  SILVER: 'S',
  GOLD: 'G',
  PLATINUM: 'P',
  EMERALD: 'E',
  DIAMOND: 'D',
  MASTER: 'M',
  GRANDMASTER: 'GM',
  CHALLENGER: 'C',
}
const DIVISION_NUMBER = { I: 1, II: 2, III: 3, IV: 4 } as const

/** The account trigger's rank badge: "E2", "G4"; apex tiers have no number ("M", "GM", "C"). null = no rank. */
export function rankShort(rank: Pick<Rank, 'tier' | 'division'> | null | undefined): string | null {
  if (!rank) return null
  return `${TIER_SHORT[rank.tier]}${rank.division ? DIVISION_NUMBER[rank.division] : ''}`
}

export const platformLabel: Record<string, string> = {
  EUW1: 'EUW',
  EUN1: 'EUNE',
  NA1: 'NA',
  KR: 'KR',
  BR1: 'BR',
  LA1: 'LAN',
  LA2: 'LAS',
  OC1: 'OCE',
  TR1: 'TR',
  RU: 'RU',
  JP1: 'JP',
}

export function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')
  return `${n}${s}`
}

export const games = (n: number) => `${n} ${n === 1 ? 'game' : 'games'}`

/** Always Top, Jungle, Mid, Bottom, Support (DESIGN.md Role Order Rule). */
export const ROLE_ORDER: Role[] = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']

/** "14 Nov", in UTC so the server render and the browser agree. */
export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}
