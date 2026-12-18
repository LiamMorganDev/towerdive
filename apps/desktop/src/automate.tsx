import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { type LcuChampSelectDetail, type LcuStatus, lcuChampSelectDetailSchema } from '@towerdive/shared'
import {
  ChampionIcon,
  type ChampSelectLive,
  canRequeue,
  champIdSet,
  chooseHover,
  countdownAlive,
  type DesktopNav,
  dismissToast,
  type HoverLists,
  hoverToastText,
  LOCAL_KEYS,
  type LobbyInfo,
  parseHoverLists,
  parseOwned,
  queueName,
  showToast,
} from '@towerdive/ui'
import { useEffect, useRef, useState } from 'react'
import { useGameSummary } from './game-summary.ts'
import { logIpc } from './instrument.ts'

const FAKE_HOVER = ['hover-pick', 'hover-banned', 'hover-ban'] as const
export const isFakeHover = (k: string | null) => FAKE_HOVER.includes(k as (typeof FAKE_HOVER)[number])
const fakeKey = () => new URLSearchParams(window.location.search).get('lcu')

/** Mock-like champions the fakes treat as not owned (Akali, Kai'Sa, Syndra, Viego, Bel'Veth). */
const FAKE_UNOWNED = new Set([84, 145, 134, 234, 200])

/** Outside Tauri (plain `vite`): fake the automation commands and the GETs they read, like `import.tsx` does. */
async function call<T>(cmd: string, args: Record<string, unknown> = {}, all: number[] = []): Promise<T> {
  if (isTauri()) return invoke<T>(cmd, args)
  await new Promise((r) => setTimeout(r, 300))
  if (cmd !== 'lcu_request') return null as T
  const path = args.path
  if (path === '/lol-lobby/v2/lobby') return { localMember: { isLeader: true }, gameConfig: { isCustom: false } } as T
  if (path === '/lol-gameflow/v1/session') return { gameData: { queue: { id: 420, gameMode: 'CLASSIC' } } } as T
  if (path === '/lol-champ-select/v1/pickable-champion-ids') return all.filter((k) => !FAKE_UNOWNED.has(k)) as T
  if (path === '/lol-champions/v1/owned-champions-minimal')
    return all.map((id) => ({ id, ownership: { owned: !FAKE_UNOWNED.has(id) } })) as T
  return all as T
}
const get = <T,>(path: string, all?: number[]) => call<T>('lcu_request', { method: 'GET', path }, all)

/** Champions you own or rent (`/lol-champions/v1/owned-champions-minimal`); null = unknown (dim nothing). */
export const fetchOwned = (all: number[]) =>
  get<unknown>('/lol-champions/v1/owned-champions-minimal', all).then(parseOwned, () => null)

/** `?lcu=hover-*`: a Mid champ select built from your own lists (an empty Mid gets Ahri/Orianna/Syndra, Zed/Yasuo/LeBlanc). */
function fakeDetail(k: string, lists: HoverLists, setLists: (l: HoverLists) => void): LcuChampSelectDetail {
  let mid = lists.middle
  if (!mid.picks.length && !mid.bans.length) {
    mid = { picks: [103, 61, 134], bans: [238, 157, 7] }
    setLists({ ...lists, middle: mid })
  }
  const ban = k === 'hover-ban'
  return {
    localPlayerCellId: 2,
    assignedPosition: 'middle',
    pickIntentChampionId: null,
    championId: null,
    locked: false,
    timerPhase: ban ? 'BAN_PICK' : 'PLANNING',
    spell1Id: 14,
    spell2Id: 4,
    selectedSkinId: null,
    queueId: 420,
    isCustomGame: false,
    allies: [
      {
        cellId: 1,
        championId: null,
        pickIntentChampionId: ban ? (mid.bans[0] ?? null) : null,
        assignedPosition: 'top',
        locked: false,
      },
      { cellId: 2, championId: null, pickIntentChampionId: null, assignedPosition: 'middle', locked: false },
    ],
    enemies: [{ cellId: 6, championId: null }],
    bans: k === 'hover-banned' && mid.picks[0] ? [mid.picks[0]] : [],
    allyBans: [],
    pickAction: { id: 10, championId: 0, isInProgress: false, completed: false },
    banAction: { id: 4, championId: 0, isInProgress: ban, completed: false },
  }
}

/** `?lcu=cs-plan|cs-ban|cs-pick|cs-locked|cs-final|cs-aram`: the champ select companion mock's states (Ahri Mid). */
const FAKE_CS = ['cs-plan', 'cs-ban', 'cs-pick', 'cs-locked', 'cs-final', 'cs-aram'] as const
export const isFakeCompanion = (k: string | null) => FAKE_CS.includes(k as (typeof FAKE_CS)[number])

/** The mock's draft: Ornn, Vi, you on Ahri, Yasuo (off-role), Lulu vs Darius, Lee Sin, Syndra, Kai'Sa, Nautilus. */
function fakeCompanion(k: string): LcuChampSelectDetail {
  const ph = k.slice(3)
  const aram = ph === 'aram'
  const revealed = { plan: 0, ban: 0, pick: 2, locked: 4, final: 5, aram: 5 }[ph] ?? 0
  const allyKeys = [516, 254, 103, 157, 117]
  const pos = ['top', 'jungle', 'middle', 'bottom', 'utility']
  const bans = [777, 238, 99, 901, 233, 910, 799, 67, 221, 119]
  // Per ally: locked / hovering / intent, as in the mock's phase switcher.
  const state = (i: number) =>
    ph === 'plan' || ph === 'ban'
      ? 'intent'
      : ph === 'pick'
        ? i < 2
          ? 'locked'
          : i === 2
            ? 'hover'
            : 'intent'
        : ph === 'locked' && i === 4
          ? 'hover'
          : 'locked'
  const mine = state(2)
  return {
    localPlayerCellId: 2,
    assignedPosition: aram ? null : 'middle',
    pickIntentChampionId: mine === 'locked' ? null : 103,
    championId: mine === 'locked' ? 103 : null,
    locked: mine === 'locked',
    timerPhase: ph === 'plan' ? 'PLANNING' : ph === 'final' ? 'FINALIZATION' : 'BAN_PICK',
    spell1Id: 4,
    spell2Id: 14,
    selectedSkinId: null,
    queueId: aram ? 450 : 420,
    isCustomGame: false,
    allies: allyKeys.map((c, i) => ({
      cellId: i,
      championId: aram || state(i) !== 'intent' ? c : null,
      pickIntentChampionId: !aram && state(i) === 'intent' ? c : null,
      assignedPosition: aram ? null : (pos[i] ?? null),
      locked: aram || state(i) === 'locked',
    })),
    enemies: [122, 64, 134, 145, 111].map((c, i) => ({ cellId: 5 + i, championId: i < revealed ? c : null })),
    bans: aram || ph === 'plan' ? [] : ph === 'ban' ? bans.slice(0, 3) : bans,
    allyBans: aram || ph === 'plan' ? [] : bans.slice(0, ph === 'ban' ? 3 : 5),
    pickAction: aram
      ? null
      : { id: 10, championId: mine === 'intent' ? 0 : 103, isInProgress: ph === 'pick', completed: mine === 'locked' },
    banAction: aram
      ? null
      : { id: 4, championId: 0, isInProgress: ph === 'ban', completed: ph !== 'plan' && ph !== 'ban' },
  }
}

const ACCEPT_S = 2
const REQUEUE_S = 5
type Kind = 'accept' | 'requeue'
const TOAST: Record<Kind, string> = { accept: 'auto-accept', requeue: 'auto-requeue' }

/**
 * LCU automations (SPEC §3.2), each behind its local toggle: auto-accept (2 s countdown toast with Decline), queue
 * again after a game (5 s with Not now, party leader only), auto-hover picks and bans (toast on every hover). Rust
 * owns the writes; a countdown closes without sending anything once the phase moves on or the client goes.
 */
export function useAutomations(nav: DesktopNav, cs: ChampSelectLive | null) {
  const { lcu } = nav
  const phase = lcu.state === 'connected' ? (lcu.phase ?? null) : null
  const lcuRef = useRef<LcuStatus>(lcu)
  lcuRef.current = lcu
  const navRef = useRef(nav)
  navRef.current = nav

  // ─── Countdowns (accept, requeue) ───
  const enabled = (kind: Kind) => (kind === 'accept' ? navRef.current.autoAccept : navRef.current.autoRequeue)
  const alive = (kind: Kind) => countdownAlive(kind, lcuRef.current, enabled(kind))
  const running = useRef<{ kind: Kind; timer: number } | null>(null)
  const stop = () => {
    const r = running.current
    if (!r) return
    clearInterval(r.timer)
    dismissToast(TOAST[r.kind])
    running.current = null
  }
  function countdown(
    kind: Kind,
    secs: number,
    title: (n: number) => string,
    meta: { current: string },
    action: { label: string; onClick: () => void },
    done: () => void,
  ) {
    stop()
    const startedAt = Date.now()
    const end = startedAt + secs * 1000
    const paint = () =>
      showToast({
        id: TOAST[kind],
        title: title(Math.max(1, Math.ceil((end - Date.now()) / 1000))),
        meta: meta.current,
        actions: [action],
        persistent: true,
        drain: secs * 1000,
        startedAt,
      })
    paint()
    const timer = window.setInterval(() => {
      if (Date.now() < end) return paint()
      // Last look before sending: toggle turned off or the phase moved on → close, send nothing.
      if (!alive(kind)) return stop()
      clearInterval(timer)
      running.current = null
      done()
    }, 250)
    running.current = { kind, timer }
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: stop / alive read refs; these are the triggers
  useEffect(() => {
    const r = running.current
    if (r && !alive(r.kind)) stop()
  }, [lcu, nav.autoAccept, nav.autoRequeue])

  // ─── Auto-accept: phase turns ReadyCheck ───
  const prevPhase = useRef<string | null>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: fires on the phase change, reads the toggle as of then
  useEffect(() => {
    const popped = phase === 'ReadyCheck' && prevPhase.current !== 'ReadyCheck'
    prevPhase.current = phase
    if (!popped || !nav.autoAccept) return
    const meta = { current: 'Ready check' }
    get<{ gameData?: { queue?: { id?: number; gameMode?: string } } }>('/lol-gameflow/v1/session').then(
      (s) => {
        const q = s?.gameData?.queue
        if (q?.id) meta.current = `Ready check · ${queueName({ queueId: q.id, gameMode: q.gameMode ?? '' })}`
      },
      () => {},
    )
    const send = (accept: boolean) =>
      call('lcu_ready_check', { accept }).then(
        () =>
          showToast(
            accept
              ? { id: TOAST.accept, title: 'Match accepted', meta: 'Champ select is next' }
              : {
                  id: TOAST.accept,
                  title: 'Declined the match',
                  meta: "You're out of queue. Auto-accept stays on.",
                },
          ),
        (e) => {
          // shortcut: a failed accept / decline just closes the toast (the client still shows the ready check).
          console.warn('ready check', e)
          dismissToast(TOAST.accept)
        },
      )
    countdown(
      'accept',
      ACCEPT_S,
      (n) => `Accepting in ${n}s`,
      meta,
      {
        label: 'Decline',
        onClick: () => {
          if (running.current) clearInterval(running.current.timer)
          running.current = null
          void send(false)
        },
      },
      () => void send(true),
    )
  }, [phase])

  // ─── Queue again: a game ended (remakes and customs never reach the store), back in the lobby as leader ───
  const { ended, record } = useGameSummary()
  const seen = useRef(ended)
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per ended game, toggle as of then
  useEffect(() => {
    if (ended === seen.current || !record) return
    seen.current = ended
    if (!nav.autoRequeue) return
    get<LobbyInfo>('/lol-lobby/v2/lobby')
      .catch(() => null) // 404 = no lobby until play-again: still offered, lcu_requeue re-checks leader / custom
      .then((lobby) => {
        if (!canRequeue(record.eog, lobby) || !alive('requeue')) return
        countdown(
          'requeue',
          REQUEUE_S,
          (n) => `Queueing again in ${n}s`,
          { current: `${queueName(record.eog)} · same queue` },
          { label: 'Not now', onClick: stop },
          () =>
            call('lcu_requeue').then(
              () => dismissToast(TOAST.requeue),
              (e) => {
                console.warn('requeue', e)
                dismissToast(TOAST.requeue)
              },
            ),
        )
      })
  }, [ended])

  // ─── Auto-hover: the shared champ select session (`useChampSelect`) ───
  const detail = cs?.detail ?? null
  const ready = !!cs?.ready
  const pickable = cs?.pickable ?? null
  const bannable = cs?.bannable ?? null
  const inChamp = phase === 'ChampSelect'
  const done = useRef(new Set<number>())
  useEffect(() => {
    if (!inChamp) done.current.clear()
  }, [inChamp])
  useEffect(() => {
    if (!nav.autoHover || !detail || !ready || !inChamp) return
    const h = chooseHover(detail, nav.hoverLists, {
      pickable,
      bannable,
      owned: nav.owned,
      done: done.current,
    })
    if (!h) return
    done.current.add(h.actionId)
    const byKey = new Map(nav.champions?.map((c) => [c.key, c]))
    const name = (k: number) => byKey.get(k)?.name ?? `Champion ${k}`
    call('lcu_hover', { actionId: h.actionId, championId: h.championId, replace: false }).then(
      () => {
        const c = byKey.get(h.championId)
        showToast({
          id: 'auto-hover',
          ...hoverToastText(h, name),
          leading: c && <ChampionIcon championId={c.id} name={c.name} size={36} />,
        })
      },
      (e) => console.warn('hover', e),
    )
  }, [detail, ready, pickable, bannable, inChamp, nav.autoHover, nav.hoverLists, nav.champions, nav.owned])
}

/**
 * The detailed champ select session (`lcu_champ_select` + `lcu://champ-select`), one subscription shared by auto-hover
 * and the champ select companion page, plus pickable / bannable re-read when your ban or pick turn starts (outside your
 * turn the client answers `[-1]`). Null outside champ select.
 */
export function useChampSelect(nav: DesktopNav): ChampSelectLive | null {
  const { lcu } = nav
  const inChamp = lcu.state === 'connected' && lcu.phase === 'ChampSelect'
  const [detail, setDetail] = useState<LcuChampSelectDetail | null>(null)
  const navRef = useRef(nav)
  navRef.current = nav
  useEffect(() => {
    if (!inChamp) return setDetail(null)
    if (!isTauri()) {
      const k = fakeKey()
      if (k && isFakeHover(k)) {
        const n = navRef.current
        setDetail(fakeDetail(k, parseHoverLists(localStorage.getItem(LOCAL_KEYS.hoverLists)), n.setHoverLists))
      } else if (k && isFakeCompanion(k)) {
        setDetail(fakeCompanion(k))
      }
      return
    }
    const parse = (raw: unknown) => {
      if (raw === null) return setDetail(null)
      const r = lcuChampSelectDetailSchema.safeParse(raw)
      if (!r.success) return console.warn('lcu: unexpected champ select payload', r.error)
      setDetail(r.data)
    }
    let evented = false
    const off = listen('lcu://champ-select', (e) => {
      evented = true
      parse(e.payload)
    })
    invoke('lcu_champ_select').then((d) => evented || parse(d), logIpc('lcu_champ_select'))
    return () => {
      off.then((f) => f())
    }
  }, [inChamp])

  const champKeys = nav.champions?.map((c) => c.key)
  const [avail, setAvail] = useState<{ pickable: Set<number> | null; bannable: Set<number> | null } | null>(null)
  const haveChamps = !!champKeys
  const turn = `${detail?.banAction?.id ?? ''}:${!!detail?.banAction?.isInProgress}:${detail?.pickAction?.id ?? ''}:${!!detail?.pickAction?.isInProgress}`
  // biome-ignore lint/correctness/useExhaustiveDependencies: per champ select + turn change (fakes wait for the champion list)
  useEffect(() => {
    setAvail(null)
    if (!inChamp || (!isTauri() && !haveChamps)) return
    let live = true
    const all = champKeys ?? []
    Promise.all([
      get<number[]>('/lol-champ-select/v1/pickable-champion-ids', all).catch(() => null),
      get<number[]>('/lol-champ-select/v1/bannable-champion-ids', all).catch(() => null),
    ]).then(([p, b]) => {
      if (live) setAvail({ pickable: champIdSet(p), bannable: champIdSet(b) })
    })
    return () => {
      live = false
    }
  }, [inChamp, haveChamps, turn])

  if (!detail || !inChamp) return null
  return {
    detail,
    pickable: avail?.pickable ?? null,
    bannable: avail?.bannable ?? null,
    ready: !!avail,
    // A click in the companion: your own action only, may replace your own hover, never locks (Rust re-checks).
    hover: (actionId, championId) => call<void>('lcu_hover', { actionId, championId, replace: true }),
  }
}
