import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import type { Client } from '@towerdive/client'
import { type MergedBuild, resolveBuildVariants, type SkillOrder } from '@towerdive/shared'
import {
  type Abilities,
  type ChampionStatic,
  DesktopNavContext,
  pickBuild,
  SkillBadge,
  type SkillBadgeData,
  skillBadge,
} from '@towerdive/ui'
import { use, useEffect, useState } from 'react'
import { logIpc } from './instrument.ts'

/** `live://active-player` from `src-tauri/src/live.rs`; null = no game answering yet, or spectating. */
type LivePlayer = { level: number; abilities: Abilities; champion: string | null }
/** The order a champion's game uses: `champion` is the Data Dragon id. */
export type GameOrder = { champion: string; order: SkillOrder | null }

/** A build's skill order: the given variant's, else the top standard variant's, else the build's first. */
export function variantOrder(build: MergedBuild, data: ChampionStatic, variantId: string | null): SkillOrder | null {
  const v = resolveBuildVariants(build, data)
  return (
    (variantId ? v.all.find((x) => x.id === variantId)?.skillOrder : null) ??
    v.standard[0]?.skillOrder ??
    build.skillOrder[0]?.value ??
    null
  )
}

const same = (a: GameOrder | null, b: GameOrder | null) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Main window: the in-game skill overlay. While the phase is InProgress and the setting is on, Rust polls the
 * Live Client Data API every 250ms; this picks the order (the one resolved in champ select, else the live
 * champion's top build for its most-played role), works out the next key and hands the badge to the overlay window.
 */
export function useSkillOverlay(api: Client, champSelect: GameOrder | null) {
  const nav = use(DesktopNavContext)
  const on = !!nav?.skillOverlay && nav.lcu.state === 'connected' && nav.lcu.phase === 'InProgress'

  // Kept for the game: champ select's order is gone once the game starts.
  const [kept, setKept] = useState<GameOrder | null>(null)
  if (champSelect && !same(kept, champSelect)) setKept(champSelect)

  const [player, setPlayer] = useState<LivePlayer | null>(null)
  useEffect(() => {
    if (!isTauri()) return
    invoke('live_poll', { on }).catch(logIpc('live_poll'))
    if (!on) return setPlayer(null)
    const off = listen<LivePlayer | null>('live://active-player', (e) => setPlayer(e.payload))
    return () => {
      off.then((f) => f())
      invoke('live_poll', { on: false }).catch(logIpc('live_poll'))
    }
  }, [on])

  // The game's champion isn't the one from champ select (app opened mid-game, swap): its top build instead.
  const champion = player?.champion ?? null
  const mismatch = champion && champion.toLowerCase() !== kept?.champion.toLowerCase() ? champion : null
  const [fallback, setFallback] = useState<GameOrder | null>(null)
  useEffect(() => {
    if (!mismatch || fallback?.champion === mismatch) return
    let live = true
    api.getChampionPage(mismatch).then(
      (page) => {
        const top = page && pickBuild(page.builds, null)
        const order = page && top ? variantOrder(top.build, page.data, null) : null
        if (live) setFallback({ champion: mismatch, order })
      },
      () => live && setFallback({ champion: mismatch, order: null }),
    )
    return () => {
      live = false
    }
  }, [api, mismatch, fallback?.champion])

  const order = mismatch ? (fallback?.champion === mismatch ? fallback.order : null) : (kept?.order ?? null)
  const badge = on && player ? skillBadge(order, player.level, player.abilities) : null
  const key = JSON.stringify(badge)
  // biome-ignore lint/correctness/useExhaustiveDependencies: badge is keyed by its JSON
  useEffect(() => {
    if (isTauri()) invoke('skill_overlay', { badge }).catch(logIpc('skill_overlay'))
  }, [key])
}

// Ahri, Q E W Q Q R Q E Q E R E E W W R W W (the mock's sample order).
const SAMPLE: SkillOrder = {
  levels: ['Q', 'E', 'W', 'Q', 'Q', 'R', 'Q', 'E', 'Q', 'E', 'R', 'E', 'E', 'W', 'W', 'R', 'W', 'W'],
  maxOrder: ['Q', 'E', 'W'],
}
/** `?overlay=` outside Tauri: up (level 4, Q), ult (level 6, R), lvl3 (level 3, W), off (spent after 1.5s). */
const FAKES: Record<string, [number, Abilities]> = {
  up: [4, { Q: 1, W: 1, E: 1, R: 0 }],
  off: [4, { Q: 1, W: 1, E: 1, R: 0 }],
  ult: [6, { Q: 3, W: 1, E: 1, R: 0 }],
  lvl3: [3, { Q: 1, W: 0, E: 1, R: 0 }],
}
const fakeBadge = () => {
  const f = FAKES[new URLSearchParams(window.location.search).get('overlay') ?? '']
  return f ? skillBadge(SAMPLE, ...f) : null
}

/** The `overlay` window's whole page: the badge on a transparent, click-through, full-monitor window. */
export function OverlayApp() {
  const [badge, setBadge] = useState<SkillBadgeData | null>(() => (isTauri() ? null : fakeBadge()))
  useEffect(() => {
    // The boot screen (towerdive wordmark) would otherwise sit in the middle of the game.
    document.documentElement.dataset.booted = ''
    if (!isTauri()) {
      if (new URLSearchParams(window.location.search).get('overlay') !== 'off') return
      const t = setTimeout(() => setBadge(null), 1500)
      return () => clearTimeout(t)
    }
    for (const el of [document.documentElement, document.body]) el.style.background = 'transparent'
    const off = listen<SkillBadgeData | null>('skill_overlay', (e) => setBadge(e.payload))
    return () => {
      off.then((f) => f())
    }
  }, [])
  return <SkillBadge badge={badge} />
}
