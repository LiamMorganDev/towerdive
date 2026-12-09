import type { Profile } from '@facecheck/shared'
import { RefreshCw } from 'lucide-react'
import { Button } from '../components/button.tsx'
import { ProfileIcon } from '../components/riot-art.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { ago, platformLabel, roleLabel } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'
import { FavouriteButton } from './nav.tsx'

const shell = 'flex gap-4 px-4 py-5 seam-b md:gap-6 md:px-10 md:py-8'
const shellStyle = { backgroundImage: 'var(--fc-texture)' }

export function ProfileHeader({
  profile,
  onUpdate,
  updating,
  favourite,
}: {
  profile: Profile
  onUpdate?: (() => void) | undefined
  updating?: boolean | undefined
  favourite?: { on: boolean; onToggle: () => void } | undefined
}) {
  return (
    <section aria-label="Player" className={cn(shell, 'bg-cover')} style={shellStyle}>
      <div className="relative shrink-0 self-start">
        <ProfileIcon iconId={profile.profileIconId} className="size-16! md:size-22!" />
        <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-[3px] bg-ground px-1.5 py-0.5 text-[11px] leading-none font-semibold seam">
          {profile.level}
        </span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="min-w-0">
          <h1 className="font-label text-[30px] leading-[0.95] font-bold [overflow-wrap:anywhere] md:text-[40px]">
            {profile.riotId.gameName}
            <span className="font-semibold text-fg-faint"> #{profile.riotId.tagLine}</span>
          </h1>
          <p className="mt-1.5 text-[13px] text-fg-sub">
            {platformLabel[profile.platform]}
            {profile.mainRole && ` · Mostly ${roleLabel[profile.mainRole]}`}
            {profile.synthetic && <span className="text-fg-faint"> · Synthetic demo data</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" onClick={onUpdate} disabled={!onUpdate || updating}>
            <RefreshCw className={cn(updating && 'animate-spin')} aria-hidden="true" />
            {updating ? 'Updating' : 'Update'}
          </Button>
          {favourite && <FavouriteButton on={favourite.on} onToggle={favourite.onToggle} />}
          <span className="text-[12px] text-fg-faint" aria-live="polite">
            {updating ? 'Fetching your latest games…' : `Updated ${ago(profile.refreshedAt, profile.asOf)}`}
          </span>
        </div>
      </div>
    </section>
  )
}

export function ProfileHeaderSkeleton() {
  return (
    <section aria-label="Player" aria-busy="true" className={shell}>
      <Skeleton className="size-16 shrink-0 md:size-22" />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-8 w-56 md:h-10 md:w-72" />
        <Skeleton className="h-3 w-32" />
        <Skeleton className="h-8 w-24" />
      </div>
    </section>
  )
}

export function ProfileHeaderBlank({ name, tag }: { name?: string | undefined; tag?: string | undefined }) {
  return (
    <section aria-label="Player" className={shell}>
      <span className="size-16 shrink-0 rounded-fc bg-raised seam md:size-22" />
      {name && (
        <h1 className="min-w-0 self-center font-label text-[30px] leading-[0.95] font-bold [overflow-wrap:anywhere] md:text-[40px]">
          {name}
          <span className="font-semibold text-fg-faint"> #{tag}</span>
        </h1>
      )}
    </section>
  )
}
