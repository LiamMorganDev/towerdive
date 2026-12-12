import { useEffect, useState } from 'react'

/** Spell and rune names/art for the live page (Data Dragon, from `@towerdive/client`). */
export type LiveStatic = {
  version: string
  spells: Record<number, { name: string; image: string }>
  /** Keystones and trees: id → name + Data Dragon `img/` path. */
  runes: Record<number, { name: string; icon: string }>
  /** Champion key → Data Dragon id + name (bans carry only a key). */
  champions: Record<number, { id: string; name: string }>
}

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Game time "14:32", ticking each second; null before mount (server HTML never depends on the clock) or while loading in. */
export function useGameClock(startedAt: string | null | undefined): string | null {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    if (!startedAt) return
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [startedAt])
  return startedAt && now !== null ? clock(now - Date.parse(startedAt)) : null
}

/** "M5 · 41k" */
export const masteryText = (m: { level: number; points: number }) =>
  `M${m.level} · ${m.points >= 1000 ? `${Math.round(m.points / 1000)}k` : m.points}`
