/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { TIER_COLOUR } from '../lib/tier-colour.ts'
import { parseThemeId, THEMES } from './registry.ts'

// Every [data-theme] block in styles.css, as { id: { --fc-var: value } }.
const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8')
const blocks: Record<string, Record<string, string>> = {}
for (const m of css.matchAll(/\[data-theme="([a-z-]+)"\]\s*\{([^}]*)\}/g)) {
  const vars: Record<string, string> = {}
  for (const v of (m[2] ?? '').matchAll(/(--fc-[a-z0-9-]+):\s*([^;]+);/g)) vars[v[1] ?? ''] = (v[2] ?? '').trim()
  blocks[m[1] ?? ''] = vars
}

const rgb = (h: string) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16))
const mix = (a: string, b: string, t: number) => {
  const x = rgb(a)
  const y = rgb(b)
  return `#${x
    .map((v, i) =>
      Math.round(v + ((y[i] ?? 0) - v) * t)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`
}
const lum = (h: string) => {
  const [r = 0, g = 0, b = 0] = rgb(h).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05)
}
const hue = (h: string) => {
  const [r = 0, g = 0, b = 0] = rgb(h).map((v) => v / 255)
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  if (!d) return 0
  const x = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return (x * 60 + 360) % 360
}
const hueGap = (a: string, b: string) => {
  const d = Math.abs(hue(a) - hue(b)) % 360
  return Math.min(d, 360 - d)
}

const COLOURS = [
  '--fc-ground',
  '--fc-raised',
  '--fc-raised-2',
  '--fc-seam',
  '--fc-seam-strong',
  '--fc-fg',
  '--fc-fg-sub',
  '--fc-fg-faint',
  '--fc-warn',
  '--fc-win',
  '--fc-loss',
  '--fc-live',
  '--fc-accent',
  '--fc-accent-ink',
]
const ALL = [
  ...COLOURS,
  '--fc-band',
  '--fc-motif',
  '--fc-motif-size',
  '--fc-header-ground',
  '--fc-texture',
  '--fc-texture-size',
  '--fc-radius',
]

describe('themes', () => {
  it('has one CSS block per registry theme, and no others', () => {
    expect(Object.keys(blocks).sort()).toEqual(THEMES.map((t) => t.id).sort())
  })

  it('falls back to the default for unknown ids', () => {
    expect(parseThemeId('noxus')).toBe('noxus')
    expect(parseThemeId('mocha')).toBe('towerdive')
    expect(parseThemeId(undefined)).toBe('towerdive')
  })

  describe.each(THEMES.map((t) => [t.id, t] as const))('%s', (id, t) => {
    const v = blocks[id] ?? {}
    const c = (k: string) => v[k] ?? ''

    it('sets every theme var, colours as #rrggbb', () => {
      for (const k of ALL) expect(v[k], k).toBeDefined()
      for (const k of COLOURS) expect(c(k), k).toMatch(/^#[0-9a-f]{6}$/)
    })

    it('registry ground matches the CSS', () => {
      expect(t.ground).toBe(c('--fc-ground'))
    })

    it('text reads at ≥4.5:1 on panels and on the win/loss row tints', () => {
      const panels = [
        c('--fc-raised'),
        mix(c('--fc-raised'), c('--fc-win'), 0.06),
        mix(c('--fc-raised'), c('--fc-loss'), 0.06),
      ]
      for (const k of ['--fc-fg', '--fc-fg-sub', '--fc-fg-faint', '--fc-win', '--fc-loss'])
        for (const bg of panels) expect(contrast(c(k), bg), `${k} on ${bg}`).toBeGreaterThanOrEqual(4.5)
      expect(contrast(c('--fc-accent-ink'), c('--fc-accent')), 'button text').toBeGreaterThanOrEqual(4.5)
    })

    it('sub and faint text read at ≥4.5:1 on every header backdrop colour stop', () => {
      // Opaque stops only (#rrggbb); translucent glows (#rrggbbaa) sit over these.
      const stops = [...c('--fc-header-ground').matchAll(/#[0-9a-f]{6}(?![0-9a-f])/g)].map((m) => m[0])
      expect(stops.length).toBeGreaterThan(0)
      for (const k of ['--fc-fg-sub', '--fc-fg-faint'])
        for (const bg of stops) expect(contrast(c(k), bg), `${k} on ${bg}`).toBeGreaterThanOrEqual(4.5)
    })

    it('keeps accent, win and loss ≥30° apart in hue (one job each)', () => {
      expect(hueGap(c('--fc-accent'), c('--fc-win'))).toBeGreaterThanOrEqual(30)
      expect(hueGap(c('--fc-accent'), c('--fc-loss'))).toBeGreaterThanOrEqual(30)
      expect(hueGap(c('--fc-win'), c('--fc-loss'))).toBeGreaterThanOrEqual(30)
    })

    it('presence green reads ≥4.5:1 on panels and stays ≥30° from accent, win and loss', () => {
      expect(contrast(c('--fc-live'), c('--fc-raised'))).toBeGreaterThanOrEqual(4.5)
      for (const k of ['--fc-accent', '--fc-win', '--fc-loss'])
        expect(hueGap(c('--fc-live'), c(k)), k).toBeGreaterThanOrEqual(30)
    })

    it('tier rank colours read ≥4.5:1 on panels', () => {
      for (const [tier, col] of Object.entries(TIER_COLOUR))
        expect(contrast(col, c('--fc-raised')), tier).toBeGreaterThanOrEqual(4.5)
    })
  })
})
