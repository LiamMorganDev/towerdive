import { type CSSProperties, useEffect, useRef, useState } from 'react'
import { cn } from '../lib/utils.ts'

/**
 * A selection indicator that slides between options (tab underline, segmented fill). It measures the active option
 * inside `ref` (matched by `activeSelector`) and follows it when the selection or the layout changes. Until the first
 * measurement (server HTML, before hydration) `box` is null and the options keep their own static active style.
 */
export function useIndicator<T extends HTMLElement>(activeSelector: string) {
  const ref = useRef<T>(null)
  const [box, setBox] = useState<{ x: number; w: number } | null>(null)
  useEffect(() => {
    const root = ref.current
    if (!root) return
    const measure = () => {
      const on = root.querySelector<HTMLElement>(activeSelector)
      const next = on?.offsetWidth ? { x: on.offsetLeft, w: on.offsetWidth } : null
      setBox((b) => (b && next && b.x === next.x && b.w === next.w ? b : next))
    }
    const ro = new ResizeObserver(measure)
    const observeChildren = () => {
      ro.disconnect()
      ro.observe(root)
      for (const c of root.children) ro.observe(c)
    }
    observeChildren()
    measure()
    const mo = new MutationObserver((records) => {
      if (records.some((r) => r.type === 'childList')) observeChildren()
      measure()
    })
    mo.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-state', 'aria-pressed'],
    })
    return () => {
      mo.disconnect()
      ro.disconnect()
    }
  }, [activeSelector])
  return { ref, box }
}

/** The sliding piece. Place it inside the measured container (which must be `relative`). */
export function Indicator({ box, className }: { box: { x: number; w: number } | null; className?: string }) {
  if (!box) return null
  const style: CSSProperties = { width: box.w, transform: `translateX(${box.x}px)` }
  return (
    <span
      aria-hidden="true"
      style={style}
      className={cn(
        'pointer-events-none absolute left-0 transition-[transform,width] duration-300 ease-out-expo',
        className,
      )}
    />
  )
}
