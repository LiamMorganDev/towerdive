import { type Account, type AuthProvider, FAVOURITES_CAP, type Favourite } from '@towerdive/shared'
import {
  ChevronDown,
  ChevronRight,
  Download,
  LogIn,
  LogOut,
  Menu,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Star,
  User,
} from 'lucide-react'
import { DropdownMenu, Popover } from 'radix-ui'
import { Fragment, type RefObject, useEffect, useRef, useState } from 'react'
import { APP_URL, favouriteKey, useAccount } from '../account/account-context.tsx'
import { AccountAvatar, PlayerIcon, profileHref } from '../account/avatar.tsx'
import { DOWNLOAD_URL } from '../account/download-app.tsx'
import { markHomeSignIn } from '../account/home-sign-in.ts'
import { PROVIDER_NAME, ProviderMark } from '../account/provider-marks.tsx'
import { accountName, TriggerAvatar, useMyRank } from '../account/rank-badge.tsx'
import { ChampSelectBanner } from '../client/import-ui.tsx'
import {
  type ActProps,
  AutomationsRow,
  LcuClientSection,
  LcuStatusButton,
  NameOverPhase,
  popRow,
  updateSuffix,
  useDesktopNav,
} from '../client/lcu-status.tsx'
import { LiveGameBanner } from '../client/live-banner.tsx'
import { UpdateBanner, UpdateChip, UpdateFooterLine } from '../client/updater-ui.tsx'
import { HistoryArrows, useDesktopWindow, WindowControls } from '../client/window-chrome.tsx'
import { Wordmark } from '../components/brand.tsx'
import { Button } from '../components/button.tsx'
import { SiteBannerSlot } from '../components/site-banner.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { liveHref, useMyAccount } from '../lib/my-account.ts'
import { cn } from '../lib/utils.ts'
import { useAmIInGame } from '../live/in-game-button.tsx'
import { usePwa } from '../pwa/pwa-context.tsx'
import { SearchOverlay } from '../search/search-overlay.tsx'
import { useSearchShortcut } from '../search/shortcut.ts'
import { NavSquadsDropdown } from '../squads/nav-squads.tsx'
import { AppLink, type Navigate } from '../tiers/parts.tsx'

/** Site sections (docs/SPEC.md "Site structure"). Sections without an `href` don't exist yet and say so. */
export const SECTION_GROUPS = [
  [
    { id: 'champions', label: 'Champions', href: '/champions', desc: 'Every champion, with its tier and win rate' },
    { id: 'tiers', label: 'Tier list', href: '/tier-list', desc: 'Win, pick and ban rate per champion and role' },
  ],
  [
    { id: 'runes', label: 'Runes', href: '/runes', desc: 'Rune stats across every champion and role' },
    { id: 'items', label: 'Items', href: '/items', desc: 'Item stats across every champion and role' },
  ],
  [{ id: 'squads', label: 'Squads', href: '/squads', desc: 'Your duo or five-stack together' }],
  [{ id: 'live', label: 'Live game', href: null, desc: 'Your current game' }],
] as const
export type Section = (typeof SECTION_GROUPS)[number][number]['id']
type SectionLink = { id: Section; label: string; href: string | null; desc: string }
/** Navbar dropdown name for each multi-section group, keyed by its first section. */
const GROUP_LABEL: Partial<Record<Section, string>> = { champions: 'Champions', runes: 'Builds' }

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

/**
 * Centres the navbar search: both sides get the wider side's content width as `min-width`, capped so the search keeps
 * its own min-width (then it sits as close to centre as fits). null on a phone, where the bar is an icon.
 */
function useCentredSearch(row: RefObject<HTMLDivElement | null>): [number, number] | null {
  const [mins, setMins] = useState<[number, number] | null>(null)
  useEffect(() => {
    const el = row.current
    const [left, search, right] = el ? ([...el.children] as HTMLElement[]) : []
    if (!el || !left || !search || !right) return
    // A side's content width: its visible children's outer extent (they sit packed at one end).
    const extent = (side: HTMLElement) => {
      const rects = [...side.children].map((c) => c.getBoundingClientRect()).filter((r) => r.width > 0)
      return rects.length ? Math.max(...rects.map((r) => r.right)) - Math.min(...rects.map((r) => r.left)) : 0
    }
    const measure = () => {
      if (!search.offsetWidth) return setMins(null)
      const s = getComputedStyle(el)
      const free =
        el.clientWidth -
        Number.parseFloat(s.paddingLeft) -
        Number.parseFloat(s.paddingRight) -
        2 * Number.parseFloat(s.columnGap) -
        Number.parseFloat(getComputedStyle(search).minWidth)
      const l = extent(left)
      const r = extent(right)
      const m = Math.max(l, r)
      const next: [number, number] = [Math.min(m, free - r), Math.min(m, free - l)]
      setMins((p) => (p && p[0] === next[0] && p[1] === next[1] ? p : next))
    }
    const ro = new ResizeObserver(measure)
    for (const x of [el, ...left.children, ...right.children]) ro.observe(x)
    return () => ro.disconnect()
  }, [row])
  return mins
}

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
  current,
  onNavigate,
  adminChip,
}: {
  /** Shows the "Admin" chip before the account menu (the /admin screens). */
  adminChip?: boolean | undefined
  /** The section this page belongs to. */
  current?: Section | undefined
  /** Routes section links in-app; without it they are plain links. */
  onNavigate?: Navigate | undefined
}) {
  const [searching, setSearching] = useState(false)
  const groups = useSectionGroups()
  useSearchShortcut(() => setSearching(true))
  const scrolled = useScrolled()
  // The logo goes home on the web; in the app it goes to your own profile (home when nobody is known yet,
  // or when you're already on it). `desktop` is only true in the client-only Tauri app, so `window` is safe.
  const desktop = useDesktopNav()
  const desktopWin = useDesktopWindow()
  const me = useMyAccount()
  const inGame = useAmIInGame()
  const myProfile = desktop && me ? profileHref(me.platform, me.riotId) : null
  const here = myProfile ? decodeURIComponent(window.location.pathname).toLowerCase() : ''
  const mine = myProfile && decodeURIComponent(myProfile).toLowerCase()
  const onMyProfile = !!mine && (here === mine || here.startsWith(`${mine}/`))
  const logoHref = myProfile && !onMyProfile ? myProfile : '/'
  const drag = desktopWin ? { 'data-tauri-drag-region': '' } : undefined
  const row = useRef<HTMLDivElement>(null)
  const sideMins = useCentredSearch(row)
  return (
    <>
      <header
        {...drag}
        className={cn(
          'sticky top-0 z-20 pt-[env(safe-area-inset-top)] seam-b transition-[background-color] duration-300 ease-out-expo',
          desktopWin && 'select-none',
          scrolled ? 'bg-ground/72 backdrop-blur-[14px] backdrop-saturate-150' : 'bg-ground',
        )}
        // Region themes paint their gradient band here (Tower Dusk + 16 region themes); scrolled, it turns frosted.
        style={scrolled ? undefined : { backgroundImage: 'var(--fc-band)' }}
      >
        <div
          ref={row}
          {...drag}
          className={cn(
            'flex h-14 items-center gap-3',
            desktopWin
              ? 'w-full pr-2.5 pl-4 max-sm:gap-1.5 max-sm:px-2 md:gap-4 md:pl-5'
              : 'mx-auto max-w-[1440px] px-4 md:gap-6 md:px-10',
          )}
        >
          {/* Equal sides keep the search centred in the bar (it shrinks first when space runs out). */}
          <div
            {...drag}
            className="flex flex-1 basis-0 items-center gap-[inherit]"
            style={sideMins ? { minWidth: sideMins[0] } : undefined}
          >
            <AppLink href={logoHref} onNavigate={onNavigate} className="rounded-fc">
              <Wordmark />
            </AppLink>
            {desktopWin && (
              <>
                <span aria-hidden="true" className="h-3.5 w-(--seam) shrink-0 bg-seam-strong/75 max-sm:hidden" />
                <HistoryArrows className="max-sm:hidden" />
              </>
            )}
            <nav {...drag} aria-label="Sections" className="flex items-center gap-1 max-lg:hidden">
              {groups.map((group, gi) => (
                <Fragment key={group[0]?.id ?? gi}>
                  {/* Champions, Builds and Squads sit side by side; a rule sets off Live game. */}
                  {gi > 0 && group[0]?.id === 'live' && (
                    <span aria-hidden="true" className="mx-1.5 h-4 w-(--seam) bg-seam-strong" />
                  )}
                  {group.length > 1 && group[0] ? (
                    <SectionDropdown
                      label={GROUP_LABEL[group[0].id] ?? group[0].label}
                      group={group}
                      current={current}
                      onNavigate={onNavigate}
                    />
                  ) : (
                    group.map((s) =>
                      s.id === 'squads' ? (
                        <NavSquadsDropdown key={s.id} active={current === 'squads'} onNavigate={onNavigate} />
                      ) : s.href ? (
                        <AppLink
                          key={s.id}
                          href={s.href}
                          onNavigate={onNavigate}
                          aria-current={current === s.id ? 'page' : undefined}
                          className={cn(
                            sectionTab,
                            current === s.id ? 'border-accent text-fg' : 'border-transparent text-fg-faint',
                          )}
                        >
                          {s.id === 'live' && inGame && (
                            <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
                          )}
                          {s.label}
                        </AppLink>
                      ) : null,
                    )
                  )}
                </Fragment>
              ))}
            </nav>
          </div>
          <button
            type="button"
            aria-haspopup="dialog"
            aria-keyshortcuts="Control+K /"
            onClick={() => setSearching(true)}
            className="mx-auto flex h-9 w-full max-w-[440px] min-w-[150px] flex-1 cursor-pointer items-center gap-2 rounded-fc bg-raised px-2.5 text-14 text-fg-faint seam hover:border-seam-strong max-md:hidden"
          >
            <Search aria-hidden="true" className="size-4 shrink-0" />
            <span className="truncate">Find players, champions, items…</span>
            <kbd className="ml-auto rounded-[4px] px-1.5 max-xl:hidden text-12 leading-5 font-semibold whitespace-nowrap seam border-seam-strong">
              Ctrl K
            </kbd>
          </button>
          <div
            {...drag}
            className="flex flex-1 basis-0 items-center justify-end gap-[inherit]"
            style={sideMins ? { minWidth: sideMins[1] } : undefined}
          >
            <button
              type="button"
              aria-label="Search"
              aria-haspopup="dialog"
              onClick={() => setSearching(true)}
              className="ml-auto grid size-11 shrink-0 cursor-pointer place-items-center rounded-fc text-fg-sub hover:bg-raised hover:text-fg md:hidden"
            >
              <Search aria-hidden="true" className="size-5" />
            </button>
            {searching && <SearchOverlay onClose={() => setSearching(false)} />}
            {/* Actions sit as one tight cluster, apart from search; a rule sets "you" off from the site's own CTA. */}
            <div className="flex shrink-0 items-center gap-1 md:gap-2">
              {!desktop && (
                <>
                  <GetAppPopover />
                  <span aria-hidden="true" className="mx-1.5 h-4 w-(--seam) bg-seam-strong max-md:hidden" />
                </>
              )}
              {adminChip && (
                <span className="shrink-0 rounded-[3px] bg-accent/13 px-1.5 py-1 text-11 leading-none font-semibold text-accent">
                  Admin
                </span>
              )}
              <AccountMenu onNavigate={onNavigate} />
              <SectionsMenu current={current} inGame={inGame} onNavigate={onNavigate} />
            </div>
            {desktopWin && (
              <>
                <span aria-hidden="true" className="h-3.5 w-(--seam) shrink-0 bg-seam-strong/75 max-sm:hidden" />
                <WindowControls />
              </>
            )}
          </div>
        </div>
        <ChampSelectBanner />
        <LiveGameBanner current={current} onNavigate={onNavigate} />
      </header>
      <SiteBannerSlot />
    </>
  )
}

const GITHUB_URL = 'https://github.com/LiamMorganDev/towerdive'

/** GitHub's mark for the menu rows (lucide has none). */
function GithubMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1-.7.1-.7.1-.7 1.2 0 1.9 1.2 1.9 1.2 1 1.8 2.8 1.3 3.5 1 0-.8.4-1.3.7-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.2.5-2.3 1.3-3.1-.2-.4-.6-1.6 0-3.2 0 0 1-.3 3.4 1.2a11.5 11.5 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.6 1.6.2 2.8 0 3.2.9.8 1.3 1.9 1.3 3.2 0 4.6-2.8 5.6-5.5 5.9.5.4.9 1 .9 2.2v3.3c0 .3.1.7.8.6A12 12 0 0 0 12 .3" />
    </svg>
  )
}

/** The source repo as a menu row; web only (the app links it from its own settings). */
function GithubItem() {
  return (
    <DropdownMenu.Item asChild className={menuItem}>
      <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
        <GithubMark />
        GitHub
      </a>
    </DropdownMenu.Item>
  )
}

/** Web CTA: a popover that says what the Windows app adds before the download. The app itself renders nothing. */
function GetAppPopover() {
  const { surface } = useAccount()
  const pwa = usePwa()
  if (surface !== 'web') return null
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button
          variant="outline"
          className="data-[state=open]:border-accent data-[state=open]:text-accent max-md:hidden"
        >
          <Download aria-hidden="true" />
          Get the app
          <ChevronDown aria-hidden="true" />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          collisionPadding={8}
          className="z-50 w-[300px] max-w-[calc(100vw-16px)] rounded-fc bg-raised p-3.5 seam data-[state=open]:animate-[fc-fade-in_150ms_ease-out]"
        >
          <p className="font-label text-17 leading-tight font-bold text-fg">towerdive for Windows</p>
          <p className="mt-1 text-13 text-fg-sub">Lighter than the overlays you know. No ads, no Overwolf.</p>
          <ul className="mt-2.5 mb-3 grid gap-1 text-13 text-fg-sub">
            {[
              'One-click rune and item import',
              'Live-game scouting in champ select',
              'Post-game debrief against your own history',
            ].map((t) => (
              <li key={t} className="flex items-center gap-2">
                <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-accent" />
                {t}
              </li>
            ))}
          </ul>
          <Button asChild className="w-full">
            <a href={DOWNLOAD_URL}>
              <Download aria-hidden="true" />
              Download for Windows
            </a>
          </Button>
          <p className="mt-2 text-12 text-fg-faint">Windows installer (.exe)</p>
          {pwa?.canInstall && (
            <div className="mt-3 pt-3 seam-t">
              <Button variant="outline" className="w-full" onClick={() => void pwa.install()}>
                <Smartphone aria-hidden="true" />
                Install web app
              </Button>
            </div>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

function AccountMenu({ onNavigate }: { onNavigate?: Navigate | undefined }) {
  const desktop = useDesktopNav()
  const { state } = useAccount()
  const go = (href: string) => (onNavigate ? onNavigate(href) : window.location.assign(href))
  if (state.status === 'loading') {
    return (
      <>
        {desktop && <LcuStatusButton {...desktop} go={go} />}
        <AccountSkeleton />
      </>
    )
  }
  if (state.status === 'out') {
    const off = state.down ? "Can't reach towerdive" : state.providers?.length === 0 ? 'Sign-in is off' : undefined
    return (
      <>
        {desktop && <LcuStatusButton {...desktop} go={go} />}
        <SignInMenu off={off} providers={state.providers} onNavigate={onNavigate} />
      </>
    )
  }
  return <SignedInMenu account={state.account} desktop={desktop} onNavigate={onNavigate} />
}

/** The account slot while the session loads: a 30px circle, plus a name bar from md (26px circle in the title bar). */
export function AccountSkeleton({ compact }: { compact?: boolean | undefined }) {
  return compact ? (
    <span aria-hidden="true" className="flex h-8 items-center px-1.5">
      <Skeleton className="size-[26px] rounded-full" />
    </span>
  ) : (
    <span aria-hidden="true" className="flex h-9 items-center gap-2 pr-2 pl-1 max-md:h-11">
      <Skeleton className="size-[30px] rounded-full" />
      <Skeleton className="h-3 w-20 max-md:hidden" />
    </span>
  )
}

/** Where an account control sits: the navbar, Home's top-right corner, or the desktop Home title bar (compact). */
export type AccountPlace = 'nav' | 'home' | 'titlebar'

const MENU_FAVOURITES = 6

/** A pick in the signed-in account menu: a `DropdownMenu.Item`, so arrow keys reach every row, link and avatar. */
function MenuAct({ onSelect, href, keepOpen, className, label, children }: ActProps) {
  return (
    <DropdownMenu.Item
      asChild={!!href}
      className={className}
      aria-label={label}
      title={label}
      onSelect={(e) => {
        if (keepOpen) e.preventDefault()
        onSelect?.()
      }}
    >
      {href ? (
        <a href={href} target="_blank" rel="noopener noreferrer">
          {children}
        </a>
      ) : (
        children
      )}
    </DropdownMenu.Item>
  )
}

/**
 * Account menu (approved mock 2026-12-13): [update banner] → League header → Last game → Automations → favourites strip → [version line] → Settings | Sign out.
 * The trigger: ringed avatar (Home sign-in mock 2026-12-13), then the name; the title bar shows the avatar only.
 */
export function SignedInMenu({
  account,
  desktop,
  onNavigate,
  place = 'nav',
}: {
  account: Account
  desktop: ReturnType<typeof useDesktopNav>
  onNavigate?: Navigate | undefined
  place?: AccountPlace | undefined
}) {
  const { signOut, surface, openLeague } = useAccount()
  const rank = useMyRank(account)
  const titlebar = place === 'titlebar'
  const go = (href: string) => (onNavigate ? onNavigate(href) : window.location.assign(href))
  // "You" = the League client's account on desktop (linked or not), else the primary linked account.
  const me = useMyAccount()
  const favs = account.favourites
  const updater = desktop?.nav.updater
  const profile = me && {
    open: () => go(profileHref(me.platform, me.riotId)),
    iconId: desktop?.view.account?.profileIconId ?? account.primary?.profileIconId ?? null,
    gameName: me.riotId.gameName,
    tagLine: me.riotId.tagLine,
  }
  // Primary League name (no #tag) beats the sign-in provider's name.
  const navName = account.primary?.riotId.gameName ?? account.displayName
  return (
    <DropdownMenu.Root {...(desktop && { open: desktop.nav.menuOpen, onOpenChange: desktop.nav.setMenuOpen })}>
      <DropdownMenu.Trigger
        aria-label={`${accountName(account, rank)}${desktop ? `. League client: ${desktop.view.phaseText}${updateSuffix(desktop.nav)}` : ''}`}
        className={cn(
          'group flex shrink-0 items-center gap-2 rounded-fc text-left text-fg-sub hover:bg-raised data-[state=open]:bg-raised',
          titlebar ? 'h-8 px-1.5' : desktop ? 'h-11 px-2' : 'h-9 px-2 max-md:h-11',
          place === 'home' && 'max-md:px-1.5',
        )}
      >
        <TriggerAvatar
          account={account}
          size={titlebar ? 26 : 30}
          desktop={desktop}
          className={place === 'home' ? 'size-[34px] md:size-[30px]' : undefined}
        />
        {titlebar ? null : desktop ? (
          <span className="ml-1 flex">
            <NameOverPhase name={navName} phase={desktop.view.phaseText} />
          </span>
        ) : (
          <span className="ml-1 max-w-32 truncate text-13 max-xl:hidden">{navName}</span>
        )}
        {updater && <UpdateChip updater={updater} />}
        {!titlebar && <ChevronDown className="size-4 max-md:hidden" aria-hidden="true" />}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          collisionPadding={8}
          className={cn(
            menuContent,
            'w-[360px] max-w-[calc(100vw-16px)] overflow-y-auto max-h-(--radix-dropdown-menu-content-available-height)',
          )}
        >
          {updater && <UpdateBanner updater={updater} Act={MenuAct} />}
          {desktop ? (
            <>
              <LcuClientSection {...desktop} Act={MenuAct} profile={profile} />
              <DropdownMenu.Separator className="my-1 seam-t" />
              <AutomationsRow nav={desktop.nav} Act={MenuAct} go={go} />
            </>
          ) : (
            profile && (
              <MenuAct onSelect={profile.open} className={popRow}>
                <PlayerIcon iconId={profile.iconId} name={profile.gameName} size={24} />
                <span className="min-w-0 flex-1">
                  <span className="block text-13 font-semibold">My profile</span>
                  <span className="block truncate text-12 text-fg-faint">
                    {profile.gameName}#{profile.tagLine}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-fg-faint" aria-hidden="true" />
              </MenuAct>
            )
          )}
          {!account.primary && (
            <>
              <div className="flex min-h-11 items-center gap-3 px-3 py-2">
                <AccountAvatar account={account} size={36} preferProvider />
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-fg">{account.displayName}</span>
                  <span className="block text-12 text-fg-faint">{signedInWith(account)}</span>
                </span>
              </div>
              <LinkCard surface={surface} openLeague={openLeague} />
            </>
          )}
          <DropdownMenu.Separator className="my-1 seam-t" />
          <DropdownMenu.Label className={cn(menuLabel, 'flex justify-between')}>
            <span>Favourites</span>
            <span>
              {favs.length}/{FAVOURITES_CAP}
            </span>
          </DropdownMenu.Label>
          {favs.length === 0 ? (
            <p className="px-3 pb-2 text-12 text-fg-faint">Star a profile to pin it here.</p>
          ) : (
            <div className="flex items-center gap-2 px-3 pt-0.5 pb-2">
              {favs.slice(0, MENU_FAVOURITES).map((f) => (
                <MenuAct
                  key={favouriteKey(f)}
                  label={`${f.riotId.gameName}#${f.riotId.tagLine}`}
                  onSelect={() => go(profileHref(f.platform, f.riotId))}
                  className="grid shrink-0 cursor-pointer place-items-center rounded-full outline-none data-[highlighted]:outline-2 data-[highlighted]:outline-offset-2 data-[highlighted]:outline-accent"
                >
                  <PlayerIcon iconId={f.profileIconId} name={f.riotId.gameName} size={32} />
                </MenuAct>
              ))}
              <MenuAct
                onSelect={() => go('/settings#settings-account')}
                label={`All favourites (${favs.length})`}
                className="ml-auto cursor-pointer rounded-[3px] px-1 text-13 text-accent outline-none hover:underline data-[highlighted]:underline"
              >
                All ›
              </MenuAct>
            </div>
          )}
          {updater && <UpdateFooterLine updater={updater} Act={MenuAct} />}
          {surface === 'web' && (
            <>
              <DropdownMenu.Separator className="my-1 seam-t" />
              <GithubItem />
              {account.isAdmin && (
                <DropdownMenu.Item className={menuItem} onSelect={() => go('/admin')}>
                  <ShieldCheck aria-hidden="true" />
                  Admin
                </DropdownMenu.Item>
              )}
            </>
          )}
          <DropdownMenu.Separator className="my-1 seam-t" />
          <div className="flex items-center gap-1 p-1">
            <MenuAct onSelect={() => go('/settings')} className={cn(popRow, 'flex-1')}>
              <Settings className="size-4 shrink-0 text-fg-faint" aria-hidden="true" />
              <span className="text-13 font-medium">Settings</span>
            </MenuAct>
            <span aria-hidden="true" className="h-[22px] w-(--seam) shrink-0 bg-seam" />
            <MenuAct onSelect={() => void signOut()} className={cn(popRow, 'flex-1 text-fg-sub')}>
              <LogOut className="size-4 shrink-0" aria-hidden="true" />
              <span className="text-13">Sign out</span>
            </MenuAct>
          </div>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

const PROVIDERS: AuthProvider[] = ['discord', 'google']

/**
 * Signed out: one "Sign in" menu with the providers, then Settings (and GitHub on the web). On Home it can be opened
 * from outside (the ghost "You" card) and the sign-in remembers it started there; the title bar gets a 28px button.
 */
export function SignInMenu({
  off,
  providers = PROVIDERS,
  onNavigate,
  place = 'nav',
  open,
  onOpenChange,
}: {
  /** Why sign-in can't start right now; the providers are disabled and it's read out. */
  off: string | undefined
  providers?: AuthProvider[] | undefined
  onNavigate?: Navigate | undefined
  place?: AccountPlace | undefined
  open?: boolean | undefined
  onOpenChange?: ((open: boolean) => void) | undefined
}) {
  const { signIn, surface } = useAccount()
  const go = (href: string) => (onNavigate ? onNavigate(href) : window.location.assign(href))
  const shown = PROVIDERS.filter((p) => providers.includes(p))
  const ctl = open === undefined ? {} : { open, onOpenChange }
  return (
    <DropdownMenu.Root {...ctl}>
      <DropdownMenu.Trigger asChild>
        {place === 'titlebar' ? (
          <Button
            variant="outline"
            size="sm"
            className="h-7 shrink-0 data-[state=open]:border-accent data-[state=open]:text-accent [&_svg]:size-3.5"
          >
            <LogIn aria-hidden="true" />
            Sign in
          </Button>
        ) : (
          <Button
            variant="outline"
            aria-label="Sign in"
            className="data-[state=open]:border-accent data-[state=open]:text-accent max-md:size-11 max-md:px-0"
          >
            <LogIn aria-hidden="true" className={cn(place === 'home' && 'max-md:hidden')} />
            {place === 'home' && <User aria-hidden="true" className="size-[18px]! md:hidden" />}
            <span className="max-md:hidden">Sign in</span>
            <ChevronDown aria-hidden="true" className="max-md:hidden" />
          </Button>
        )}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          collisionPadding={8}
          className={cn(menuContent, 'w-[260px] max-w-[calc(100vw-16px)]')}
        >
          <DropdownMenu.Label className={menuLabel}>Sign in with</DropdownMenu.Label>
          <div className="grid gap-1.5 px-2 pt-1 pb-2">
            {shown.map((p) => (
              <DropdownMenu.Item
                key={p}
                disabled={!!off}
                onSelect={() => {
                  markHomeSignIn(place !== 'nav')
                  signIn(p)
                }}
                className="flex h-9 cursor-pointer items-center justify-center gap-2 rounded-fc bg-ground text-14 font-semibold text-fg outline-none seam transition-colors duration-150 data-[disabled]:cursor-default data-[disabled]:opacity-50 data-[highlighted]:border-accent"
              >
                <ProviderMark provider={p} size={16} />
                {PROVIDER_NAME[p]}
              </DropdownMenu.Item>
            ))}
          </div>
          <p className="px-3 pb-2 text-12 text-fg-faint">{off ?? 'Sync favourites and settings across devices.'}</p>
          <DropdownMenu.Separator className="my-1 seam-t" />
          <DropdownMenu.Item className={menuItem} onSelect={() => go('/settings')}>
            <Settings aria-hidden="true" />
            Settings
          </DropdownMenu.Item>
          {surface === 'web' && <GithubItem />}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

const sectionTab =
  'flex items-center gap-1.5 border-b-2 px-3 pt-2 pb-1.5 whitespace-nowrap label-caps text-13 transition-colors duration-150 hover:text-fg'

/** A navbar section group as a dropdown (Champions: index + tier list; Builds: runes + items), each row described. */
function SectionDropdown({
  label,
  group,
  current,
  onNavigate,
}: {
  label: string
  group: SectionLink[]
  current?: Section | undefined
  onNavigate?: Navigate | undefined
}) {
  const on = group.some((s) => s.id === current)
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger
        className={cn(
          sectionTab,
          'group cursor-pointer outline-none focus-visible:text-fg data-[state=open]:text-fg',
          on ? 'border-accent text-fg' : 'border-transparent text-fg-faint',
        )}
      >
        {label}
        <ChevronDown
          aria-hidden="true"
          className="size-3.5 transition-transform duration-150 group-data-[state=open]:rotate-180"
        />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="start" sideOffset={4} className={menuContent}>
          {group.map((s) =>
            s.href ? (
              <DropdownMenu.Item key={s.id} asChild className={menuItem}>
                <AppLink href={s.href} onNavigate={onNavigate} aria-current={current === s.id ? 'page' : undefined}>
                  <span className="min-w-0">
                    <span className={cn('block text-14 font-semibold', current === s.id && 'text-accent')}>
                      {s.label}
                    </span>
                    <span className="block text-12 text-fg-faint">{s.desc}</span>
                  </span>
                </AppLink>
              </DropdownMenu.Item>
            ) : null,
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

/** "Signed in with Discord" / "Signed in with Discord and Google". */
export const signedInWith = (a: Account) =>
  `Signed in with ${a.providers.map((p) => PROVIDER_NAME[p]).join(' and ') || 'towerdive'}`

/** Decision 6 C: what linking unlocks, and how (web: get the app; desktop: open League). */
function LinkCard({ surface, openLeague }: { surface: 'web' | 'desktop'; openLeague?: (() => void) | undefined }) {
  return (
    <div className="m-1.5 rounded-fc p-2.5 seam">
      <div className="mb-1 font-semibold text-fg">Link your League account</div>
      <ul className="mb-2 grid gap-1.5 text-13 text-fg-sub">
        {['Your record on tier lists and matchups', 'Home opens your profile', 'Search shows you first'].map((t) => (
          <li key={t} className="flex gap-1.5">
            <Star aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 fill-warn text-warn" />
            {t}
          </li>
        ))}
      </ul>
      {surface === 'desktop' ? (
        <DropdownMenu.Item asChild onSelect={() => openLeague?.()}>
          <Button variant="outline" size="sm" className="max-md:h-11">
            Open League
          </Button>
        </DropdownMenu.Item>
      ) : (
        <DropdownMenu.Item asChild>
          <Button asChild variant="outline" size="sm" className="max-md:h-11">
            <a href={APP_URL} target="_blank" rel="noreferrer">
              Get the towerdive app ↗
            </a>
          </Button>
        </DropdownMenu.Item>
      )}
    </div>
  )
}

/** Below lg the section links fold into a menu. */
function SectionsMenu({
  current,
  inGame,
  onNavigate,
}: {
  current?: Section | undefined
  inGame: boolean
  onNavigate?: Navigate | undefined
}) {
  const groups = useSectionGroups()
  const pwa = usePwa()
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        aria-label="Sections"
        className="grid size-11 shrink-0 place-items-center rounded-fc text-fg-sub hover:bg-raised data-[state=open]:bg-raised md:size-9 lg:hidden"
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
                      {s.id === 'live' && inGame && (
                        <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
                      )}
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
          {pwa?.canInstall && (
            <>
              <DropdownMenu.Separator className="my-1 seam-t" />
              <DropdownMenu.Item className={menuItem} onSelect={() => void pwa.install()}>
                <Smartphone aria-hidden="true" />
                Install app
              </DropdownMenu.Item>
            </>
          )}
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
