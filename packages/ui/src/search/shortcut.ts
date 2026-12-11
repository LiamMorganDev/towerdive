import { useEffect, useRef } from 'react'

type Target = { isContentEditable?: boolean; tagName?: string } | null
type Key = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'defaultPrevented' | 'isComposing'> & {
  target: Target | EventTarget
}

const FIELDS = ['INPUT', 'TEXTAREA', 'SELECT']
/** Typing somewhere: an input, textarea, select or contenteditable. Duck-typed so it works without a DOM in tests. */
export const isTypingTarget = (t: unknown) => {
  const el = t as Target
  return !!el && (el.isContentEditable === true || FIELDS.includes(el.tagName ?? ''))
}

/** "/" or Ctrl/Cmd K, unless the key is already handled, mid-composition, or typed into a field. */
export function isSearchShortcut(e: Key): boolean {
  if (e.defaultPrevented || e.isComposing || isTypingTarget(e.target)) return false
  const slash = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey
  const k = (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k'
  return slash || k
}

/** "/" and Ctrl K (Cmd K) run `onSearch` on any page, except while typing in a field (see `isSearchShortcut`). */
export function useSearchShortcut(onSearch: () => void) {
  const latest = useRef(onSearch)
  useEffect(() => {
    latest.current = onSearch
  })
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!isSearchShortcut(e)) return
      e.preventDefault()
      latest.current()
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])
}
