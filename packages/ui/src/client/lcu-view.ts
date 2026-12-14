import { type LcuAccount, type LcuStatus, type Platform, platformBySlug } from '@towerdive/shared'

/** What the nav shows for the League client: off and offline share the hollow ring; offline keeps the last account. */
export type LcuKind = 'off' | 'offline' | 'connecting' | 'connected' | 'champ' | 'error'
export type LcuDotKind = 'off' | 'conn' | 'on' | 'cs' | 'live' | 'err'

export type LcuView = {
  kind: LcuKind
  /** Second line under the name, and the button's accessible state. */
  phaseText: string
  dot: LcuDotKind
  /** The account to show (live, or last known when offline). Null while it isn't known. */
  account: LcuAccount | null
}

/** LCU gameflow phase → label. Anything not listed (or missing) reads "Connected". */
const PHASE_TEXT: Record<string, string> = {
  None: 'In client',
  Lobby: 'In lobby',
  Matchmaking: 'In queue',
  ReadyCheck: 'Match found',
  ChampSelect: 'Champ select',
  GameStart: 'In game',
  InProgress: 'In game',
  Reconnect: 'In game',
  WaitingForStats: 'Post-game',
  PreEndOfGame: 'Post-game',
  EndOfGame: 'Post-game',
}

/** Phases where your game is running (the same ones that read "In game"): the dot turns green. */
const IN_GAME = new Set(['GameStart', 'InProgress', 'Reconnect'])

/** True while the League client is in a live game (GameStart / InProgress / Reconnect). */
export const isLcuInGame = (status: LcuStatus): boolean =>
  status.state === 'connected' && IN_GAME.has(status.phase ?? '')

export function lcuView(status: LcuStatus, lastAccount: LcuAccount | null): LcuView {
  switch (status.state) {
    case 'notRunning':
      return lastAccount
        ? { kind: 'offline', phaseText: 'Offline', dot: 'off', account: lastAccount }
        : { kind: 'off', phaseText: 'Not running', dot: 'off', account: null }
    case 'connecting':
      return { kind: 'connecting', phaseText: 'Connecting…', dot: 'conn', account: null }
    case 'error':
      return { kind: 'error', phaseText: "Can't read client", dot: 'err', account: null }
    case 'connected': {
      const champ = status.phase === 'ChampSelect'
      return {
        kind: champ ? 'champ' : 'connected',
        phaseText: (status.phase && PHASE_TEXT[status.phase]) || 'Connected',
        dot: champ ? 'cs' : IN_GAME.has(status.phase ?? '') ? 'live' : 'on',
        account: status.account ?? null,
      }
    }
  }
}

const slugByPlatform = Object.fromEntries(Object.entries(platformBySlug).map(([s, p]) => [p, s])) as Record<
  Platform,
  string
>

/** Short region label for a platform id: EUW1 → EUW, LA1 → LAN. Unknown or unsupported region (null) → null. */
export const regionLabel = (platform: Platform | null) => (platform ? slugByPlatform[platform].toUpperCase() : null)
