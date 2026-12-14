import { useState } from 'react'
import { TowerMark } from '../components/brand.tsx'
import { cn } from '../lib/utils.ts'
import type { SkillBadgeData } from './skill-next.ts'

/**
 * In-game skill overlay badge (approved mock 2026-12-14): a keycap tile ("Q", accent; R in warn yellow) beside
 * "Level Q", plus "Max Q › E › W" until level 3, and the tower mark. Centred above League's ability bar in a
 * full-screen transparent click-through window. Slides up out of the bar (240ms), breathes an accent ring while
 * the point waits, slides back down (160ms) when spent. Decorative: aria-hidden, nothing focusable.
 */
export function SkillBadge({ badge }: { badge: SkillBadgeData | null }) {
  // The last badge stays drawn while it slides out.
  const [shown, setShown] = useState(badge)
  if (badge && badge !== shown) setShown(badge)
  const leaving = !badge && !!shown
  if (!shown) return null
  const { key, maxOrder, showMax } = shown
  return (
    <div aria-hidden="true" className="fc-skill">
      <div
        className={cn('fc-skill-badge', leaving && 'fc-skill-out')}
        onAnimationEnd={(e) => leaving && e.target === e.currentTarget && setShown(null)}
      >
        <div className="fc-skill-box">
          <span className={cn('fc-skill-tile', key === 'R' && 'fc-skill-ult')}>{key}</span>
          <span className="fc-skill-txt">
            <span className="fc-skill-t1">Level {key}</span>
            {showMax && <span className="fc-skill-t2">Max {maxOrder.join(' › ')}</span>}
          </span>
          <TowerMark className="fc-skill-mark" />
        </div>
      </div>
    </div>
  )
}
