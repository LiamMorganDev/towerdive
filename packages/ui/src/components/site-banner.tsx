import type { SiteBanner as Banner, SiteConfig } from '@towerdive/shared'
import { Info, TriangleAlert, X } from 'lucide-react'
import { createContext, type ReactNode, use, useLayoutEffect, useState } from 'react'
import { cn } from '../lib/utils.ts'

// The public site settings (`GET /site-config`), handed down by the web root and the desktop shell.
const SiteConfigContext = createContext<SiteConfig | null>(null)
/** How a link opens outside the app. The desktop supplies the system browser; the web leaves it to `target=_blank`. */
const OpenExternalContext = createContext<((url: string) => void) | undefined>(undefined)
export function SiteConfigProvider({
  config,
  openExternal,
  children,
}: {
  config: SiteConfig | null
  openExternal?: ((url: string) => void) | undefined
  children: ReactNode
}) {
  return (
    <OpenExternalContext value={openExternal}>
      <SiteConfigContext value={config}>{children}</SiteConfigContext>
    </OpenExternalContext>
  )
}
export const useSiteConfig = () => use(SiteConfigContext)

export const BANNER_KEY = 'td-banner-dismissed'
const KEY = BANNER_KEY

/**
 * Inline head script for the web: sets `data-banner-off` on <html> before first paint when this text was dismissed,
 * so the server-rendered strip is hidden by CSS (no flash, no layout jump). `hash` is `bannerHash(text)`.
 */
export const bannerHeadScript = (hash: string) =>
  `try{localStorage.getItem(${JSON.stringify(KEY)})===${JSON.stringify(hash)}&&document.documentElement.setAttribute("data-banner-off","")}catch(e){}`

/** Short stable hash of the banner text: a changed text is a new banner. */
export function bannerHash(text: string) {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

const read = () => {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

// Info = accent, Warning = warn: a 14% tint of the colour over the ground, the colour for the icon and the bottom rule.
const TONE = {
  info: 'bg-[color-mix(in_srgb,var(--fc-accent)_14%,var(--fc-ground))] text-accent shadow-[inset_0_-1px_color-mix(in_srgb,var(--fc-accent)_30%,transparent)]',
  warn: 'bg-[color-mix(in_srgb,var(--fc-warn)_14%,var(--fc-ground))] text-warn shadow-[inset_0_-1px_color-mix(in_srgb,var(--fc-warn)_30%,transparent)]',
}

/** Full-width strip under the navbar. Dismiss (✕) hides it until the text changes. Nothing when off or empty. */
export function SiteBanner({ banner }: { banner: Banner }) {
  const hash = bannerHash(banner.text)
  // The web hides a dismissed strip with CSS from the head script; this state covers client-rendered pages (desktop)
  // and the ✕ click. Layout effect: before paint.
  const [dismissed, setDismissed] = useState(false)
  useLayoutEffect(() => setDismissed(read() === hash), [hash])
  const openExternal = use(OpenExternalContext)
  if (!banner.on || !banner.text || dismissed) return null
  const Icon = banner.tone === 'warn' ? TriangleAlert : Info
  return (
    <aside aria-label="Announcement" className={cn('w-full in-data-banner-off:hidden', TONE[banner.tone])}>
      <div className="mx-auto flex max-w-[1440px] items-center gap-2.5 px-4 py-1 md:px-10">
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        <p className="min-w-0 flex-1 py-1.5 text-14 text-fg [overflow-wrap:anywhere]">
          {banner.text}
          {banner.link && (
            <>
              {' '}
              <a
                href={banner.link}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => {
                  if (!openExternal || !banner.link) return
                  e.preventDefault()
                  openExternal(banner.link)
                }}
                className="rounded-[3px] font-semibold text-inherit underline underline-offset-2"
              >
                {banner.linkLabel ?? 'Read more'}
              </a>
            </>
          )}
        </p>
        <button
          type="button"
          aria-label="Dismiss announcement"
          onClick={() => {
            setDismissed(true)
            try {
              localStorage.setItem(KEY, hash)
            } catch {
              // storage blocked: it stays dismissed until the next page load
            }
          }}
          className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-fc text-fg-sub hover:bg-ground/40 hover:text-fg md:size-8"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
    </aside>
  )
}

/** The banner from the site config, for the navbar to render under itself. */
export function SiteBannerSlot() {
  const config = useSiteConfig()
  return config ? <SiteBanner banner={config.banner} /> : null
}
