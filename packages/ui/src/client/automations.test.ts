import type { LcuChampSelectDetail, LcuStatus } from '@towerdive/shared'
import { describe, expect, test } from 'vitest'
import { EOG_FIXTURES } from '../game-summary/fixtures.ts'
import {
  automationSummary,
  canRequeue,
  champIdSet,
  chooseHover,
  countdownAlive,
  emptyHoverLists,
  type HoverLists,
  hoverToastText,
  parseHoverLists,
  parseOwned,
  toastsHeld,
} from './automations.ts'

// Ahri 103, Orianna 61, Syndra 134, Zed 238, Yasuo 157, LeBlanc 7
const NAMES: Record<number, string> = {
  103: 'Ahri',
  61: 'Orianna',
  134: 'Syndra',
  238: 'Zed',
  157: 'Yasuo',
  7: 'LeBlanc',
}
const name = (id: number) => NAMES[id] ?? `#${id}`

const lists = (): HoverLists => ({ ...emptyHoverLists(), middle: { picks: [103, 61, 134], bans: [238, 157, 7] } })

const cs = (patch: Partial<LcuChampSelectDetail> = {}): LcuChampSelectDetail => ({
  localPlayerCellId: 2,
  assignedPosition: 'middle',
  pickIntentChampionId: null,
  championId: null,
  locked: false,
  timerPhase: 'PLANNING',
  spell1Id: 4,
  spell2Id: 14,
  selectedSkinId: null,
  queueId: 420,
  isCustomGame: false,
  allies: [
    { cellId: 1, championId: null, pickIntentChampionId: null, assignedPosition: 'top', locked: false },
    { cellId: 2, championId: null, pickIntentChampionId: null, assignedPosition: 'middle', locked: false },
  ],
  enemies: [{ cellId: 6, championId: null }],
  bans: [],
  pickAction: { id: 10, championId: 0, isInProgress: false, completed: false },
  banAction: { id: 4, championId: 0, isInProgress: false, completed: false },
  ...patch,
})
const ctx = (patch: Partial<Parameters<typeof chooseHover>[2]> = {}) => ({
  pickable: null,
  bannable: null,
  owned: null,
  done: new Set<number>(),
  ...patch,
})

const text = (c: LcuChampSelectDetail) => {
  const h = chooseHover(c, lists(), ctx())
  return h && hoverToastText(h, name)
}

describe('chooseHover picks', () => {
  test('first choice in planning', () => {
    const h = chooseHover(cs(), lists(), ctx())
    expect(h).toMatchObject({ kind: 'pick', actionId: 10, championId: 103, index: 1, skipped: [] })
    expect(h && hoverToastText(h, name)).toEqual({ title: 'Hovering Ahri', meta: 'Mid pick 1' })
  })

  test('banned first choice → the next, with the reason', () => {
    const h = chooseHover(cs({ bans: [103] }), lists(), ctx())
    expect(h && hoverToastText(h, name)).toEqual({ title: 'Hovering Orianna', meta: 'Mid pick 2 · Ahri is banned' })
  })

  test('taken by an ally or an enemy', () => {
    const ally = cs({
      allies: [{ cellId: 1, championId: 103, pickIntentChampionId: null, assignedPosition: 'top', locked: false }],
    })
    expect(text(ally)?.meta).toBe('Mid pick 2 · Ahri is taken')
    const enemy = cs({ enemies: [{ cellId: 6, championId: 103 }] })
    expect(text(enemy)?.meta).toBe('Mid pick 2 · Ahri is taken')
  })

  test('not owned (not pickable)', () => {
    const h = chooseHover(cs(), lists(), ctx({ pickable: new Set([61, 134]) }))
    expect(h && hoverToastText(h, name).meta).toBe("Mid pick 2 · you don't own Ahri")
  })

  test('not owned (owned list) when champ select has no pickable list; pickable wins when known', () => {
    const owned = new Set([61, 134])
    expect(chooseHover(cs(), lists(), ctx({ owned }))?.championId).toBe(61)
    // Free rotation: pickable though not owned.
    expect(chooseHover(cs(), lists(), ctx({ owned, pickable: new Set([103]) }))?.championId).toBe(103)
  })

  test('custom game without assignedPosition falls back to first configured role (picks and bans)', () => {
    const pick = chooseHover(
      cs({
        isCustomGame: true,
        assignedPosition: null,
        timerPhase: 'BAN_PICK',
        pickAction: { id: 10, championId: 0, isInProgress: true, completed: false },
      }),
      lists(),
      ctx(),
    )
    expect(pick).toMatchObject({ kind: 'pick', role: 'middle', championId: 103 })

    const ban = chooseHover(
      cs({
        isCustomGame: true,
        assignedPosition: null,
        timerPhase: 'BAN_PICK',
        banAction: { id: 0, championId: 0, isInProgress: true, completed: false },
      }),
      lists(),
      ctx(),
    )
    expect(ban).toMatchObject({ kind: 'ban', role: 'middle', actionId: 0, championId: 238 })

    expect(chooseHover(cs({ isCustomGame: true, assignedPosition: null }), emptyHoverLists(), ctx())).toBeNull()
  })

  test('every choice unavailable → none', () => {
    expect(chooseHover(cs({ bans: [103, 61, 134] }), lists(), ctx())).toBeNull()
  })

  test('blind / no position → none; empty list → none', () => {
    expect(chooseHover(cs({ assignedPosition: null }), lists(), ctx())).toBeNull()
    expect(chooseHover(cs({ assignedPosition: '' }), lists(), ctx())).toBeNull()
    expect(chooseHover(cs(), emptyHoverLists(), ctx())).toBeNull()
  })

  test("never overwrites the player's own hover, never a completed action, once per action id", () => {
    expect(
      chooseHover(
        cs({ pickAction: { id: 10, championId: 61, isInProgress: false, completed: false } }),
        lists(),
        ctx(),
      ),
    ).toBeNull()
    expect(
      chooseHover(cs({ pickAction: { id: 10, championId: 0, isInProgress: true, completed: true } }), lists(), ctx()),
    ).toBeNull()
    expect(chooseHover(cs(), lists(), ctx({ done: new Set([10]) }))).toBeNull()
  })

  test("outside planning only on the player's own pick turn", () => {
    expect(chooseHover(cs({ timerPhase: 'BAN_PICK' }), lists(), ctx())).toBeNull()
    const turn = cs({
      timerPhase: 'BAN_PICK',
      pickAction: { id: 10, championId: 0, isInProgress: true, completed: false },
    })
    expect(chooseHover(turn, lists(), ctx())?.championId).toBe(103)
  })
})

describe('chooseHover bans', () => {
  const banTurn = (patch: Partial<LcuChampSelectDetail> = {}) =>
    cs({ timerPhase: 'BAN_PICK', banAction: { id: 4, championId: 0, isInProgress: true, completed: false }, ...patch })

  test('first ban on your ban turn, only then', () => {
    const h = chooseHover(banTurn(), lists(), ctx())
    expect(h && hoverToastText(h, name)).toEqual({ title: 'Hovering ban: Zed', meta: 'Mid ban 1' })
    expect(chooseHover(cs({ timerPhase: 'BAN_PICK' }), lists(), ctx())).toBeNull()
  })

  test('ally hovering, already banned, not bannable', () => {
    const ally = banTurn({
      allies: [{ cellId: 1, championId: null, pickIntentChampionId: 238, assignedPosition: 'top', locked: false }],
    })
    expect(text(ally)).toEqual({
      title: 'Hovering ban: Yasuo',
      meta: 'Mid ban 2 · an ally is hovering Zed',
    })
    expect(text(banTurn({ bans: [238] }))?.meta).toBe('Mid ban 2 · Zed is already banned')
    expect(chooseHover(banTurn(), lists(), ctx({ bannable: new Set([7]) }))?.championId).toBe(7)
  })

  test("your own hover isn't an ally's", () => {
    const me = banTurn({
      allies: [{ cellId: 2, championId: null, pickIntentChampionId: 238, assignedPosition: 'middle', locked: false }],
    })
    expect(chooseHover(me, lists(), ctx())?.championId).toBe(238)
  })

  test('empty ban list = no ban hover', () => {
    const l = lists()
    l.middle.bans = []
    expect(chooseHover(banTurn(), l, ctx())).toBeNull()
  })
})

test('parseHoverLists keeps up to 3 positive ids per list, drops junk', () => {
  expect(parseHoverLists(null)).toEqual(emptyHoverLists())
  expect(parseHoverLists('{bad')).toEqual(emptyHoverLists())
  const p = parseHoverLists(JSON.stringify({ middle: { picks: [1, 1, 2, 'x', -3, 4, 5], bans: 'no' }, nope: {} }))
  expect(p.middle).toEqual({ picks: [1, 2, 4], bans: [] })
  expect(p.top).toEqual({ picks: [], bans: [] })
})

describe('canRequeue', () => {
  const leader = { localMember: { isLeader: true }, gameConfig: { isCustom: false } }
  const win = EOG_FIXTURES['eog-win'].eog
  test('matchmade game as party leader', () => {
    expect(canRequeue(win, leader)).toBe(true)
  })
  test('no lobby yet (404 before play-again) still offers it; Rust re-checks', () => {
    expect(canRequeue(win, null)).toBe(true)
    expect(canRequeue(win, {})).toBe(true)
  })
  test('lobby says not leader, or custom', () => {
    expect(canRequeue(win, { ...leader, localMember: { isLeader: false } })).toBe(false)
    expect(canRequeue(win, { ...leader, gameConfig: { isCustom: true } })).toBe(false)
  })
  test('remake, custom, practice tool', () => {
    expect(canRequeue(EOG_FIXTURES['eog-remake'].eog, leader)).toBe(false)
    expect(canRequeue({ ...win, gameType: 'CUSTOM_GAME' }, leader)).toBe(false)
    expect(canRequeue({ ...win, gameType: 'PRACTICE_GAME' }, leader)).toBe(false)
  })
})

const at = (phase: string | null): LcuStatus => ({ state: 'connected', phase })

test('countdownAlive: phase change, disconnect or toggle off cancels', () => {
  expect(countdownAlive('accept', at('ReadyCheck'), true)).toBe(true)
  for (const p of ['Matchmaking', 'ChampSelect', 'Lobby', null])
    expect(countdownAlive('accept', at(p), true)).toBe(false)
  expect(countdownAlive('accept', { state: 'connecting' }, true)).toBe(false)
  for (const p of ['EndOfGame', 'PreEndOfGame', 'Lobby']) expect(countdownAlive('requeue', at(p), true)).toBe(true)
  for (const p of ['Matchmaking', 'ChampSelect', 'None']) expect(countdownAlive('requeue', at(p), true)).toBe(false)
  expect(countdownAlive('requeue', { state: 'notRunning' }, true)).toBe(false)
  expect(countdownAlive('accept', at('ReadyCheck'), false)).toBe(false)
  expect(countdownAlive('requeue', at('EndOfGame'), false)).toBe(false)
})

test('parseOwned: owned or rented; free rotation and odd payloads → not owned / unknown', () => {
  const c = (id: number, owned: boolean, rented?: boolean) => ({
    id,
    alias: 'X',
    freeToPlay: !owned,
    ownership: { owned, freeToPlayReward: false, ...(rented === undefined ? {} : { rental: { rented, endDate: 0 } }) },
  })
  expect(parseOwned([c(1, true), c(2, false, true), c(3, false, false), c(4, false)])).toEqual(new Set([1, 2]))
  expect(parseOwned(null)).toBeNull()
  expect(parseOwned({ error: 'nope' })).toBeNull()
  expect(parseOwned([{ id: 'x' }])).toBeNull()
  expect(parseOwned([])).toBeNull()
})

test('toastsHeld: only with quiet on while the game runs', () => {
  expect(toastsHeld(true, at('InProgress'))).toBe(true)
  expect(toastsHeld(false, at('InProgress'))).toBe(false)
  expect(toastsHeld(true, at('EndOfGame'))).toBe(false)
  expect(toastsHeld(true, { state: 'notRunning' })).toBe(false)
})

test('champIdSet: real ids only; the out-of-turn [-1] and odd payloads → unknown', () => {
  expect(champIdSet([234, 77])).toEqual(new Set([234, 77]))
  expect(champIdSet([-1])).toBeNull()
  expect(champIdSet([])).toBeNull()
  expect(champIdSet(null)).toBeNull()
  expect(champIdSet({ error: 'nope' })).toBeNull()
})

describe('automationSummary', () => {
  const off = {
    autoAccept: false,
    autoHover: false,
    autoImport: false,
    autoOpenLive: false,
    quiet: false,
    autoOpenSummary: false,
    autoRequeue: false,
  }
  test('counts and lists the on ones in Settings order', () => {
    expect(automationSummary({ ...off, quiet: true, autoAccept: true })).toBe(
      '2 of 7 on · Auto-accept ready checks, Quiet in game',
    )
  })
  test('none on', () => {
    expect(automationSummary(off)).toBe('All 7 off')
  })
})
