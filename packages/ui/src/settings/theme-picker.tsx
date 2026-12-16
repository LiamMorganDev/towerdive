import { Check } from 'lucide-react'
import { RadioGroup } from 'radix-ui'
import { type FocusEvent, useEffect } from 'react'
import { cn } from '../lib/utils.ts'
import { parseThemeId, THEME_GROUPS, THEMES, type ThemeId } from '../themes/registry.ts'
import { useTheme } from '../themes/theme.tsx'

/**
 * A theme's mini app (navbar band, a panel with a win row, a loss row and an accent bar), drawn in that theme:
 * `data-theme` on the element scopes every --fc-* var to it.
 */
function ThemeSwatch({ id }: { id: ThemeId }) {
  return (
    <span
      aria-hidden="true"
      className="block overflow-hidden rounded-[calc(var(--fc-radius)-2px)] border border-black/25"
    >
      <span data-theme={id} className="grid h-16 grid-rows-[12px_1fr] bg-ground">
        <span className="flex items-center px-1 seam-b" style={{ backgroundImage: 'var(--fc-band)' }}>
          <span className="h-[3px] w-3.5 rounded-sm bg-accent" />
        </span>
        <span className="m-[5px] grid content-start gap-1 rounded-[3px] bg-raised p-[5px] seam">
          <span className="flex h-[7px] items-center gap-[5px]">
            <span className="size-1.5 rounded-full bg-win" />
            <span className="h-[3px] flex-1 rounded-sm bg-fg opacity-50" />
          </span>
          <span className="flex h-[7px] items-center gap-[5px]">
            <span className="size-[5px] rotate-45 bg-loss" />
            <span className="h-[3px] flex-1 rounded-sm bg-fg-sub opacity-50" />
          </span>
          <span className="flex h-[7px] items-center">
            <span className="h-[3px] w-2/5 rounded-sm bg-accent" />
          </span>
        </span>
      </span>
    </span>
  )
}

/**
 * Theme picker: swatch cards grouped Default · Champion regions · Lore regions. Hover or focus previews a theme
 * on the whole app; a click (or arrow keys, as in any radio group) saves it. `showing` = a theme painted over the saved
 * one (desktop champion match): its card gets a "Showing now" tag.
 */
export function ThemePicker({ showing }: { showing?: ThemeId | null | undefined }) {
  const { theme, setTheme, preview } = useTheme()
  // Leaving the page mid-preview puts the saved theme back.
  useEffect(() => () => preview(null), [preview])
  const leave = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget)) preview(null)
  }
  return (
    <RadioGroup.Root
      aria-label="Theme"
      value={theme}
      onValueChange={(v) => setTheme(parseThemeId(v))}
      onPointerLeave={() => preview(null)}
      onBlur={leave}
      className="flex flex-col gap-3.5"
    >
      {THEME_GROUPS.map((g) => (
        <div key={g.id}>
          <div className="mb-2 label-caps text-11 text-fg-faint">{g.label}</div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-[repeat(auto-fill,minmax(164px,1fr))]">
            {THEMES.filter((t) => t.group === g.id).map((t) => {
              const on = t.id === theme
              return (
                <RadioGroup.Item
                  key={t.id}
                  value={t.id}
                  // Mouse only: a finger scrolling past the cards shouldn't flash themes.
                  onPointerEnter={(e) => e.pointerType === 'mouse' && preview(t.id)}
                  onFocus={() => preview(t.id)}
                  className={cn(
                    'relative cursor-pointer rounded-fc bg-raised-2 p-2 text-left text-fg seam transition-colors duration-150',
                    on ? 'border-accent shadow-[inset_0_0_0_1px_var(--color-accent)]' : 'hover:border-seam-strong',
                  )}
                >
                  {t.id === showing && t.id !== theme && (
                    <span className="absolute top-1.5 left-1.5 z-10 rounded-[3px] bg-accent px-1 label-caps text-10 leading-[15px] text-accent-ink">
                      Showing now
                    </span>
                  )}
                  <ThemeSwatch id={t.id} />
                  <span className="mt-1.5 block font-label text-16 leading-tight font-bold">{t.name}</span>
                  <span className="block text-12 leading-[1.3] text-fg-sub">{t.sub}</span>
                  <RadioGroup.Indicator className="absolute top-1.5 right-1.5 grid size-5 place-items-center rounded-full bg-accent text-accent-ink">
                    <Check aria-hidden="true" className="size-3" strokeWidth={3.5} />
                  </RadioGroup.Indicator>
                </RadioGroup.Item>
              )
            })}
          </div>
        </div>
      ))}
    </RadioGroup.Root>
  )
}
