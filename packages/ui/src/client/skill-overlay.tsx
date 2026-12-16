import type { CSSProperties } from 'react'
import { cn } from '../lib/utils.ts'
import type { SkillBadgeData } from './skill-next.ts'

const SLOT = { Q: 0, W: 1, E: 2, R: 3 } as const

/**
 * In-game skill overlay badge (approved mock 2026-12-15, picks C/C/B/D/B/B/A): a keycap tile ("Q", accent; R in
 * warn yellow) with an up arrow, sitting just above that ability's own slot on League's ability bar, in a
 * full-screen transparent click-through window. Slides up (240ms), pulses twice, then stays still; gone the
 * moment the point is spent (no exit animation). Decorative: aria-hidden, nothing focusable.
 */
export function SkillBadge({ badge }: { badge: SkillBadgeData | null }) {
  if (!badge) return null
  return (
    <div aria-hidden="true" className="fc-skill" style={{ '--slot': SLOT[badge.key] } as CSSProperties}>
      <div className={cn('fc-skill-badge', badge.key === 'R' && 'fc-skill-ult')}>
        <div className="fc-skill-box">
          <span className="fc-skill-tile">{badge.key}</span>
          <svg className="fc-skill-arrow" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="currentColor" d="M12 3l9 11h-6v7H9v-7H3z" />
          </svg>
        </div>
      </div>
    </div>
  )
}
