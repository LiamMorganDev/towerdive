import { type KeyboardEvent, type PointerEvent, type RefObject, useLayoutEffect, useRef, useState } from 'react'
import { moveBy, moveTo } from './favourites-order.ts'

/** Rows carry `data-fav-key`; the drag and the glide find them by it. */
export const ROW_KEY = 'data-fav-key'

/**
 * Manual-order reorder for a favourites list (account menu + Settings, decision 7 B): pointer drag on a grip (4px
 * threshold, the order previews live, one save on release) and Alt+↑/↓ on a row or grip (saves each step). `keys` =
 * the saved manual order; `order` = what to render from (the live preview while dragging). `say` gets the
 * "Nyx moved to 2 of 5" line for an `aria-live` region.
 */
export function useFavouriteReorder({
  keys,
  list,
  save,
  nameOf,
}: {
  keys: string[]
  list: RefObject<HTMLElement | null>
  save: (keys: string[]) => void
  nameOf: (key: string) => string
}) {
  const [preview, setPreview] = useState<{ key: string; order: string[] } | null>(null)
  const [said, setSaid] = useState('')
  const drag = useRef<{ key: string; y: number; started: boolean; order: string[] } | null>(null)
  /** True from a drag's start until just after its release (the row's select ignores that click). */
  const dragging = useRef(false)
  const order = preview?.order ?? keys
  const announce = (key: string, next: string[]) =>
    setSaid(`${nameOf(key)} moved to ${next.indexOf(key) + 1} of ${next.length}`)

  const onKeyDown = (key: string) => (e: KeyboardEvent) => {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
    // Keep the menu's own arrow navigation out of it.
    e.preventDefault()
    e.stopPropagation()
    const next = moveBy(keys, key, e.key === 'ArrowUp' ? -1 : 1)
    if (next === keys) return
    save(next)
    announce(key, next)
  }

  const gripProps = (key: string) => ({
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return
      e.stopPropagation()
      e.currentTarget.setPointerCapture(e.pointerId)
      drag.current = { key, y: e.clientY, started: false, order: keys }
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const d = drag.current
      if (!d) return
      if (!d.started) {
        if (Math.abs(e.clientY - d.y) < 4) return
        d.started = true
        dragging.current = true
      }
      const rows = [...(list.current?.querySelectorAll<HTMLElement>(`[${ROW_KEY}]`) ?? [])]
      const over =
        rows.find((r) => {
          const b = r.getBoundingClientRect()
          return e.clientY < b.top + b.height / 2
        }) ?? rows.at(-1)
      const target = over?.getAttribute(ROW_KEY)
      if (!target || target === d.key) return
      const next = moveTo(d.order, d.key, target)
      if (next === d.order) return
      d.order = next
      setPreview({ key: d.key, order: next })
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => {
      e.stopPropagation()
      const d = drag.current
      drag.current = null
      setPreview(null)
      if (!d?.started) return
      setTimeout(() => {
        dragging.current = false
      })
      if (d.order.join() === keys.join()) return
      save(d.order)
      announce(d.key, d.order)
    },
    onPointerCancel: () => {
      drag.current = null
      dragging.current = false
      setPreview(null)
    },
    onClick: (e: { stopPropagation: () => void; preventDefault: () => void }) => {
      // The grip never opens the row.
      e.stopPropagation()
      e.preventDefault()
    },
    onKeyDown: onKeyDown(key),
    style: { touchAction: 'none' as const },
  })

  return { order, draggingKey: preview?.key, dragging, onKeyDown, gripProps, said }
}

/**
 * FLIP glide (decision 10 D): rows that changed place slide from where they were (transform only, 200ms ease-out).
 * Off under prefers-reduced-motion. Reads `offsetTop`, so a glide in flight never skews the next one's start.
 */
export function useRowGlide(list: RefObject<HTMLElement | null>) {
  const last = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const rows = [...(list.current?.querySelectorAll<HTMLElement>(`[${ROW_KEY}]`) ?? [])]
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const next = new Map<string, number>()
    for (const r of rows) {
      const k = r.getAttribute(ROW_KEY) ?? ''
      const top = r.offsetTop
      next.set(k, top)
      const was = last.current.get(k)
      if (reduce || was === undefined || was === top) continue
      r.style.transition = 'none'
      r.style.transform = `translateY(${was - top}px)`
      requestAnimationFrame(() => {
        r.style.transition = 'transform 200ms cubic-bezier(0.2, 0.8, 0.2, 1)'
        r.style.transform = ''
      })
    }
    last.current = next
  })
}
