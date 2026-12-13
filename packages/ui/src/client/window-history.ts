export type HistoryActionType = 'PUSH' | 'REPLACE' | 'FORWARD' | 'BACK' | 'GO'

export type HistoryNavState = {
  index: number
  maxIndex: number
}

export const initialHistoryNav = (index: number): HistoryNavState => {
  const safe = Math.max(0, Math.trunc(index))
  return { index: safe, maxIndex: safe }
}

/**
 * Tracks browser/router history bounds from TanStack History's `__TSR_index` and action type so the desktop title
 * bar's Back / Forward arrows know when each direction is reachable. Pushing a new entry truncates forward history.
 */
export function stepHistoryNav(prev: HistoryNavState, nextIndex: number, action: HistoryActionType): HistoryNavState {
  const index = Math.max(0, Math.trunc(nextIndex))
  const maxIndex = action === 'PUSH' ? index : Math.max(prev.maxIndex, index)
  return { index, maxIndex }
}

export const canGoBack = (s: HistoryNavState) => s.index > 0
export const canGoForward = (s: HistoryNavState) => s.index < s.maxIndex
