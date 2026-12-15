import {
  type Favourite,
  type FavouritePresence,
  favouriteKey,
  PRESENCE_LABEL,
  type Presence,
  presenceStateSchema,
} from '@towerdive/shared'

/** How many favourites the account menu lists (approved mock 2026-12-15). */
export const MENU_FAVOURITES = 5

export type FavouriteRow = { fav: Favourite; key: string; presence: Presence | null }

const ACTIVITY = presenceStateSchema.options

/**
 * The menu order: online favourites first by activity (in game › champ select › queue › lobby › idle › post-game ›
 * online), ties in manual order; then offline in manual order. `presence` null (not loaded) = manual order.
 */
export function sortFavourites(favs: Favourite[], presence: FavouritePresence | null): FavouriteRow[] {
  const rows = favs.map((fav) => {
    const key = favouriteKey(fav)
    return { fav, key, presence: presence?.[key] ?? null }
  })
  const rank = (r: FavouriteRow) => (r.presence ? ACTIVITY.indexOf(r.presence.state) : ACTIVITY.length)
  // Array.prototype.sort is stable: equal rank keeps the manual order.
  return rows.sort((a, b) => rank(a) - rank(b))
}

/** "In game · 14m" (whole minutes in the phase, never negative); other states their label. */
export function presenceText(p: Presence, now: number): string {
  if (p.state !== 'inGame') return PRESENCE_LABEL[p.state]
  const m = Math.max(0, Math.floor((now - Date.parse(p.since)) / 60_000))
  return `${PRESENCE_LABEL.inGame} · ${m}m`
}

/** Moves `key` one step in the manual order (Alt+↑/↓); unchanged at either end. */
export function moveBy(keys: string[], key: string, delta: -1 | 1): string[] {
  const i = keys.indexOf(key)
  const j = i + delta
  if (i < 0 || j < 0 || j >= keys.length) return keys
  const next = [...keys]
  next.splice(i, 1)
  next.splice(j, 0, key)
  return next
}

/** A drag over another row: `key` takes `target`'s place in the manual order. */
export function moveTo(keys: string[], key: string, target: string): string[] {
  const to = keys.indexOf(target)
  if (key === target || to < 0 || !keys.includes(key)) return keys
  const next = keys.filter((k) => k !== key)
  next.splice(to, 0, key)
  return next
}
