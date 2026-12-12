import type { SearchIndexEntry } from '@towerdive/shared'
import { Fragment, useRef, useState } from 'react'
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
      <footer className="px-4 py-4 text-center text-12 text-fg-faint seam-t md:px-10 md:pb-5">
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
