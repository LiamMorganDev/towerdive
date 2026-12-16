import { Check, ChevronLeft, ChevronRight, Copy, ExternalLink, House, Lock, RotateCw } from 'lucide-react'
import { createContext, type ReactNode, use } from 'react'
import { TowerMark } from '../components/brand.tsx'
import { showToast } from '../components/toast.tsx'
import { cn } from '../lib/utils.ts'
import { displayLink, linkParts } from './address-link.ts'

/** What the frameless Windows desktop shell gives shared UI (null on the web). */
export type DesktopWindow = {
  maximized: boolean
  focused: boolean
  canGoBack: boolean
  canGoForward: boolean
  goBack: () => void
  goForward: () => void
  minimize: () => void
  toggleMaximize: () => void
  close: () => void
  /** Router path (hash history keeps `window.location.pathname` at `/`). */
  path: string
  /** The page's website link (`VITE_WEB_URL` + path + search); null on an app-only page. */
  link: string | null
  /** The app-only page's name ("Game summary"), else null. */
  appPage: string | null
  /** Settings → Desktop app → Address bar (this device only, on by default). */
  addressBar: boolean
  setAddressBar: (on: boolean) => void
  /** True for 1.5s after the link was copied (the copy button shows ✓). */
  copied: boolean
  reload: () => void
  goHome: () => void
  copyLink: () => void
  openInBrowser: () => void
}

/** Null on the web: TopNav and HomePage render no window controls, arrows or frame edge there. */
export const DesktopWindowContext = createContext<DesktopWindow | null>(null)

export const useDesktopWindow = () => use(DesktopWindowContext)

/**
 * Full-perimeter accent hair-ring around the frameless desktop window (approved mock 2026-12-13, pick 3C).
 * Focused: 48% accent blended into seam + 18% inset accent tint; unfocused: plain seam; maximised: hidden.
 */
export function WindowFrame() {
  const win = useDesktopWindow()
  if (!win || win.maximized) return null
  return (
    <div
      aria-hidden="true"
      data-window-frame=""
      data-focused={win.focused ? 'true' : 'false'}
      className={cn(
        'pointer-events-none fixed inset-0 z-[60] border-(length:--seam) transition-[border-color,box-shadow] duration-150',
        win.focused
          ? 'border-[color-mix(in_srgb,var(--color-accent)_48%,var(--color-seam))] shadow-[inset_0_0_0_var(--seam)_color-mix(in_srgb,var(--color-accent)_18%,transparent)]'
          : 'border-seam',
      )}
    />
  )
}

/** Title-bar icon button base (history arrows, address bar): 24px tall, raised on hover, inert when disabled. */
const titleBtn =
  'grid h-6 cursor-pointer place-items-center rounded-sm transition-colors duration-150 enabled:hover:bg-raised enabled:hover:text-fg disabled:cursor-default'

/** Compact ← / → history navigation arrows for the desktop integrated title bar and Home overlay (pick 5A). */
export function HistoryArrows({ className }: { className?: string }) {
  const win = useDesktopWindow()
  if (!win) return null
  const btn = cn(titleBtn, 'w-[26px] text-fg-sub disabled:opacity-35')
  return (
    <div className={cn('flex shrink-0 items-center gap-0.5', className)}>
      <button
        type="button"
        aria-label="Back"
        title="Back (Alt+←)"
        disabled={!win.canGoBack}
        onClick={win.goBack}
        className={btn}
      >
        <ChevronLeft className="size-3.5" aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="Forward"
        title="Forward (Alt+→)"
        disabled={!win.canGoForward}
        onClick={win.goForward}
        className={btn}
      >
        <ChevronRight className="size-3.5" aria-hidden="true" />
      </button>
    </div>
  )
}

/** Soft rounded desktop window caption buttons: Minimise, Maximise/Restore, Hide to system tray (pick 4A). */
export function WindowControls({ className }: { className?: string }) {
  const win = useDesktopWindow()
  if (!win) return null
  const btn =
    'grid h-[26px] w-[30px] shrink-0 cursor-pointer place-items-center rounded-[5px] text-fg-sub transition-colors duration-150 hover:bg-raised hover:text-fg'
  const maxLabel = win.maximized ? 'Restore down' : 'Maximise'
  return (
    <div className={cn('flex shrink-0 items-center gap-[3px]', className)}>
      <button type="button" aria-label="Minimise" title="Minimise" onClick={win.minimize} className={btn}>
        <svg
          width="12"
          height="12"
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M2 6h8" />
        </svg>
      </button>
      <button type="button" aria-label={maxLabel} title={maxLabel} onClick={win.toggleMaximize} className={btn}>
        {win.maximized ? (
          <svg
            width="11"
            height="11"
            viewBox="0 0 12 12"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.3"
            aria-hidden="true"
          >
            <rect x="1.8" y="3.5" width="6.7" height="6.7" rx="1" />
            <path d="M3.8 3.5V2.3c0-.5.4-.8.9-.8h4.8c.5 0 .9.4.9.9v4.8c0 .5-.4.9-.9.9H8.5" />
          </svg>
        ) : (
          <svg
            width="11"
            height="11"
            viewBox="0 0 12 12"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.35"
            aria-hidden="true"
          >
            <rect x="2" y="2" width="8" height="8" rx="1.2" />
          </svg>
        )}
      </button>
      <button
        type="button"
        aria-label="Hide to system tray"
        title="Hide to system tray"
        onClick={win.close}
        className={cn(btn, 'hover:bg-loss/18 hover:text-loss')}
      >
        <svg
          width="11"
          height="11"
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.45"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
        </svg>
      </button>
    </div>
  )
}

/**
 * Transparent 38px drag overlay for navbar-free desktop screens (Home splash, pick 6A, and root crash fallback).
 * Champion splash bleeds to the top pixel underneath a soft top scrim so brand, arrows and window buttons stay legible.
 * `account` (Home) sits before the window controls behind a seam, outside the drag spacer, like the controls themselves.
 */
export function HomeTitleOverlay({ minimal, account }: { minimal?: boolean; account?: ReactNode }) {
  const win = useDesktopWindow()
  if (!win) return null
  // Home with the address bar: a solid ground strip, the bar right under it and the splash below both.
  const solid = !minimal && win.addressBar
  return (
    <div
      data-tauri-drag-region=""
      className={cn(
        'fixed inset-x-0 top-0 z-30 flex h-[38px] items-center gap-2 pr-2.5 pl-3 select-none',
        solid
          ? 'bg-ground'
          : 'bg-[linear-gradient(180deg,color-mix(in_srgb,var(--color-ground)_72%,transparent)_0%,transparent_100%)]',
        !win.focused && 'opacity-72',
      )}
    >
      <span
        data-tauri-drag-region=""
        className="flex shrink-0 items-center gap-1.5 font-label text-14 leading-none font-bold tracking-[0.01em] text-fg"
      >
        <TowerMark className="h-[17px] w-[12px]" />
        <span data-tauri-drag-region="">
          tower
          <span data-tauri-drag-region="" className="text-accent">
            dive
          </span>
        </span>
      </span>
      {/* With the address bar on, the arrows live in it (approved mock 2026-12-16, decision 6 D). */}
      {!minimal && !win.addressBar && (
        <>
          <span aria-hidden="true" className="h-3.5 w-(--seam) shrink-0 bg-seam-strong/75" />
          <HistoryArrows />
        </>
      )}
      <div data-tauri-drag-region="" className="h-full flex-1" />
      {account && (
        <>
          {account}
          <span aria-hidden="true" className="ml-1 h-3.5 w-(--seam) shrink-0 bg-seam-strong/75" />
        </>
      )}
      <WindowControls />
    </div>
  )
}

/** Copies a page link; true once it's on the clipboard. Shows "Link copied" (accent ✓) or the failure toast. */
export async function copyPageLink(link: string) {
  try {
    await navigator.clipboard.writeText(link)
  } catch {
    showToast({ id: 'link-copied', tone: 'error', title: "Couldn't copy the link" })
    return false
  }
  showToast({
    id: 'link-copied',
    title: 'Link copied',
    // Long Riot IDs and queries break anywhere, two lines at most.
    meta: <span className="line-clamp-2 [overflow-wrap:anywhere]">{displayLink(link)}</span>,
    leading: <Check className="size-4 text-accent" aria-hidden="true" />,
  })
  return true
}

/**
 * Read-only 28px address bar under the desktop navbar (approved mock 2026-12-16): Back, Forward, Reload, Home, a seam,
 * the page's website link (host faint, path fg, query faint; click copies), then Copy link and Open in browser.
 * App-only pages show a lock and the page name, with copy and open disabled. Transparent: the host strip paints it.
 */
export function AddressBar({ className }: { className?: string }) {
  const win = useDesktopWindow()
  if (!win?.addressBar) return null
  const btn = cn(titleBtn, 'w-7 shrink-0 text-fg-faint disabled:opacity-50')
  const icon = 'size-4'
  const parts = win.link ? linkParts(win.link) : null
  const off = win.appPage ? 'App-only page' : null
  return (
    <div
      role="toolbar"
      aria-label="Page address"
      className={cn('flex h-7 items-center gap-1.5 pr-2.5 pl-3.5', className)}
    >
      <div className="flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          aria-label="Back"
          title="Back (Alt+←)"
          aria-keyshortcuts="Alt+ArrowLeft"
          disabled={!win.canGoBack}
          onClick={win.goBack}
          className={btn}
        >
          <ChevronLeft className={icon} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Forward"
          title="Forward (Alt+→)"
          aria-keyshortcuts="Alt+ArrowRight"
          disabled={!win.canGoForward}
          onClick={win.goForward}
          className={btn}
        >
          <ChevronRight className={icon} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Reload"
          title="Reload (F5)"
          aria-keyshortcuts="F5 Control+R"
          onClick={win.reload}
          className={btn}
        >
          <RotateCw className={icon} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Home"
          title="Home (Alt+Home)"
          aria-keyshortcuts="Alt+Home"
          disabled={win.path === '/'}
          onClick={win.goHome}
          className={btn}
        >
          <House className={icon} aria-hidden="true" />
        </button>
      </div>
      <span aria-hidden="true" className="mx-1 h-3.5 w-(--seam) shrink-0 bg-seam-strong/75" />
      {parts && win.link ? (
        <button
          type="button"
          aria-label={`Copy page link: ${win.link}`}
          title={win.link}
          onClick={win.copyLink}
          className="flex h-full min-w-0 flex-1 cursor-copy items-center rounded-sm px-1.5 text-left text-13 whitespace-nowrap hover:shadow-[inset_0_0_0_var(--seam)_var(--color-accent)]"
        >
          <span className="min-w-0 truncate">
            <span className="text-fg-faint">{parts[0]}</span>
            <span className="text-fg">{parts[1]}</span>
            <span className="text-fg-faint">{parts[2]}</span>
          </span>
        </button>
      ) : (
        <span className="flex h-full min-w-0 flex-1 items-center gap-1.5 px-1.5 text-13 whitespace-nowrap text-fg">
          <Lock className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 truncate">towerdive app · {win.appPage}</span>
        </span>
      )}
      <div className="flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          aria-label={win.copied ? 'Copied' : (off ?? 'Copy link')}
          title={off ?? 'Copy link (Ctrl+Shift+C)'}
          aria-keyshortcuts="Control+Shift+C"
          disabled={!!off}
          onClick={win.copyLink}
          className={btn}
        >
          {win.copied ? (
            <Check className={cn(icon, 'text-accent')} aria-hidden="true" />
          ) : (
            <Copy className={icon} aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          aria-label={off ?? 'Open in browser'}
          title={off ?? 'Open in browser'}
          disabled={!!off}
          onClick={win.openInBrowser}
          className={btn}
        >
          <ExternalLink className={icon} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
