import type { Favourite, SearchIndexEntry, SignInsMode } from '@towerdive/shared'
import { Download, Star, User, X } from 'lucide-react'
import { Fragment, useRef, useState, useSyncExternalStore } from 'react'
import { type AccountState, favouriteKey, signInUnavailable, useAccount } from '../account/account-context.tsx'
import { PlayerIcon, profileHref } from '../account/avatar.tsx'
import { DOWNLOAD_URL, DownloadAppButton } from '../account/download-app.tsx'
import { useDesktopNav } from '../client/lcu-status.tsx'
import { HomeTitleOverlay, useDesktopWindow } from '../client/window-chrome.tsx'
import { TowerMark } from '../components/brand.tsx'
import { Button } from '../components/button.tsx'
import { SiteBannerSlot, useSiteConfig } from '../components/site-banner.tsx'
import { rankName } from '../lib/format.ts'
import { useMyAccount } from '../lib/my-account.ts'
import { cn } from '../lib/utils.ts'
import { type AccountPlace, AccountSkeleton, SignedInMenu, SignInMenu, useSectionGroups } from '../profile/nav.tsx'
import { useSearchEnv } from '../search/env.tsx'
import { SearchOverlay } from '../search/search-overlay.tsx'
import { useSearchShortcut } from '../search/shortcut.ts'
import { type SearchHandle, UniversalSearch } from '../search/universal-search.tsx'
import { DISCLAIMER } from '../stats/parts.tsx'
import { AppLink } from '../tiers/parts.tsx'

const TRY = ['Ahri', 'Infinity Edge', 'Name#EUW']
const isPhone = () => window.matchMedia('(max-width: 767px)').matches

/**
 * Home (`/`): a navbar-free landing page. A random champion's splash (random skin) under a crust gradient (the one place DESIGN.md
 * allows art behind a page; picked in the route loader so server and client render the same one), the wordmark, Try
 * chips, the universal search and the section links. On a phone, focusing the box opens the full-screen search.
 */
export function HomePage({
  splash,
  index,
}: {
  splash: { id: string; skin: number } | null
  index: SearchIndexEntry[]
}) {
  const env = useSearchEnv()
  const desktopWin = useDesktopWindow()
  const groups = useSectionGroups()
  const { state, account } = useAccount()
  const entry = homeEntry(state, useSiteConfig()?.signIns)
  // The ghost "You" card opens the same Sign in menu as the corner / title-bar button.
  const [signInOpen, setSignInOpen] = useState(false)
  const accountControl = entry !== 'hidden' && (
    <HomeAccount place={desktopWin ? 'titlebar' : 'home'} open={signInOpen} onOpenChange={setSignInOpen} />
  )
  const search = useRef<SearchHandle>(null)
  const anchor = useRef<HTMLDivElement>(null)
  const [overlay, setOverlay] = useState<{ q: string } | null>(null)
  // A skin splash that fails falls back to the default splash once, then to the plain ground.
  const [skin, setSkin] = useState<number | null>(splash?.skin ?? null)
  useSearchShortcut(() => search.current?.focus())

  const fill = (q: string) => (isPhone() ? setOverlay({ q }) : search.current?.fill(q))

  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-hidden">
      <HomeTitleOverlay account={accountControl || undefined} />
      {/* Home has no navbar; the announcement strip still tops the page (clearing the 38px desktop overlay when present). */}
      {desktopWin ? (
        <div className="relative z-10 pt-[38px] empty:hidden">
          <SiteBannerSlot />
        </div>
      ) : (
        <SiteBannerSlot />
      )}
      {splash && skin !== null && (
        <img
          src={`https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${splash.id}_${skin}.jpg`}
          alt=""
          width={1215}
          height={717}
          fetchPriority="high"
          decoding="async"
          onError={() => setSkin((s) => (s ? 0 : null))}
          className="absolute inset-0 -z-20 size-full object-cover object-top"
        />
      )}
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,color-mix(in_srgb,var(--color-ground)_70%,transparent),var(--color-ground)_78%)]"
      />
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-10 md:px-10">
        {/* On load the mark dives in (the error screen's fc-dive), then the name and the rest fade up (approved mock 2026-12-14). */}
        <h1 className="flex items-center gap-2.5 font-label text-52 leading-[0.95] font-bold tracking-[-0.01em] text-fg md:gap-3.5 md:text-72">
          <TowerMark className="h-[60px] w-[43px] animate-[fc-dive_700ms_cubic-bezier(.3,1.4,.5,1)_both] md:h-[82px] md:w-[58px]" />
          <span className="animate-[fc-up_420ms_var(--ease-out-expo)_380ms_backwards]">
            tower<span className="text-accent">dive</span>
          </span>
        </h1>
        <div
          ref={anchor}
          tabIndex={-1}
          className="order-2 mt-5.5 w-full max-w-[640px] animate-[fc-up_420ms_var(--ease-out-expo)_500ms_backwards] outline-none"
        >
          <UniversalSearch
            ref={search}
            variant="home"
            index={index}
            interceptFocus={() => {
              if (!isPhone()) return false
              setOverlay({ q: '' })
              return true
            }}
          />
          <FavouriteCards
            pitch={entry === 'pitch'}
            onYou={() => setSignInOpen(true)}
            onStar={() => (isPhone() ? setOverlay({ q: '' }) : search.current?.focus())}
          />
          <nav
            aria-label="Sections"
            className="mt-4.5 flex flex-wrap items-center justify-center gap-x-1 gap-y-0.5 max-sm:gap-x-3"
          >
            {groups.map((group, gi) => (
              <Fragment key={group[0]?.id ?? gi}>
                {gi > 0 && <span aria-hidden="true" className="mx-1 h-3.5 w-(--seam) bg-seam-strong max-sm:hidden" />}
                {group.map((s) =>
                  s.href ? (
                    <AppLink
                      key={s.id}
                      href={s.href}
                      onNavigate={env.navigate}
                      className="flex items-center px-2 py-1.5 label-caps text-13 text-fg-sub transition-colors duration-150 hover:text-fg"
                    >
                      {s.label}
                    </AppLink>
                  ) : (
                    <span
                      key={s.id}
                      className="flex cursor-default items-center gap-1.5 px-2 py-1.5 label-caps text-13 text-fg-sub"
                    >
                      {s.label}
                      <span className="rounded-[3px] bg-seam px-1 text-11 leading-[15px] text-fg-sub">Soon</span>
                    </span>
                  ),
                )}
              </Fragment>
            ))}
          </nav>
        </div>
        {/* After the search in the source (Tab reaches the search first, decision 12), shown above it. */}
        <p className="order-1 mt-3 flex animate-[fc-up_420ms_var(--ease-out-expo)_440ms_backwards] flex-wrap items-center justify-center gap-1.5 text-13 text-fg-sub">
          Try
          {TRY.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => fill(t)}
              className="relative cursor-pointer rounded-[4px] px-2 py-0.5 text-fg seam after:absolute after:-inset-y-2.5 after:inset-x-0 hover:border-accent"
            >
              {t}
            </button>
          ))}
        </p>
      </main>
      {/* After main in the source so Tab reaches the search first; shown top-right (decisions 1, 8, 12). */}
      {!desktopWin && (
        <div className="absolute top-[calc(1.75rem+env(safe-area-inset-top))] right-[calc(1rem+env(safe-area-inset-right))] flex items-center gap-2 md:top-8 md:right-10">
          {accountControl}
          <DownloadAppButton variant={account ? 'outline' : 'default'} />
        </div>
      )}
      <footer className="px-4 py-4 text-center text-[11px] leading-snug text-fg-faint seam-t md:px-10 md:pb-5">
        <p className="mx-auto max-w-[90ch]">{DISCLAIMER}</p>
      </footer>
      {overlay && (
        <SearchOverlay
          initialQuery={overlay.q}
          onClose={() => setOverlay(null)}
          onCloseAutoFocus={(e) => {
            // Not the input: focusing it would raise the keyboard and show the inline list, and a second tap would do nothing.
            e.preventDefault()
            anchor.current?.focus()
          }}
        />
      )}
    </div>
  )
}

/**
 * What Home shows for the account: `hidden` when nobody can sign in (api down, no providers, sign-ins closed; the
 * navbar shows a disabled button instead), `entry` (the control only: loading, signed in, or mode existing), `pitch`
 * (signed out and sign-up open: the control plus the ghost cards).
 */
export function homeEntry(state: AccountState, mode: SignInsMode | undefined): 'hidden' | 'entry' | 'pitch' {
  if (state.status !== 'out') return 'entry'
  if (signInUnavailable(state) || mode === 'closed') return 'hidden'
  return mode === 'existing' ? 'entry' : 'pitch'
}

/** The account control in Home's corner (web) or title bar (desktop): Sign in, the account menu, or its skeleton. */
function HomeAccount({
  place,
  open,
  onOpenChange,
}: {
  place: AccountPlace
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const env = useSearchEnv()
  const desktop = useDesktopNav()
  const { state } = useAccount()
  if (state.status === 'loading') return <AccountSkeleton compact={place === 'titlebar'} />
  if (state.status === 'out')
    return (
      <SignInMenu
        off={undefined}
        providers={state.providers}
        onNavigate={env.navigate}
        place={place}
        open={open}
        onOpenChange={onOpenChange}
      />
    )
  return <SignedInMenu account={state.account} desktop={desktop} onNavigate={env.navigate} place={place} />
}

const GHOSTS_KEY = 'towerdive:homeGhostsDismissed'
const readDismissed = () => {
  try {
    return localStorage.getItem(GHOSTS_KEY) === '1'
  } catch {
    return false // no storage: show them
  }
}
const subscribeStorage = (on: () => void) => {
  window.addEventListener('storage', on)
  return () => window.removeEventListener('storage', on)
}

/** The ghost cards' × state, per browser / desktop install (not synced). The server renders them shown. */
function useGhostsDismissed(): [boolean, () => void] {
  const stored = useSyncExternalStore(subscribeStorage, readDismissed, () => false)
  const [local, setLocal] = useState(false)
  return [
    stored || local,
    () => {
      setLocal(true)
      try {
        localStorage.setItem(GHOSTS_KEY, '1')
      } catch {}
    },
  ]
}

const HOME_FAVOURITES = 3

const sameAccount = (f: Favourite, me: { platform: string; riotId: { gameName: string; tagLine: string } }) =>
  f.platform === me.platform &&
  f.riotId.gameName.toLowerCase() === me.riotId.gameName.toLowerCase() &&
  f.riotId.tagLine.toLowerCase() === me.riotId.tagLine.toLowerCase()

/**
 * Decision 11 B: quick cards under the search. "You" first (when towerdive knows who you are), then favourite cards
 * (icon, Riot ID, rank + current streak). With neither: signed out, the ghost cards (`pitch`, until ×); signed in, the
 * link card; else nothing.
 */
function FavouriteCards({ pitch, onYou, onStar }: { pitch: boolean; onYou: () => void; onStar: () => void }) {
  const env = useSearchEnv()
  const { account } = useAccount()
  const me = useMyAccount()
  const desktop = useDesktopNav()
  const favs = (account?.favourites ?? []).filter((f) => !me || !sameAccount(f, me)).slice(0, HOME_FAVOURITES)
  if (!me && favs.length === 0) {
    if (account) return <LinkCard />
    return pitch ? <GhostCards onYou={onYou} onStar={onStar} /> : null
  }
  return (
    <ul
      aria-label="Quick links"
      className="relative left-1/2 mt-4 flex w-[min(720px,calc(100vw-2rem))] -translate-x-1/2 flex-wrap justify-center gap-2"
    >
      {me && (
        <li className="w-[220px] max-sm:w-full">
          <AppLink
            href={profileHref(me.platform, me.riotId)}
            onNavigate={env.navigate}
            className="flex items-center gap-2.5 rounded-fc bg-raised p-2.5 seam transition-colors duration-150 hover:border-accent"
          >
            <PlayerIcon
              iconId={desktop?.view.account?.profileIconId ?? account?.primary?.profileIconId ?? null}
              name={me.riotId.gameName}
              size={36}
            />
            <span className="min-w-0">
              <span className="block truncate font-semibold text-fg">
                {me.riotId.gameName}
                <span className="font-normal text-fg-faint">#{me.riotId.tagLine}</span>
              </span>
              <span className="block truncate text-12 text-accent">My profile ›</span>
            </span>
          </AppLink>
        </li>
      )}
      {favs.map((f) => (
        <li key={favouriteKey(f)} className="w-[220px] max-sm:w-full">
          <AppLink
            href={profileHref(f.platform, f.riotId)}
            onNavigate={env.navigate}
            className="flex items-center gap-2.5 rounded-fc bg-raised p-2.5 seam transition-colors duration-150 hover:border-accent"
          >
            <PlayerIcon iconId={f.profileIconId} name={f.riotId.gameName} size={36} />
            <span className="min-w-0">
              <span className="block truncate font-semibold text-fg">
                {f.riotId.gameName}
                <span className="font-normal text-fg-faint">#{f.riotId.tagLine}</span>
              </span>
              <span className="block truncate text-12 text-fg-faint">
                {f.rank ? rankName(f.rank) : 'Unranked'}
                <StreakText f={f} />
              </span>
            </span>
          </AppLink>
        </li>
      ))}
    </ul>
  )
}

/** "● 4W" in win blue / "◆ 2L" in loss pink: shape + text, never colour alone. */
function StreakText({ f }: { f: Favourite }) {
  if (!f.streak) return null
  const win = f.streak.result === 'WIN'
  return (
    <>
      {' · '}
      <span className={cn(win ? 'text-win' : 'text-loss')}>
        <span aria-hidden="true">{win ? '●' : '◆'}</span> {f.streak.count}
        {win ? 'W' : 'L'}
        <span className="sr-only"> streak</span>
      </span>
    </>
  )
}

const ghostCard =
  'flex w-full cursor-pointer items-center gap-2.5 rounded-fc border-(length:--seam) border-dashed border-seam-strong bg-transparent p-2.5 text-left transition-colors duration-150 hover:border-accent'
const ghostAvatar =
  'grid size-9 shrink-0 place-items-center rounded-full border-(length:--seam) border-dashed border-seam-strong bg-raised-2 text-fg-faint'

/**
 * Signed-out pitch (decision 4 D): dashed placeholders where your You card and favourites will go. "You" opens the
 * Sign in menu, "Star a player" goes to the search; × hides them in this browser.
 */
function GhostCards({ onYou, onStar }: { onYou: () => void; onStar: () => void }) {
  const [dismissed, dismiss] = useGhostsDismissed()
  if (dismissed) return null
  return (
    <div>
      <ul
        aria-label="After you sign in"
        className="relative left-1/2 mt-4 flex w-[min(720px,calc(100vw-2rem))] -translate-x-1/2 flex-wrap justify-center gap-2"
      >
        <li className="w-[220px] max-sm:w-full">
          <button type="button" aria-haspopup="menu" onClick={onYou} className={ghostCard}>
            <span aria-hidden="true" className={ghostAvatar}>
              <User className="size-4" />
            </span>
            <span className="min-w-0">
              <span className="block truncate font-semibold text-fg">You</span>
              <span className="block truncate text-12 text-accent">Sign in to see yourself here</span>
            </span>
          </button>
        </li>
        {[0, 1].map((i) => (
          <li key={i} className="w-[220px] max-sm:w-full">
            <button type="button" onClick={onStar} className={ghostCard}>
              <span aria-hidden="true" className={ghostAvatar}>
                <Star className="size-4" />
              </span>
              <span className="min-w-0">
                <span className="block truncate font-semibold text-fg-sub">Star a player</span>
                <span className="block truncate text-12 text-fg-faint">Pinned here after sign in</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="-mt-1 flex justify-center">
        <button
          type="button"
          aria-label="Hide these cards"
          onClick={dismiss}
          className="grid size-7 cursor-pointer place-items-center rounded-[4px] text-fg-faint transition-colors duration-150 hover:text-fg max-md:size-11"
        >
          <X aria-hidden="true" className="size-3.5" />
        </button>
      </div>
    </div>
  )
}

/** Signed in with no League account linked and nothing starred (decision 11 B): how to link, and the way there. */
function LinkCard() {
  const { surface, openLeague } = useAccount()
  return (
    <div className="mt-4 flex items-center gap-4 rounded-fc bg-raised px-4 py-3.5 seam max-sm:flex-col max-sm:items-stretch">
      <div className="min-w-0 flex-1">
        <h2 className="font-label text-[18px] leading-[1.15] font-bold tracking-[0.01em] text-fg">
          Link your League account
        </h2>
        <p className="mt-1 text-13 text-fg-sub">
          Sign in on the towerdive app with League open. Your profile, live game and record show up here.
        </p>
      </div>
      {surface === 'desktop' ? (
        <Button variant="outline" size="sm" className="shrink-0 max-md:h-11" onClick={() => openLeague?.()}>
          Open League
        </Button>
      ) : (
        <Button asChild variant="outline" size="sm" className="shrink-0 max-md:h-11">
          <a href={DOWNLOAD_URL}>
            <Download aria-hidden="true" />
            Get the app
          </a>
        </Button>
      )}
    </div>
  )
}
