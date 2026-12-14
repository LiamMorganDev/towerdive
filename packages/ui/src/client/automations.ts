import {
  type LcuChampSelectDetail,
  type LcuEndOfGame,
  type LcuMyAction,
  type LcuStatus,
  lcuOwnedChampionsSchema,
} from '@towerdive/shared'
import { summaryKind } from '../game-summary/model.ts'

/**
 * LCU automations (SPEC §3.2): the pure decisions behind auto-accept, requeue, auto-hover and quiet in game. Rust
 * executes the client writes (`lcu_ready_check`, `lcu_requeue`, `lcu_hover`); these say when and what.
 */

/** Assigned positions as the LCU names them, in Role Order, with their labels. */
export const HOVER_ROLES = [
  ['top', 'Top'],
  ['jungle', 'Jungle'],
  ['middle', 'Mid'],
  ['bottom', 'Bottom'],
  ['utility', 'Support'],
] as const
export type HoverRole = (typeof HOVER_ROLES)[number][0]
/** Per position, up to 3 picks and 3 bans (champion keys), tried in order. */
export type HoverLists = Record<HoverRole, { picks: number[]; bans: number[] }>
export const HOVER_MAX = 3

export const emptyHoverLists = (): HoverLists =>
  Object.fromEntries(HOVER_ROLES.map(([r]) => [r, { picks: [], bans: [] }])) as unknown as HoverLists

const ids = (v: unknown) =>
  Array.isArray(v) ? [...new Set(v.filter((n): n is number => Number.isInteger(n) && n > 0))].slice(0, HOVER_MAX) : []

/** Stored lists (`towerdive.hoverLists`) → lists; anything malformed reads as empty. */
export function parseHoverLists(raw: string | null): HoverLists {
  const out = emptyHoverLists()
  try {
    const v = JSON.parse(raw ?? 'null') as Record<string, { picks?: unknown; bans?: unknown }> | null
    for (const [r] of HOVER_ROLES) out[r] = { picks: ids(v?.[r]?.picks), bans: ids(v?.[r]?.bans) }
  } catch {}
  return out
}

export type SkipReason = 'banned' | 'taken' | 'unowned' | 'alreadyBanned' | 'allyHovering'
export type HoverChoice = {
  kind: 'pick' | 'ban'
  actionId: number
  championId: number
  role: HoverRole
  /** 1-based place on the list. */
  index: number
  /** Earlier choices that were unavailable, in list order. */
  skipped: { championId: number; reason: SkipReason }[]
}

const isRole = (p: string | null): p is HoverRole => HOVER_ROLES.some(([r]) => r === p)

/**
 * `/lol-champions/v1/owned-champions-minimal` → keys you own (owned or rented); null when unknown or empty (dim nothing).
 */
export function parseOwned(raw: unknown): Set<number> | null {
  const r = lcuOwnedChampionsSchema.safeParse(raw)
  if (!r.success) return null
  const out = new Set(r.data.filter((c) => c.ownership.owned || c.ownership.rental?.rented).map((c) => c.id))
  return out.size ? out : null
}

/** `pickable-` / `bannable-champion-ids` → real champion ids; null when unknown (outside your turn the client says `[-1]`). */
export function champIdSet(raw: unknown): Set<number> | null {
  const ids = Array.isArray(raw) ? raw.filter((c): c is number => typeof c === 'number' && c > 0) : []
  return ids.length ? new Set(ids) : null
}

/**
 * What to hover now, or null. Only on your own action that isn't completed and has nothing hovered (never overwrites
 * a hover you made), once per action id (`done`). Picks: in planning or on your pick turn. Bans: on your ban turn.
 * Uses `assignedPosition`; custom games have none and fall back to the first role with picks/bans configured. Non-custom
 * games with no assigned position (blind pick) → null. "You don't own": the champ select's pickable list when known
 * (it counts free champions), else `owned`. Any set null = not known (that check is skipped).
 */
export function chooseHover(
  cs: LcuChampSelectDetail,
  lists: HoverLists,
  {
    pickable,
    bannable,
    owned,
    done,
  }: {
    pickable: Set<number> | null
    bannable: Set<number> | null
    owned: Set<number> | null
    done: Set<number>
  },
): HoverChoice | null {
  const assigned = isRole(cs.assignedPosition) ? cs.assignedPosition : null
  if (!assigned && !cs.isCustomGame) return null
  const roleFor = (kind: 'pick' | 'ban'): HoverRole | null =>
    assigned ?? HOVER_ROLES.find(([r]) => lists[r][kind === 'ban' ? 'bans' : 'picks'].length > 0)?.[0] ?? null
  const open = (a: LcuMyAction | null): a is LcuMyAction => !!a && !a.completed && a.championId === 0 && !done.has(a.id)
  const others = cs.allies.filter((a) => a.cellId !== cs.localPlayerCellId)
  const banned = new Set(cs.bans)

  if (open(cs.banAction) && cs.banAction.isInProgress) {
    const role = roleFor('ban')
    if (!role) return null
    const allyHover = new Set(others.flatMap((a) => [a.championId, a.pickIntentChampionId]))
    const why = (c: number): SkipReason | null =>
      banned.has(c) || (bannable && !bannable.has(c)) ? 'alreadyBanned' : allyHover.has(c) ? 'allyHovering' : null
    return first('ban', cs.banAction.id, lists[role].bans, why, role)
  }
  const planning = cs.timerPhase === 'PLANNING'
  if (open(cs.pickAction) && (planning || cs.pickAction.isInProgress)) {
    const role = roleFor('pick')
    if (!role) return null
    const taken = new Set([...others.map((a) => a.championId), ...cs.enemies.map((e) => e.championId)])
    const canPick = pickable ?? owned
    const why = (c: number): SkipReason | null =>
      banned.has(c) ? 'banned' : taken.has(c) ? 'taken' : canPick && !canPick.has(c) ? 'unowned' : null
    return first('pick', cs.pickAction.id, lists[role].picks, why, role)
  }
  return null
}

function first(
  kind: 'pick' | 'ban',
  actionId: number,
  list: number[],
  why: (c: number) => SkipReason | null,
  role: HoverRole,
): HoverChoice | null {
  const skipped: HoverChoice['skipped'] = []
  for (const [i, c] of list.entries()) {
    const reason = why(c)
    if (!reason) return { kind, actionId, championId: c, role, index: i + 1, skipped }
    skipped.push({ championId: c, reason })
  }
  return null
}

const REASON: Record<SkipReason, (champ: string) => string> = {
  banned: (c) => `${c} is banned`,
  taken: (c) => `${c} is taken`,
  unowned: (c) => `you don't own ${c}`,
  alreadyBanned: (c) => `${c} is already banned`,
  allyHovering: (c) => `an ally is hovering ${c}`,
}

/** The hover toast: "Hovering Orianna" / "Mid pick 2 · Ahri is banned". */
export function hoverToastText(h: HoverChoice, name: (championId: number) => string) {
  const role = HOVER_ROLES.find(([r]) => r === h.role)?.[1] ?? ''
  const reasons = h.skipped.map((s) => REASON[s.reason](name(s.championId)))
  return {
    title: h.kind === 'ban' ? `Hovering ban: ${name(h.championId)}` : `Hovering ${name(h.championId)}`,
    // shortcut: two skipped choices join with ", "; the copy table only shows one reason.
    meta: [`${role} ${h.kind} ${h.index}`, reasons.join(', ')].filter(Boolean).join(' · '),
  }
}

/** `/lol-lobby/v2/lobby`, the fields requeue reads. */
export type LobbyInfo = { localMember?: { isLeader?: boolean }; gameConfig?: { isCustom?: boolean } }

/**
 * Queue again after this game? Only a matchmade game (no remake, custom, practice or tutorial: `summaryKind`). The lobby
 * often isn't back until play-again (404 = null), so only a lobby that says you aren't leader, or is custom, stops it;
 * `lcu_requeue` re-checks both after play-again. A dodge never ends a game, so it never gets here.
 */
export function canRequeue(eog: LcuEndOfGame, lobby: LobbyInfo | null): boolean {
  return (
    summaryKind(eog) !== 'skip' &&
    eog.gameType === 'MATCHED_GAME' &&
    lobby?.localMember?.isLeader !== false &&
    lobby?.gameConfig?.isCustom !== true
  )
}

const AFTER_GAME = new Set(['WaitingForStats', 'PreEndOfGame', 'EndOfGame', 'Lobby'])

/**
 * Whether a running countdown may go on: its toggle still on, accept only while the ready check is up, requeue only
 * after the game or back in the lobby. Anything else (toggle off, phase moved on, client gone) cancels it, nothing sent.
 */
export function countdownAlive(kind: 'accept' | 'requeue', lcu: LcuStatus, on: boolean): boolean {
  if (!on || lcu.state !== 'connected' || !lcu.phase) return false
  return kind === 'accept' ? lcu.phase === 'ReadyCheck' : AFTER_GAME.has(lcu.phase)
}

/** Quiet in game: every toast waits while the game runs. */
export const toastsHeld = (quiet: boolean, lcu: LcuStatus) =>
  quiet && lcu.state === 'connected' && lcu.phase === 'InProgress'

/** The 7 desktop automations in Settings order, with their Settings titles (SPEC §3.2). */
export const AUTOMATIONS = [
  ['autoAccept', 'Auto-accept ready checks'],
  ['autoHover', 'Auto-hover picks and bans'],
  ['autoImport', 'Auto-import on lock-in'],
  ['autoOpenLive', 'Auto-open live game'],
  ['quiet', 'Quiet in game'],
  ['autoOpenSummary', 'Open game summary when a game ends'],
  ['autoRequeue', 'Queue again after a game'],
] as const
export type AutomationKey = (typeof AUTOMATIONS)[number][0]

/** The popover's Automations row sub-line: "6 of 7 on · Auto-accept ready checks, …" (CSS truncates the rest). */
export function automationSummary(flags: Record<AutomationKey, boolean>): string {
  const on = AUTOMATIONS.filter(([k]) => flags[k]).map(([, label]) => label)
  return on.length ? `${on.length} of ${AUTOMATIONS.length} on · ${on.join(', ')}` : `All ${AUTOMATIONS.length} off`
}
