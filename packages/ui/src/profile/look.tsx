// Profile customisation pieces on the header (SPEC §3.1): member badge, favourite stack, alts menu, theme chip,
// the owner's "Edit look" chip. Approved mock decisions 2, 3, 5, 6, 8, 9.
import type { ProfileAlt } from '@towerdive/shared'
import { ChevronDown, Pencil } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { useEffect, useState } from 'react'
import { PlayerIcon, profileHref, regionOf } from '../account/avatar.tsx'
import { TowerMark } from '../components/brand.tsx'
import { Button } from '../components/button.tsx'
import { ChampionIcon } from '../components/riot-art.tsx'
import { rankName } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'
import { useSearchEnv } from '../search/env.tsx'
import { isThemeId, type ThemeId, themeName } from '../themes/registry.ts'
import { AppLink, champHref, type Navigate } from '../tiers/parts.tsx'

export type ChampionOption = { id: string; name: string }

let champions: Promise<ChampionOption[]> | undefined
/** Every champion (Data Dragon id + name) from the search index, loaded once; empty until it arrives. */
export function useChampions(): ChampionOption[] {
  const env = useSearchEnv()
  const [list, setList] = useState<ChampionOption[]>([])
  useEffect(() => {
    let stop = false
    champions ??= env.loadIndex().then(
      (e) =>
        e
          .filter((x) => x.type === 'champion')
          .map((x) => ({ id: x.id, name: x.name }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      () => {
        champions = undefined
        return []
      },
    )
    champions.then((l) => !stop && setList(l))
    return () => {
      stop = true
    }
  }, [env])
  return list
}

/** "MonkeyKing" → its name once the list is in; until then the id spaced out ("Monkey King"). */
export function championName(list: ChampionOption[], id: string) {
  return list.find((c) => c.id === id)?.name ?? id.replace(/([a-z])([A-Z])/g, '$1 $2')
}

/** Decision 2 A: tower mark + "towerdive" in an accent-tint chip, right after #TAG. */
export function MemberBadge() {
  return (
    <span className="ml-2 inline-flex h-5 items-center gap-1 rounded-[3px] bg-accent/14 px-1.5 align-[8px] label-caps text-11 leading-none text-accent max-md:align-[5px]">
      <TowerMark className="h-[11px] w-[8px]" />
      towerdive
    </span>
  )
}

/**
 * Decision 3 D: three 32px icons overlapping, outer two tilted, then the names in faint text. Each opens its page.
 * The squad hero's Signature picks reuse it without the names (`labels={false}`).
 */
export function FavStack({
  ids,
  names,
  onNavigate,
  labels = true,
}: {
  ids: string[]
  names: string[]
  onNavigate?: Navigate | undefined
  labels?: boolean | undefined
}) {
  if (ids.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex pl-2.5">
        {ids.map((id, i) => (
          <span
            key={id}
            className={cn(
              '-ml-2.5 inline-flex rounded-[6px] border-2 border-ground',
              ids.length > 1 && i === 0 && '-rotate-9',
              ids.length > 2 && i === 2 && 'rotate-9',
            )}
          >
            <ChampionIcon championId={id} name={names[i] ?? id} size={32} link={{ href: champHref(id), onNavigate }} />
          </span>
        ))}
      </span>
      {labels && <span className="text-12 text-fg-faint">{names.join(', ')}</span>}
    </div>
  )
}

/** Decision 5 C: "N other accounts ▾" opens one row per listed alt (icon, Name, #tag · rank). Hidden with none. */
export function AltsMenu({ alts, onNavigate }: { alts: ProfileAlt[]; onNavigate?: Navigate | undefined }) {
  if (alts.length === 0) return null
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button size="sm" variant="outline" className="data-[state=open]:border-accent">
          {alts.length} other account{alts.length === 1 ? '' : 's'}
          <ChevronDown aria-hidden="true" />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={6}
          collisionPadding={8}
          className="z-50 max-w-[calc(100vw-16px)] min-w-60 rounded-fc bg-raised p-1 seam data-[state=open]:animate-[fc-fade-in_150ms_ease-out]"
        >
          {alts.map((a) => {
            const href = profileHref(a.platform, a.riotId)
            return (
              <DropdownMenu.Item key={href} asChild>
                <AppLink
                  href={href}
                  onNavigate={onNavigate}
                  className="flex min-h-11 cursor-pointer items-center gap-2 rounded-[4px] px-2 text-14 text-fg no-underline outline-none data-[highlighted]:bg-seam"
                >
                  <PlayerIcon iconId={a.profileIconId} name={a.riotId.gameName} size={22} />
                  <span className="min-w-0 truncate">{a.riotId.gameName}</span>
                  <span className="ml-auto shrink-0 pl-2 text-12 text-fg-faint">
                    #{a.riotId.tagLine} · {a.rank ? rankName(a.rank) : `${regionOf(a.platform)} · Unranked`}
                  </span>
                </AppLink>
              </DropdownMenu.Item>
            )
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

/** A theme's ground with its accent corner (the profile theme swatch). `data-theme` scopes the vars to it. */
export function ThemeDot({ id, className }: { id: ThemeId; className?: string }) {
  return (
    <i
      aria-hidden="true"
      data-theme={id}
      className={cn(
        'block size-3 shrink-0 rounded-[3px] border border-seam-strong bg-[linear-gradient(135deg,var(--fc-ground)_50%,var(--fc-accent)_50%)]',
        className,
      )}
    />
  )
}

/** Decision 6 A: info chip at the header's top right while a visitor sees the profile's theme. */
export function ThemeChip({ theme }: { theme: string | null }) {
  if (!isThemeId(theme)) return null
  return (
    <span className="absolute top-3.5 right-4 z-[1] inline-flex h-[26px] items-center gap-1.5 rounded-fc bg-ground/75 px-2 text-12 text-fg-sub seam max-md:top-2 max-md:right-2">
      <ThemeDot id={theme} />
      {themeName(theme)} theme
    </span>
  )
}

/** Decisions 8 D + 9 D: the owner's chip floating on the header's bottom-right; a dot until the first save. */
export function EditLookChip({ onClick, dot }: { onClick: () => void; dot: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={dot ? 'Edit look (not customised yet)' : 'Edit look'}
      className="absolute right-4 bottom-3.5 z-[1] inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-fc border border-seam-strong bg-ground/70 px-2.5 label-caps text-12 text-fg transition-colors duration-150 hover:border-accent hover:text-accent max-md:right-2 max-md:bottom-2 max-md:before:absolute max-md:before:-inset-1.5 max-md:before:content-['']"
    >
      <Pencil aria-hidden="true" className="size-3.5" />
      Edit look
      {dot && (
        <span
          aria-hidden="true"
          className="absolute -top-[3px] -right-[3px] size-[9px] rounded-full border-2 border-ground bg-accent"
        />
      )}
    </button>
  )
}
