import type { Account, AccountRef, RiotId } from '@towerdive/shared'
import { ChevronDown, LogIn, Menu, Search, Settings, Star, User } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { Fragment, useEffect, useState } from 'react'
import { ChampSelectBanner } from '../client/import-ui.tsx'
import {
  AccountLcuBadge,
  LcuClientSection,
  LcuStatusButton,
  NameOverPhase,
  useDesktopNav,
} from '../client/lcu-status.tsx'
import { LiveGameBanner } from '../client/live-banner.tsx'
import { Wordmark } from '../components/brand.tsx'
import { Button } from '../components/button.tsx'
import { ProfileIcon } from '../components/riot-art.tsx'
import { liveHref, useMyAccount } from '../lib/my-account.ts'
import { cn } from '../lib/utils.ts'
import { SearchOverlay } from '../search/search-overlay.tsx'
import { useSearchShortcut } from '../search/shortcut.ts'
import { AppLink, type Navigate } from '../tiers/parts.tsx'

/** Site sections (docs/SPEC.md "Site structure"). Sections without an `href` don't exist yet and say so. */
export const SECTION_GROUPS = [
  [
    { id: 'champions', label: 'Champions', href: null },
    { id: 'tiers', label: 'Tier list', href: '/tier-list' },
  ],
  [
    { id: 'runes', label: 'Runes', href: '/runes' },
    { id: 'items', label: 'Items', href: '/items' },
  ],
  [{ id: 'live', label: 'Live game', href: null }],
] as const
export type Section = (typeof SECTION_GROUPS)[number][number]['id']
type SectionLink = { id: Section; label: string; href: string | null }

/** The section links, with Live game pointing at your own game; it's left out while towerdive doesn't know who you are. */
export function useSectionGroups(): SectionLink[][] {
  const me = useMyAccount()
  return SECTION_GROUPS.map((g) =>
    g.flatMap((s): SectionLink[] =>
      s.id !== 'live' ? [s] : me ? [{ ...s, href: liveHref(me.platform, me.riotId) }] : [],
    ),
  ).filter((g) => g.length > 0)
}

const menuContent = 'z-50 min-w-60 rounded-fc bg-raised p-1 seam data-[state=open]:animate-[fc-fade-in_150ms_ease-out]'
const menuItem =
  'flex cursor-pointer items-center gap-3 rounded-[4px] px-3 py-2 text-fg outline-none data-[disabled]:cursor-default data-[disabled]:text-fg-faint data-[highlighted]:bg-seam [&_svg]:size-4 [&_svg]:text-fg-faint'
const menuLabel = 'px-3 pt-2 pb-1 label-caps text-11 text-fg-faint'

/** True once the page has scrolled off the top: the navbar turns frosted so content reads as passing under it. */
function useScrolled() {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 4)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])
  return scrolled
}

/** Global navbar: always on top of every page. Sections, universal search (Ctrl K palette, full-screen on a phone), account. */
export function TopNav({
  account,
  onOpenProfile,
  current,
  onNavigate,
}: {
  account?: Account | null | undefined
  onOpenProfile?: ((id: RiotId) => void) | undefined
  /** The section this page belongs to. */
  current?: Section | undefined
  /** Routes section links in-app; without it they are plain links. */
  onNavigate?: Navigate | undefined
}) {
  const [searching, setSearching] = useState(false)
  const groups = useSectionGroups()
  useSearchShortcut(() => setSearching(true))
  const scrolled = useScrolled()
  return (
    <header
      className={cn(
        'sticky top-0 z-20 seam-b transition-[background-color] duration-300 ease-out-expo',
        scrolled ? 'bg-ground/72 backdrop-blur-[14px] backdrop-saturate-150' : 'bg-ground',
      )}
      // Region themes paint their gradient band here (none in the default theme); scrolled, it turns frosted.
      style={scrolled ? undefined : { backgroundImage: 'var(--fc-band)' }}
    >
      <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-3 px-4 md:gap-6 md:px-10">
        <Wordmark />
        <nav aria-label="Sections" className="flex items-center gap-1 max-lg:hidden">
          {groups.map((group, gi) => (
            <Fragment key={group[0]?.id ?? gi}>
              {gi > 0 && <span aria-hidden="true" className="mx-1.5 h-4 w-(--seam) bg-seam-strong" />}
              {group.map((s) =>
                s.href ? (
                  <AppLink
                    key={s.id}
                    href={s.href}
                    onNavigate={onNavigate}
                    aria-current={current === s.id ? 'page' : undefined}
                    className={cn(
                      'flex items-center border-b-2 px-3 pt-2 pb-1.5 whitespace-nowrap label-caps text-13 transition-colors duration-150 hover:text-fg',
                      current === s.id ? 'border-accent text-fg' : 'border-transparent text-fg-faint',
                    )}
                  >
                    {s.label}
                  </AppLink>
                ) : (
                  <span
                    key={s.id}
                    className="flex cursor-default items-center gap-1.5 px-3 py-2 whitespace-nowrap label-caps text-13 text-fg-faint"
                  >
                    {s.label}
                    <span className="rounded-[3px] bg-seam px-1 text-11 leading-[15px] text-fg-sub">Soon</span>
                  </span>
                ),
              )}
            </Fragment>
          ))}
        </nav>
        <button
          type="button"
          aria-haspopup="dialog"
          aria-keyshortcuts="Control+K /"
          onClick={() => setSearching(true)}
          className="ml-auto flex h-9 w-[300px] min-w-[150px] shrink cursor-pointer items-center gap-2 rounded-fc bg-raised px-2.5 text-14 text-fg-faint seam hover:border-seam-strong max-md:hidden"
        >
          <Search aria-hidden="true" className="size-4" />
          Search…
          <kbd className="ml-auto rounded-[4px] px-1.5 text-12 leading-5 font-semibold whitespace-nowrap seam border-seam-strong">
            Ctrl K
          </kbd>
        </button>
        <button
          type="button"
          aria-label="Search"
          aria-haspopup="dialog"
          onClick={() => setSearching(true)}
          className="ml-auto grid size-11 shrink-0 cursor-pointer place-items-center rounded-fc text-fg-sub seam hover:border-seam-strong hover:text-fg md:hidden"
        >
          <Search aria-hidden="true" className="size-5" />
        </button>
        {searching && <SearchOverlay onClose={() => setSearching(false)} />}
        <AccountMenu account={account} onOpenProfile={onOpenProfile} onNavigate={onNavigate} />
        <SectionsMenu current={current} onNavigate={onNavigate} />
      </div>
      <ChampSelectBanner />
      <LiveGameBanner current={current} onNavigate={onNavigate} />
    </header>
  )
}

function AccountMenu({
  account,
  onOpenProfile,
  onNavigate,
}: {
  account?: Account | null | undefined
  onOpenProfile?: ((id: RiotId) => void) | undefined
  onNavigate?: Navigate | undefined
}) {
  const desktop = useDesktopNav()
  if (!account) {
    return (
      <>
        {desktop && <LcuStatusButton {...desktop} />}
        {/* Signed out there's no account menu, so Settings gets its own button. */}
        <AppLink
          href="/settings"
          onNavigate={onNavigate}
          aria-label="Settings"
          title="Settings"
          className="grid size-11 shrink-0 place-items-center rounded-fc text-fg-sub seam hover:border-seam-strong hover:text-fg md:size-9"
        >
          <Settings aria-hidden="true" className="size-4" />
        </AppLink>
        <Button variant="outline" size="sm" disabled title="Sign-in is coming soon">
          <LogIn aria-hidden="true" />
          <span className="max-sm:sr-only">Sign in</span>
        </Button>
      </>
    )
  }
  const open = (ref: AccountRef) => onOpenProfile?.(ref.riotId)
  return (
    <DropdownMenu.Root {...(desktop && { open: desktop.nav.menuOpen, onOpenChange: desktop.nav.setMenuOpen })}>
      <DropdownMenu.Trigger
        aria-label={`Account: ${account.displayName}${desktop ? `. League client: ${desktop.view.phaseText}` : ''}`}
        className={cn(
          'group flex items-center gap-2 rounded-fc pr-2 pl-1 text-fg-sub hover:bg-raised data-[state=open]:bg-raised',
          desktop ? 'h-11' : 'h-10',
        )}
      >
        <span className="relative inline-flex">
          {account.linked ? (
            <ProfileIcon iconId={account.linked.profileIconId} size={30} className="rounded-full!" />
          ) : (
            <User className="size-5" aria-hidden="true" />
          )}
          {desktop && <AccountLcuBadge view={desktop.view} />}
        </span>
        {desktop ? (
          <NameOverPhase name={account.displayName} phase={desktop.view.phaseText} />
        ) : (
          <span className="max-w-32 truncate text-13 max-md:hidden">{account.displayName}</span>
        )}
        <ChevronDown className="size-4 max-md:hidden" aria-hidden="true" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className={cn(menuContent, desktop && 'w-[300px] max-w-[calc(100vw-16px)]')}
        >
          {desktop && (
            <>
              <LcuClientSection {...desktop} />
              <DropdownMenu.Separator className="my-1 seam-t" />
            </>
          )}
          {account.linked && (
            <DropdownMenu.Item className={menuItem} onSelect={() => account.linked && open(account.linked)}>
              <ProfileIcon iconId={account.linked.profileIconId} size={24} className="rounded-full!" />
              <span className="min-w-0">
                <span className="block text-13 font-semibold">My profile</span>
                {/* The client section above already shows the Riot ID once League reports it. */}
                {!desktop?.view.account && (
                  <span className="block truncate text-12 text-fg-faint">
                    {account.linked.riotId.gameName}#{account.linked.riotId.tagLine}
                  </span>
                )}
              </span>
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Separator className="my-1 seam-t" />
          <DropdownMenu.Label className={menuLabel}>Favourites</DropdownMenu.Label>
          {account.favourites.length === 0 ? (
            <p className="px-3 pb-2 text-12 text-fg-faint">Star a profile to pin it here.</p>
          ) : (
            account.favourites.map((f) => (
              <DropdownMenu.Item
                key={`${f.riotId.gameName}#${f.riotId.tagLine}`}
                className={menuItem}
                onSelect={() => open(f)}
              >
                <ProfileIcon iconId={f.profileIconId} size={24} className="rounded-full!" />
                <span className="truncate text-13">
                  {f.riotId.gameName}
                  <span className="text-fg-faint">#{f.riotId.tagLine}</span>
                </span>
              </DropdownMenu.Item>
            ))
          )}
          <DropdownMenu.Separator className="my-1 seam-t" />
          <DropdownMenu.Item
            className={menuItem}
            onSelect={() => (onNavigate ? onNavigate('/settings') : window.location.assign('/settings'))}
          >
            <Settings aria-hidden="true" />
            Settings
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

/** Below lg the section links fold into a menu. */
function SectionsMenu({ current, onNavigate }: { current?: Section | undefined; onNavigate?: Navigate | undefined }) {
  const groups = useSectionGroups()
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        aria-label="Sections"
        className="grid size-10 shrink-0 place-items-center rounded-fc text-fg-sub hover:bg-raised data-[state=open]:bg-raised lg:hidden"
      >
        <Menu className="size-5" aria-hidden="true" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className={menuContent}>
          {groups.map((group, gi) => (
            <Fragment key={group[0]?.id ?? gi}>
              {gi > 0 && <DropdownMenu.Separator className="my-1 seam-t" />}
              {group.map((s) =>
                s.href ? (
                  <DropdownMenu.Item key={s.id} asChild className={cn(menuItem, current === s.id && 'text-accent')}>
                    <AppLink href={s.href} onNavigate={onNavigate} aria-current={current === s.id ? 'page' : undefined}>
                      {s.label}
                    </AppLink>
                  </DropdownMenu.Item>
                ) : (
                  <DropdownMenu.Item key={s.id} disabled className={menuItem}>
                    {s.label}
                    <span className="ml-auto label-caps text-11">Soon</span>
                  </DropdownMenu.Item>
                ),
              )}
            </Fragment>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

export function FavouriteButton({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <Button variant="outline" size="sm" aria-pressed={on} onClick={onToggle}>
      <Star aria-hidden="true" className={cn(on && 'fill-warn text-warn')} />
      {on ? 'Favourited' : 'Favourite'}
    </Button>
  )
}
