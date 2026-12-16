import { createContext, useContext, useEffect, useState } from 'react'
import { runeHref } from '../lib/slug.ts'
import { cn } from '../lib/utils.ts'
import type { Navigate } from '../tiers/parts.tsx'
import { Icon } from './icon.tsx'
import { IconLink } from './icon-link.tsx'

const DD = 'https://ddragon.leagueoflegends.com/cdn'

/** Spell and rune names/art (Data Dragon, from `@towerdive/client` `getLiveArt`). */
export type KitArt = {
  version: string
  spells: Record<number, { name: string; image: string }>
  /** Keystones and trees: id → name + Data Dragon `img/` path. */
  runes: Record<number, { name: string; icon: string }>
}

/** How the app loads `KitArt`; the web and desktop roots provide it. Without it, history rows draw no spells/runes. */
export const KitArtSource = createContext<(() => Promise<KitArt>) | null>(null)

let cached: Promise<KitArt> | null = null

/** The art, loaded once per page on first use after mount (never in server HTML, so hydration matches); null until then. */
export function useKitArt(): KitArt | null {
  const load = useContext(KitArtSource)
  const [art, setArt] = useState<KitArt | null>(null)
  useEffect(() => {
    if (!load) return
    let live = true
    cached ??= load()
    cached.then(
      (a) => live && setArt(a),
      () => {
        cached = null
      },
    )
    return () => {
      live = false
    }
  }, [load])
  return art
}

/**
 * Summoner spells column + keystone / secondary tree column (op.gg's cluster): live page, match history, scoreboard.
 * Unloaded art keeps the slots as blanks so rows don't shift.
 */
export function SpellsRunes({
  spells,
  keystone,
  subStyle,
  art,
  size = 16,
  className,
  onNavigate,
  tabIndex,
}: {
  spells: readonly [number, number]
  keystone: number | null
  subStyle: number | null
  art: KitArt | null
  size?: number
  className?: string | undefined
  onNavigate?: Navigate | undefined
  tabIndex?: number | undefined
}) {
  const blank = (round: boolean) => (
    <span className={cn('bg-seam', round ? 'rounded-full' : 'rounded-[3px]')} style={{ width: size, height: size }} />
  )
  const spell = (id: number) => {
    if (!art) return blank(false)
    const s = art.spells[id]
    return <Icon src={`${DD}/${art.version}/img/spell/${s?.image}`} name={s?.name ?? `Spell ${id}`} size={size} />
  }
  // `link`: keystones have a rune page; the secondary tree doesn't.
  const rune = (id: number | null, link?: boolean) => {
    const r = id === null ? undefined : art?.runes[id]
    if (!r || id === null) return blank(true)
    const icon = <Icon src={`${DD}/img/${r.icon}`} name={r.name} size={size} round title={!link} decorative={link} />
    return link ? (
      <IconLink
        href={runeHref(id, r.name)}
        name={r.name}
        size={size}
        onNavigate={onNavigate}
        tabIndex={tabIndex}
        className="rounded-full"
      >
        {icon}
      </IconLink>
    ) : (
      icon
    )
  }
  return (
    <span className={cn('flex shrink-0 items-center gap-1', className)}>
      <span className="grid gap-0.5">
        {spell(spells[0])}
        {spell(spells[1])}
      </span>
      <span className="grid gap-0.5">
        {rune(keystone, true)}
        {rune(subStyle)}
      </span>
    </span>
  )
}
