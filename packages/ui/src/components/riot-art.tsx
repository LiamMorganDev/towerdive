import type { Rank } from '@towerdive/shared'
import { useState } from 'react'
import { cn } from '../lib/utils.ts'
import type { Navigate } from '../tiers/parts.tsx'
import { IconLink } from './icon-link.tsx'

/**
 * Data Dragon patch for static art. The web root sets the live one before render (same value on server and client, so
 * hydration matches); the pin is only the fallback when that lookup fails.
 */
let ddragonVersion = '14.24.1'
export const setDdragonVersion = (v: string | undefined) => {
  if (v) ddragonVersion = v
}
const ddragon = () => `https://ddragon.leagueoflegends.com/cdn/${ddragonVersion}/img`
const CDRAGON_EMBLEM =
  'https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/ranked-emblem'

/** Art URLs for places that draw their own <img> (the end-game share card needs crossOrigin for its PNG export). */
export const artSrc = {
  item: (id: number | string) => `${ddragon()}/item/${id}.png`,
  profileIcon: (id: number | string) => `${ddragon()}/profileicon/${id}.png`,
  champion: (id: string) => `${ddragon()}/champion/${id}.png`,
  spell: (id: string) => `${ddragon()}/spell/${id}.png`,
  /** Rune art by its Data Dragon perk path ("perk-images/Styles/…/Electrocute.png"). */
  perk: (path: string) => `https://ddragon.leagueoflegends.com/cdn/img/${path}`,
  emblem: (tier: string) => `${CDRAGON_EMBLEM}/emblem-${tier.toLowerCase()}.png`,
  splash: (championId: string, skin = 0) =>
    `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${championId}_${skin}.jpg`,
}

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

/** `link` makes the icon open the champion's page (ring + name tip, see `IconLink`). */
export function ChampionIcon({
  championId,
  name,
  size = 28,
  className,
  link,
}: {
  championId: string
  name: string
  size?: number
  className?: string | undefined
  /** `name` overrides the tip (e.g. "Banned: Ahri"). */
  link?: { href: string; name?: string; onNavigate?: Navigate | undefined; tabIndex?: number | undefined } | undefined
}) {
  const art = (
    <Art
      src={`${ddragon()}/champion/${championId}.png`}
      fallback={name.slice(0, 2)}
      size={size}
      // Riot's square art has a baked-in frame; scaling crops it.
      imgClassName="scale-110"
      className={cn('rounded-[4px] bg-raised-2 seam', className)}
    />
  )
  return link ? (
    <IconLink size={size} name={name} {...link}>
      {art}
    </IconLink>
  ) : (
    art
  )
}

export function ProfileIcon({ iconId, size = 72, className }: { iconId: number; size?: number; className?: string }) {
  return (
    <Art
      src={`${ddragon()}/profileicon/${iconId}.png`}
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

/** `link` makes the icon open the item's stats page (ring + name tip, see `IconLink`). */
export function ItemIcon({
  itemId,
  size = 24,
  link,
}: {
  itemId: number
  size?: number
  link?: { href: string; name: string; onNavigate?: Navigate | undefined; tabIndex?: number | undefined } | undefined
}) {
  if (itemId === 0) return <span className="block rounded-[3px] bg-seam/60" style={{ width: size, height: size }} />
  const art = (
    <Art src={`${ddragon()}/item/${itemId}.png`} fallback="?" size={size} className="rounded-[3px] bg-raised-2" />
  )
  return link ? (
    <IconLink size={size} {...link}>
      {art}
    </IconLink>
  ) : (
    art
  )
}

/** The profile header splash's default vertical position (%), when the owner hasn't moved it. */
export const SPLASH_FOCUS_Y = 30

// SplashBand's side + bottom fades as a mask: what's left of a layer drawn under them.
const FADE_MASK = {
  maskImage:
    'linear-gradient(90deg, transparent 8%, rgb(0 0 0 / 0.45) 50%, rgb(0 0 0 / 0.2) 80%, transparent 98%), linear-gradient(0deg, transparent 2%, #000 60%)',
  maskComposite: 'intersect',
} as const

/**
 * Layer opacity for a texture strength (0-1). The motifs are drawn strong (~60% alpha), so a squared curve keeps the low
 * end subtle while 100% reads clearly.
 */
export const motifOpacity = (strength: number) => strength * strength

/**
 * The theme motif (`--fc-motif`) at `strength` (0-1) for a header without a splash, faded like SplashBand's art so
 * it never runs hard into the edges. Decorative; the parent must be `relative isolate`.
 */
export function MotifLayer({ strength }: { strength: number }) {
  if (!strength) return null
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10 bg-(image:--fc-motif) bg-size-(--fc-motif-size)"
      style={{ ...FADE_MASK, opacity: motifOpacity(strength) }}
    />
  )
}

/**
 * A champion's splash behind a page header (champion page, profile), faded into the ground so text on it keeps its
 * contrast. `motif` (0-1) draws the theme motif between the art and the fades, so it fades exactly like the art.
 * Decorative: hidden from assistive tech; fades in once loaded; if the CDN fails only the motif stays. The parent
 * must be `relative isolate`.
 */
export function SplashBand({
  championId,
  skinNum = 0,
  position = '50% 22%',
  duotone = false,
  motif = 0,
}: {
  championId: string
  /** A skin with its own splash (chromas use their parent's); 0 = the default skin. */
  skinNum?: number | undefined
  position?: string
  /** Squad hero: an accent-tinted wash over the splash instead of the plain ground fade. */
  duotone?: boolean | undefined
  /** Theme motif strength, 0-1; 0 = none. */
  motif?: number | undefined
}) {
  // Load state belongs to one splash: a new champion/skin starts loading (and fading in) again.
  const art = `${championId}_${skinNum}`
  const [load, setLoad] = useState({ art, state: 'loading' as 'loading' | 'ready' | 'failed' })
  const state = load.art === art ? load.state : 'loading'
  const setState = (next: 'ready' | 'failed') => setLoad({ art, state: next })
  if (state === 'failed') return <MotifLayer strength={motif} />
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <img
        // Keyed so a new champion starts its fade from zero.
        key={art}
        src={artSrc.splash(championId, skinNum)}
        alt=""
        decoding="async"
        // The server-rendered image can finish before hydration, when React would miss its load event.
        ref={(img) => {
          if (img?.complete && img.naturalWidth && state !== 'ready') setState('ready')
        }}
        onLoad={() => setState('ready')}
        onError={() => setState('failed')}
        style={{ objectPosition: position }}
        className={cn(
          'size-full object-cover transition-opacity duration-700 ease-out-expo',
          duotone && 'saturate-75 contrast-[1.06]',
          state !== 'ready' ? 'opacity-0' : duotone ? 'opacity-[0.58]' : 'opacity-55',
        )}
      />
      {motif > 0 && (
        <div
          className="absolute inset-0 bg-(image:--fc-motif) bg-size-(--fc-motif-size)"
          style={{ opacity: motifOpacity(motif) }}
        />
      )}
      {duotone ? (
        <div className="absolute inset-0 bg-[linear-gradient(125deg,color-mix(in_oklab,var(--color-accent)_26%,var(--color-ground))_0%,color-mix(in_oklab,var(--color-ground)_58%,transparent)_52%,color-mix(in_oklab,var(--color-accent)_18%,var(--color-ground))_100%),linear-gradient(0deg,var(--color-ground)_4%,transparent_65%)]" />
      ) : (
        <div className="absolute inset-0 bg-[linear-gradient(90deg,var(--color-ground)_8%,color-mix(in_oklab,var(--color-ground)_55%,transparent)_50%,color-mix(in_oklab,var(--color-ground)_80%,transparent)_80%,var(--color-ground)_98%),linear-gradient(0deg,var(--color-ground)_2%,transparent_60%)]" />
      )}
    </div>
  )
}
