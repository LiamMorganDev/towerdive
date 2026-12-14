import type { SquadIcon as SquadIconValue } from '@towerdive/shared'
import { useState } from 'react'
import { Art, artSrc } from '../components/riot-art.tsx'
import { cn } from '../lib/utils.ts'
import { squadIconSrc } from './squad-icons-catalog.ts'

/**
 * Squad emblem: square with the theme corner (`rounded-fc`), showing the resolved League icon (profile icon, champion,
 * item, rune or summoner spell; explicit choice, else owner's primary icon, else first member's) or an initial.
 * `iconId` is the legacy/admin shape (a profile icon id). `framed` = the hero's 2px accent frame.
 */
export function SquadIcon({
  icon,
  iconId,
  name,
  size = 40,
  framed,
  className,
}: {
  icon?: SquadIconValue | null | undefined
  iconId?: number | null | undefined
  name: string
  size?: number | undefined
  framed?: boolean | undefined
  className?: string | undefined
}) {
  const shown = icon ?? (iconId != null ? ({ type: 'profile', value: String(iconId) } as const) : null)
  const initial = name.trim().charAt(0).toUpperCase() || 'S'
  const frame = framed ? 'border-2 border-accent' : 'seam'
  if (shown) {
    return (
      <Art
        src={squadIconSrc(shown)}
        fallback={initial}
        size={size}
        eager
        // Champion squares have a baked-in frame; scaling crops it.
        imgClassName={shown.type === 'champion' ? 'scale-110' : undefined}
        className={cn('rounded-fc bg-raised-2', frame, className)}
      />
    )
  }
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.42)) }}
      className={cn(
        'inline-grid shrink-0 place-items-center rounded-fc bg-seam font-label font-bold text-fg',
        framed && frame,
        className,
      )}
    >
      {initial}
    </span>
  )
}

/** `[TAG]` clan tag: `solid` (hero, accent fill) or the accent-tinted pill (cards, rows). Nothing when unset. */
export function SquadTag({ tag, solid, className }: { tag: string; solid?: boolean | undefined; className?: string }) {
  if (!tag) return null
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-[4px] font-label font-bold tracking-[0.08em] whitespace-nowrap',
        solid
          ? 'h-[26px] bg-accent px-2 text-15 text-accent-ink'
          : 'h-[19px] border border-accent/40 bg-[color-mix(in_oklab,var(--color-accent)_16%,var(--color-ground))] px-[5px] text-11 text-accent',
        className,
      )}
    >
      [{tag}]
    </span>
  )
}

/**
 * The squad's chosen splash behind a hub card or profile row (D7 B). Decorative; gone if the CDN fails. The parent must
 * be `relative isolate`; `className` places and fades it.
 */
export function SquadSplash({
  championId,
  skinNum,
  className,
}: {
  championId: string
  skinNum: number
  className?: string
}) {
  const [failed, setFailed] = useState(false)
  if (failed) return null
  return (
    <img
      aria-hidden="true"
      alt=""
      src={artSrc.splash(championId, skinNum)}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={cn('pointer-events-none absolute -z-10 object-cover object-[50%_25%]', className)}
    />
  )
}
