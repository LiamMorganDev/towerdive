import type { Favourite, SearchIndexEntry } from '@towerdive/shared'
import { Fragment, useRef, useState } from 'react'
import { favouriteKey, useAccount } from '../account/account-context.tsx'
import { PlayerIcon, profileHref } from '../account/avatar.tsx'
import { DownloadAppButton } from '../account/download-app.tsx'
import { useDesktopNav } from '../client/lcu-status.tsx'
import { VersionPill } from '../client/updater-ui.tsx'
import { HomeTitleOverlay, useDesktopWindow } from '../client/window-chrome.tsx'
import { SiteBannerSlot } from '../components/site-banner.tsx'
import { rankName } from '../lib/format.ts'
import { useMyAccount } from '../lib/my-account.ts'
import { cn } from '../lib/utils.ts'
import { useSectionGroups } from '../profile/nav.tsx'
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
  const desktop = useDesktopNav()
  const desktopWin = useDesktopWindow()
  const groups = useSectionGroups()
  const search = useRef<SearchHandle>(null)
  const anchor = useRef<HTMLDivElement>(null)
  const [overlay, setOverlay] = useState<{ q: string } | null>(null)
  // A skin splash that fails falls back to the default splash once, then to the plain ground.
  const [skin, setSkin] = useState<number | null>(splash?.skin ?? null)
  useSearchShortcut(() => search.current?.focus())

  const fill = (q: string) => (isPhone() ? setOverlay({ q }) : search.current?.fill(q))

  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-hidden">
      <HomeTitleOverlay />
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
      <DownloadAppButton className="absolute top-[calc(1rem+env(safe-area-inset-top))] right-[calc(1rem+env(safe-area-inset-right))] md:top-5 md:right-10" />
      {/* Desktop-only: sits below the 38px title overlay. */}
      {desktop?.nav.updater && (
        <VersionPill
          updater={desktop.nav.updater}
          className="absolute top-[46px] right-4 z-10 md:top-[50px] md:right-10"
        />
      )}
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-10 md:px-10">
        <h1 className="font-label text-52 leading-[0.95] font-bold tracking-[-0.01em] text-accent md:text-72">
          towerdive
        </h1>
        <p className="mt-3 flex flex-wrap items-center justify-center gap-1.5 text-13 text-fg-sub">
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
        <div ref={anchor} tabIndex={-1} className="mt-5.5 w-full max-w-[640px] outline-none">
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
          <FavouriteCards />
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
      </main>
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

const HOME_FAVOURITES = 3

const sameAccount = (f: Favourite, me: { platform: string; riotId: { gameName: string; tagLine: string } }) =>
  f.platform === me.platform &&
  f.riotId.gameName.toLowerCase() === me.riotId.gameName.toLowerCase() &&
  f.riotId.tagLine.toLowerCase() === me.riotId.tagLine.toLowerCase()

/**
 * Decision 11 B: quick cards under the search. "You" first (when towerdive knows who you are), then favourite cards
 * (icon, Riot ID, rank + current streak). Hidden with neither.
 */
function FavouriteCards() {
  const env = useSearchEnv()
  const { account } = useAccount()
  const me = useMyAccount()
  const desktop = useDesktopNav()
  const favs = (account?.favourites ?? []).filter((f) => !me || !sameAccount(f, me)).slice(0, HOME_FAVOURITES)
  if (!me && favs.length === 0) return null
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
