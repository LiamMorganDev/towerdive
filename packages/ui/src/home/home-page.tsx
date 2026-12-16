import type { SearchIndexEntry, SignInsMode, Streak } from '@towerdive/shared'
import { Link2, Star, User } from 'lucide-react'
import { Fragment, type ReactNode, useRef, useState } from 'react'
import { type AccountState, favouriteKey, signInUnavailable, useAccount } from '../account/account-context.tsx'
import { PlayerIcon, profileHref } from '../account/avatar.tsx'
import { DOWNLOAD_URL, DownloadAppButton } from '../account/download-app.tsx'
import { useDesktopNav } from '../client/lcu-status.tsx'
import { AddressBar, HomeTitleOverlay, useDesktopWindow } from '../client/window-chrome.tsx'
import { TowerMark } from '../components/brand.tsx'
import { SiteBannerSlot, useSiteConfig } from '../components/site-banner.tsx'
import { ago, rankName } from '../lib/format.ts'
import { useMyAccount } from '../lib/my-account.ts'
import { cn } from '../lib/utils.ts'
import { championName, useChampions } from '../profile/look.tsx'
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
  const { state, account, surface } = useAccount()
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

  // Desktop address bar on: it sits fixed under the 38px title overlay and the page (splash too) starts below both.
  const bar = !!desktopWin?.addressBar
  return (
    <div
      className={cn(
        'relative isolate flex min-h-dvh flex-col overflow-hidden',
        bar && 'mt-[66px] min-h-[calc(100dvh-66px)]',
      )}
    >
      <HomeTitleOverlay account={accountControl || undefined} />
      <AddressBar className="fixed inset-x-0 top-[38px] z-30 bg-ground seam-b" />
      {/* Home has no navbar; the announcement strip still tops the page (clearing the 38px desktop overlay when present). */}
      {desktopWin ? (
        <div className={cn('relative z-10 empty:hidden', !bar && 'pt-[38px]')}>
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
        {surface === 'web' && (
          <p className="mx-auto mb-1 max-w-[90ch]">
            League of Legends stats and a Windows companion app. Use Google to sign in and save favourites.{' '}
            <a
              href="/privacy"
              className="whitespace-nowrap underline underline-offset-2 hover:text-fg focus-visible:outline-accent"
            >
              Privacy policy
            </a>
          </p>
        )}
        <p className="mx-auto max-w-[90ch]">{DISCLAIMER}</p>
        {surface === 'web' && (
          <a
            className="mx-auto flex size-11 items-center justify-center rounded-fc hover:text-fg focus-visible:outline-accent [&_svg]:size-[21px]"
            href="https://github.com/LiamMorganDev/towerdive"
            target="_blank"
            rel="noopener noreferrer"
          >
            <span className="sr-only">towerdive on GitHub</span>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1-.7.1-.7.1-.7 1.2 0 1.9 1.2 1.9 1.2 1 1.8 2.8 1.3 3.5 1 0-.8.4-1.3.7-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.2.5-2.3 1.3-3.1-.2-.4-.6-1.6 0-3.2 0 0 1-.3 3.4 1.2a11.5 11.5 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.6 1.6.2 2.8 0 3.2.9.8 1.3 1.9 1.3 3.2 0 4.6-2.8 5.6-5.5 5.9.5.4.9 1 .9 2.2v3.3c0 .3.1.7.8.6A12 12 0 0 0 12 .3" />
            </svg>
          </a>
        )}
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

const HOME_FAVOURITES = 3

const sameAccount = (
  f: { platform: string; riotId: { gameName: string; tagLine: string } },
  me: { platform: string; riotId: { gameName: string; tagLine: string } },
) =>
  f.platform === me.platform &&
  f.riotId.gameName.toLowerCase() === me.riotId.gameName.toLowerCase() &&
  f.riotId.tagLine.toLowerCase() === me.riotId.tagLine.toLowerCase()

const card =
  'flex w-full min-w-0 items-center gap-2.5 rounded-fc bg-raised/86 px-3 py-2.5 text-left seam transition-colors duration-150 hover:border-accent'
const ghostCard =
  'flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-fc border-(length:--seam) border-dashed border-seam-strong bg-transparent px-3 py-2.5 text-left transition-colors duration-150 hover:border-accent'
const ghostAvatar =
  'grid shrink-0 place-items-center rounded-full border-(length:--seam) border-dashed border-seam-strong text-fg-faint'
const line1 = 'block truncate font-semibold text-fg'
const line2 = 'block truncate text-12 text-fg-faint'
const go = 'shrink-0 text-13 whitespace-nowrap text-accent'

/** Sub-line pieces joined by " · "; missing ones are left out. */
const dotted = (parts: ReactNode[]) =>
  parts.filter(Boolean).map((p, i) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: fixed order, never reordered
    <Fragment key={i}>
      {i > 0 && ' · '}
      {p}
    </Fragment>
  ))

/**
 * Quick links under the search, all at the 640px search width: My profile as a full-width row (rank, streak, last
 * game), then up to 3 favourite players in one row (stacked on phones), dashed "Star a player" slots filling it. With
 * nothing to show: signed out, the pitch rows (`pitch`); signed in, the link row; else nothing.
 */
function FavouriteCards({ pitch, onYou, onStar }: { pitch: boolean; onYou: () => void; onStar: () => void }) {
  const env = useSearchEnv()
  const { account } = useAccount()
  const me = useMyAccount()
  const desktop = useDesktopNav()
  const champions = useChampions()
  const favs = (account?.favourites ?? []).filter((f) => !me || !sameAccount(f, me)).slice(0, HOME_FAVOURITES)
  if (!me && favs.length === 0) {
    if (account) return <LinkRow />
    return pitch ? <PitchRows onYou={onYou} onStar={onStar} /> : null
  }
  // Stats only for the signed-in primary (the desktop's client account may be signed out or another account).
  const stats = me && account?.primary && sameAccount(account.primary, me) ? account.primary : null
  const last = stats?.lastGame
  return (
    <ul aria-label="Quick links" className="mt-3 flex flex-col gap-2">
      {me && (
        <li>
          <AppLink href={profileHref(me.platform, me.riotId)} onNavigate={env.navigate} className={card}>
            <PlayerIcon
              iconId={desktop?.view.account?.profileIconId ?? account?.primary?.profileIconId ?? null}
              name={me.riotId.gameName}
              size={40}
            />
            <span className="min-w-0 flex-1">
              <span className={line1}>
                {me.riotId.gameName}
                <span className="text-12 font-normal text-fg-faint"> #{me.riotId.tagLine}</span>
              </span>
              {stats && (
                <span className={line2}>
                  {dotted([
                    stats.rank && rankName(stats.rank),
                    stats.rank && `${stats.rank.lp} LP`,
                    stats.streak && <StreakText streak={stats.streak} />,
                    last &&
                      `${last.result === 'WIN' ? 'Won' : 'Lost'} as ${championName(champions, last.championId)} · ${ago(last.endedAt, new Date().toISOString())}`,
                  ])}
                </span>
              )}
            </span>
            <span className={go}>My profile ›</span>
          </AppLink>
        </li>
      )}
      {account && (
        <li>
          <ul aria-label="Favourite players" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {favs.map((f) => (
              <li key={favouriteKey(f)} className="min-w-0">
                <AppLink href={profileHref(f.platform, f.riotId)} onNavigate={env.navigate} className={card}>
                  <PlayerIcon iconId={f.profileIconId} name={f.riotId.gameName} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className={line1}>
                      {f.riotId.gameName}
                      <span className="sr-only"> #{f.riotId.tagLine}</span>
                    </span>
                    <span className={line2}>
                      {dotted([f.rank ? rankName(f.rank) : 'Unranked', f.streak && <StreakText streak={f.streak} />])}
                    </span>
                  </span>
                </AppLink>
              </li>
            ))}
            {Array.from({ length: HOME_FAVOURITES - favs.length }, (_, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: interchangeable empty slots
              <li key={i} className="min-w-0">
                <button
                  type="button"
                  onClick={onStar}
                  className={cn(ghostCard, 'h-full justify-center text-13 text-fg-sub sm:min-h-14')}
                >
                  <Star aria-hidden="true" className="size-3.5" />
                  Star a player
                </button>
              </li>
            ))}
          </ul>
        </li>
      )}
    </ul>
  )
}

/** "● 4W" in win blue / "◆ 2L" in loss pink: shape + text, never colour alone. */
function StreakText({ streak }: { streak: Streak }) {
  const win = streak.result === 'WIN'
  return (
    <span className={cn(win ? 'text-win' : 'text-loss')}>
      <span aria-hidden="true">{win ? '●' : '◆'}</span> {streak.count}
      {win ? 'W' : 'L'}
      <span className="sr-only"> streak</span>
    </span>
  )
}

/**
 * Signed-out pitch (decision 11 C): a dashed You row (opens the Sign in menu) and one dashed "Star up to 3 players"
 * row (goes to the search), shaped like the signed-in rows. Always shown while signed out with sign-ups open.
 */
function PitchRows({ onYou, onStar }: { onYou: () => void; onStar: () => void }) {
  return (
    <ul aria-label="After you sign in" className="mt-3 flex flex-col gap-2">
      <li>
        <button type="button" aria-haspopup="menu" onClick={onYou} className={ghostCard}>
          <span aria-hidden="true" className={cn(ghostAvatar, 'size-10')}>
            <User className="size-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className={line1}>You</span>
            <span className={line2}>Sign in to pin your profile here</span>
          </span>
          <span className={go}>Sign in ›</span>
        </button>
      </li>
      <li>
        <button type="button" onClick={onStar} className={ghostCard}>
          <span aria-hidden="true" className={cn(ghostAvatar, 'size-8')}>
            <Star className="size-3.5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className={line1}>Star up to 3 players</span>
            <span className={line2}>They show here with rank and streak</span>
          </span>
          <span className={go}>Search ›</span>
        </button>
      </li>
    </ul>
  )
}

/** Signed in with no League account linked and nothing starred (decision 13 B): the My profile row's shape, linking up. */
function LinkRow() {
  const { surface, openLeague } = useAccount()
  const body = (
    <>
      <span aria-hidden="true" className={cn(ghostAvatar, 'size-10')}>
        <Link2 className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={line1}>Link your League account</span>
        <span className={line2}>Open the app with League running</span>
      </span>
      <span className={go}>How ›</span>
    </>
  )
  return (
    <div className="mt-3">
      {surface === 'desktop' ? (
        <button type="button" onClick={() => openLeague?.()} className={card}>
          {body}
        </button>
      ) : (
        <a href={DOWNLOAD_URL} className={card}>
          {body}
        </a>
      )}
    </div>
  )
}
