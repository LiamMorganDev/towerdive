import type { Rank } from '@towerdive/shared'
import { useState } from 'react'
import { cn } from '../lib/utils.ts'

/** Pinned Data Dragon patch for static art. shortcut: fixed version, read the live one from the API once it exists. */
export const DDRAGON_VERSION = '14.24.1'
const DDRAGON = `https://ddragon.leagueoflegends.com/cdn/${DDRAGON_VERSION}/img`
const CDRAGON_EMBLEM =
  'https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/ranked-emblem'

/** Riot art with a text fallback when the CDN fails, so a missing image never leaves a hole. */
export function Art({
  src,
  fallback,
  size,
  className,
  imgClassName,
  eager,
}: {
  src: string
  fallback: string
  size: number
  className?: string | undefined
  imgClassName?: string | undefined
  /** Above-the-fold and menu art: lazy images in a portal'd menu load late and read as holes. */
  eager?: boolean | undefined
}) {
  const [failed, setFailed] = useState(false)
  return (
    <span
      className={cn('relative inline-grid shrink-0 place-items-center overflow-hidden', className)}
      style={{ width: size, height: size }}
    >
      {failed ? (
        <span
          aria-hidden="true"
          className="grid size-full place-items-center border-dashed label-caps text-11 text-fg-sub seam"
        >
          {fallback}
        </span>
      ) : (
        <img
          src={src}
          alt=""
          width={size}
          height={size}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          onError={() => setFailed(true)}
          className={cn('size-full object-cover', imgClassName)}
        />
      )}
    </span>
  )
}

export function ChampionIcon({
  championId,
  name,
  size = 28,
  className,
}: {
  championId: string
  name: string
  size?: number
  className?: string | undefined
}) {
  return (
    <Art
      src={`${DDRAGON}/champion/${championId}.png`}
      fallback={name.slice(0, 2)}
      size={size}
      // Riot's square art has a baked-in frame; scaling crops it.
      imgClassName="scale-110"
      className={cn('rounded-[4px] bg-raised-2 seam', className)}
    />
  )
}

export function ProfileIcon({ iconId, size = 72, className }: { iconId: number; size?: number; className?: string }) {
  return (
    <Art
      src={`${DDRAGON}/profileicon/${iconId}.png`}
      fallback="?"
      size={size}
      eager
      className={cn('rounded-fc bg-raised-2 seam', className)}
    />
  )
}

export function RankEmblem({ tier, size = 64 }: { tier: Rank['tier']; size?: number }) {
  return (
    <Art
      src={`${CDRAGON_EMBLEM}/emblem-${tier.toLowerCase()}.png`}
      fallback={tier.slice(0, 1)}
      size={size}
      eager
      // Emblem art has wide transparent margins; zoom to the crest.
      imgClassName="scale-[2.2]"
    />
  )
}

export function ItemIcon({ itemId, size = 24 }: { itemId: number; size?: number }) {
  if (itemId === 0) return <span className="block rounded-[3px] bg-seam/60" style={{ width: size, height: size }} />
  return <Art src={`${DDRAGON}/item/${itemId}.png`} fallback="?" size={size} className="rounded-[3px] bg-raised-2" />
}
