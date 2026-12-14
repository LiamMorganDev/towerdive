import { useEffect, useState } from 'react'

let settled = false
/** Call once the first page has hydrated: from then on, hero figures count up when a page opens. */
export const markHydrated = () => {
  settled = true
  // Fades out the boot screen (components/boot.ts).
  document.documentElement.dataset.booted = ''
}

/**
 * A hero figure ("53.0%", "86.7k") that counts up from zero when a page opens: `ms` long (default 800, ease-out expo),
 * or a cubic ease-out when `cubic` is set. The server HTML and the first hydrated page show the final value (no
 * flash of zero); reduced motion shows it straight away.
 */
export function CountUp({ value, ms = 800, cubic }: { value: string; ms?: number; cubic?: boolean }) {
  const [shown, setShown] = useState(value)
  useEffect(() => {
    setShown(value)
    const m = /^(\D*)([\d,]+(?:\.\d+)?)(.*)$/.exec(value)
    if (!settled || !m || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const [, pre = '', num = '', suf = ''] = m
    const n = Number(num.replaceAll(',', ''))
    const dec = num.split('.')[1]?.length ?? 0
    const fmt = (x: number) =>
      x.toLocaleString('en-US', {
        minimumFractionDigits: dec,
        maximumFractionDigits: dec,
        useGrouping: num.includes(','),
      })
    const t0 = performance.now()
    let raf = 0
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / ms)
      setShown(p >= 1 ? value : pre + fmt(n * (cubic ? 1 - (1 - p) ** 3 : 1 - 2 ** (-10 * p))) + suf)
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value, ms, cubic])
  return <>{shown}</>
}
