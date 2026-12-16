import type { Account, Platform } from '@towerdive/shared'
import { platformBySlug } from '@towerdive/shared'
import { useState } from 'react'
import { ProfileIcon } from '../components/riot-art.tsx'
import { platformLabel } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'

/** Initial on an accent disc: the avatar when there's no picture. */
export function InitialAvatar({ name, size, className }: { name: string; size: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}
      className={cn(
        'inline-grid shrink-0 place-items-center rounded-full bg-accent font-label font-bold text-accent-ink',
        className,
      )}
    >
      {name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  )
}

/**
 * The account's picture: the primary link's profile icon, else the provider avatar, else the initial.
 * `preferProvider` skips the profile icon (identity rows, "Signed in as" toast).
 */
export function AccountAvatar({
  account,
  size,
  preferProvider,
}: {
  account: Account
  size: number
  preferProvider?: boolean
}) {
  const [broken, setBroken] = useState(false)
  const icon = account.primary?.profileIconId
  if (!preferProvider && icon != null) return <ProfileIcon iconId={icon} size={size} className="rounded-full!" />
  if (account.avatarUrl && !broken)
    return (
      <img
        src={account.avatarUrl}
        alt=""
        width={size}
        height={size}
        onError={() => setBroken(true)}
        className="shrink-0 rounded-full bg-raised-2"
        style={{ width: size, height: size }}
      />
    )
  return <InitialAvatar name={account.displayName} size={size} />
}

/** A player's icon, or their initial when no stored profile gave one. */
export function PlayerIcon({ iconId, name, size }: { iconId: number | null; name: string; size: number }) {
  return iconId != null ? (
    <ProfileIcon iconId={iconId} size={size} className="rounded-full!" />
  ) : (
    <InitialAvatar name={name} size={size} className="bg-seam text-fg-sub" />
  )
}

export const slugByPlatform = Object.fromEntries(Object.entries(platformBySlug).map(([s, p]) => [p, s])) as Record<
  Platform,
  string
>
/** "EUW" for EUW1, "EUNE" for EUN1: the region chip text. */
export const regionOf = (p: Platform) => platformLabel[p] ?? p
/** `/profile/<region slug>/<Name-TAG>`: a favourite opens its own region (not the search region). */
export const profileHref = (platform: Platform, id: { gameName: string; tagLine: string }) =>
  `/profile/${slugByPlatform[platform]}/${encodeURIComponent(`${id.gameName}-${id.tagLine}`)}`
