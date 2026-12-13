import { AlertTriangle, ArrowDown, ArrowUp, Check, Clock, Download, LoaderCircle, RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '../components/button.tsx'
import { cn } from '../lib/utils.ts'
import type { Act } from './lcu-status.tsx'
import {
  type DesktopUpdater,
  downloadPercent,
  type EffectiveUpdateStatus,
  effectiveUpdateStatus,
  formatCheckedTime,
  formatMb,
  releaseUrlFor,
  updateChip,
} from './updater.ts'

type StatusCopy = {
  icon: ReactNode
  wellClass: string
  title: string
  sub: string
  cta: string
  ctaVariant: 'default' | 'outline'
  action: 'check' | 'install' | null
  disabled?: boolean
}

function statusCopy(updater: DesktopUpdater, kind: EffectiveUpdateStatus): StatusCopy {
  const { state } = updater
  const ver = `v${state.currentVersion}`
  const next = state.nextVersion ? `v${state.nextVersion}` : 'new version'
  const pct = downloadPercent(state.downloadedBytes, state.totalBytes)

  switch (kind) {
    case 'checking':
      return {
        icon: <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />,
        wellClass: 'bg-raised-2 text-fg-sub',
        title: 'Checking for updates…',
        sub: 'Reading GitHub Releases for Windows x64',
        cta: 'Checking…',
        ctaVariant: 'outline',
        action: null,
        disabled: true,
      }
    case 'latest':
      return {
        icon: <Check className="size-4" strokeWidth={2.4} aria-hidden="true" />,
        wellClass: 'bg-win/12 border-win/40 text-win',
        title: 'Up to date',
        sub: `${ver} is the latest release`,
        cta: 'Check again',
        ctaVariant: 'outline',
        action: 'check',
      }
    case 'available':
      return {
        icon: <ArrowUp className="size-4" strokeWidth={2.4} aria-hidden="true" />,
        wellClass: 'bg-accent/14 border-accent/45 text-accent',
        title: 'Update available',
        sub: `${next} is signed and ready to install`,
        cta: 'Update now',
        ctaVariant: 'default',
        action: 'install',
      }
    case 'downloading':
      return {
        icon: <Download className="size-4" strokeWidth={2.2} aria-hidden="true" />,
        wellClass: 'bg-accent/14 border-accent/45 text-accent',
        title: `Installing ${next}`,
        sub:
          pct !== null && state.totalBytes
            ? `${formatMb(state.downloadedBytes)} / ${formatMb(state.totalBytes)} MB · towerdive will restart`
            : `${formatMb(state.downloadedBytes)} MB downloaded · towerdive will restart`,
        cta: pct !== null ? `Downloading ${pct}%` : 'Downloading…',
        ctaVariant: 'default',
        action: null,
        disabled: true,
      }
    case 'held':
      return {
        icon: <Clock className="size-4" aria-hidden="true" />,
        wellClass: 'bg-warn/12 border-warn/45 text-warn',
        title: 'Update held while in game',
        sub: `${next} waits until your match ends`,
        cta: 'Install now',
        ctaVariant: 'outline',
        action: 'install',
      }
    case 'error':
      return {
        icon: <AlertTriangle className="size-4" aria-hidden="true" />,
        wellClass: 'bg-loss/12 border-loss/45 text-loss',
        title: 'Update check failed',
        sub: state.error || `Could not reach GitHub Releases. Installed ${ver} still works.`,
        cta: 'Try again',
        ctaVariant: 'outline',
        action: 'check',
      }
    default:
      return {
        icon: <RefreshCw className="size-4" aria-hidden="true" />,
        wellClass: 'bg-raised-2 text-fg-sub',
        title: `towerdive ${ver}`,
        sub: state.checkedAt ? formatCheckedTime(state.checkedAt) : 'Checks on fresh launch and every 4 h',
        cta: 'Check for updates',
        ctaVariant: 'outline',
        action: 'check',
      }
  }
}

/** Small action button inside the popover (Update now, Try again): 26px, condensed caps. */
export const miniButton =
  'inline-flex h-[26px] cursor-pointer items-center gap-1 rounded-[5px] px-2.5 font-label text-12 font-semibold tracking-[0.06em] uppercase outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent data-[highlighted]:outline-2 data-[highlighted]:outline-offset-2 data-[highlighted]:outline-accent'

/** Trigger chip (decision 1C): `↑ v0.7.0` / `↓ 64%` / `Held`; nothing when up to date, checking or failed. */
export function UpdateChip({ updater }: { updater: DesktopUpdater }) {
  const chip = updateChip(updater.state, updater.inGame)
  return (
    <span aria-live="polite" className="contents">
      {chip && (
        <span
          className={cn(
            'inline-flex h-5 shrink-0 items-center gap-[3px] rounded-[4px] px-1.5 text-11 font-semibold whitespace-nowrap',
            chip.kind === 'held' ? 'bg-warn/14 text-warn' : 'bg-accent/16 text-accent',
          )}
        >
          {chip.kind === 'available' && <ArrowUp className="size-3" strokeWidth={2.6} aria-hidden="true" />}
          {chip.kind === 'downloading' && <ArrowDown className="size-3" strokeWidth={2.6} aria-hidden="true" />}
          {chip.text}
        </span>
      )}
    </span>
  )
}

const BANNER: Record<'available' | 'downloading' | 'held' | 'error', string> = {
  available: 'border-accent/45 bg-accent/11',
  downloading: 'border-accent/45 bg-accent/11',
  held: 'border-warn/45 bg-warn/8',
  error: 'border-loss/45 bg-loss/8',
}

/** Popover banner (decision 2B): only when an update needs you (available, downloading, held, check failed). */
export function UpdateBanner({ updater, Act }: { updater: DesktopUpdater; Act: Act }) {
  const { state } = updater
  const kind = effectiveUpdateStatus(state, updater.inGame)
  if (kind !== 'available' && kind !== 'downloading' && kind !== 'held' && kind !== 'error') return null
  const next = state.nextVersion ? `v${state.nextVersion}` : 'The new version'
  const pct = downloadPercent(state.downloadedBytes, state.totalBytes)
  const releaseUrl = state.releaseUrl ?? releaseUrlFor(state.nextVersion)
  const title = {
    available: state.nextVersion ? `Update ready · v${state.currentVersion} → ${next}` : 'Update ready',
    downloading: `Downloading ${next}`,
    held: `${next} waits for your game to end`,
    error: "Couldn't check for updates",
  }[kind]
  const icon = {
    available: <ArrowUp className="size-[15px] shrink-0 text-accent" strokeWidth={2.4} aria-hidden="true" />,
    downloading: <Download className="size-[15px] shrink-0 text-accent" aria-hidden="true" />,
    held: <Clock className="size-[15px] shrink-0 text-warn" aria-hidden="true" />,
    error: <AlertTriangle className="size-[15px] shrink-0 text-loss" aria-hidden="true" />,
  }[kind]
  return (
    <div aria-live="polite" className={cn('m-1 rounded-fc border px-3 py-2.5', BANNER[kind])}>
      <div className="flex items-center gap-1.5 text-13 font-semibold text-fg">
        {icon}
        <span className="min-w-0">{title}</span>
      </div>
      {kind === 'available' && (
        <>
          {state.notes.length > 0 && (
            <ul className="mt-0.5 mb-2 list-disc pl-[18px] text-12 text-fg-sub">
              {state.notes.slice(0, 4).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
          <div className={cn('flex items-center gap-2', state.notes.length === 0 && 'mt-2')}>
            <Act onSelect={updater.install} className={cn(miniButton, 'bg-accent text-accent-ink hover:bg-accent/85')}>
              <Download className="size-[13px]" aria-hidden="true" />
              Update now
            </Act>
            <Act
              href={releaseUrl}
              className="cursor-pointer rounded-[3px] text-12 font-semibold text-accent no-underline outline-none hover:underline focus-visible:underline data-[highlighted]:underline"
            >
              What's new ›
            </Act>
          </div>
        </>
      )}
      {kind === 'downloading' && (
        <div className="mt-1.5 flex items-center gap-2">
          <div
            role="progressbar"
            aria-label="Update download progress"
            aria-valuenow={pct ?? undefined}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-1 flex-1 overflow-hidden rounded-[2px] bg-seam"
          >
            <div
              className={cn(
                'h-full bg-accent transition-[width] duration-200 ease-out-expo',
                pct === null &&
                  'w-2/5 animate-[fc-route-bar_1.2s_ease-in-out_infinite] motion-reduce:w-full motion-reduce:animate-none',
              )}
              style={pct !== null ? { width: `${pct}%` } : undefined}
            />
          </div>
          <span className="shrink-0 text-12 text-fg">
            {pct !== null && state.totalBytes
              ? `${pct}% · ${formatMb(state.downloadedBytes)}/${formatMb(state.totalBytes)} MB`
              : `${formatMb(state.downloadedBytes)} MB`}
          </span>
        </div>
      )}
      {kind === 'held' && (
        <p className="mt-0.5 text-12 text-fg-sub">Installs when the game ends. Nothing restarts mid-game.</p>
      )}
      {kind === 'error' && (
        <>
          <p className="mt-0.5 mb-2 text-12 text-fg-sub">Network error. Your version still works.</p>
          <Act
            onSelect={updater.check}
            keepOpen
            className={cn(miniButton, 'seam border-seam-strong text-fg hover:bg-seam')}
          >
            <RefreshCw className="size-[13px]" aria-hidden="true" />
            Try again
          </Act>
        </>
      )}
    </div>
  )
}

/** Faint version line above the footer (decision 2B) when nothing needs you: up to date, never checked, checking. */
export function UpdateFooterLine({ updater, Act }: { updater: DesktopUpdater; Act: Act }) {
  const { state } = updater
  const kind = effectiveUpdateStatus(state, updater.inGame)
  if (kind !== 'latest' && kind !== 'idle' && kind !== 'checking') return null
  return (
    <>
      <div className="my-1 seam-t" />
      <div aria-live="polite" className="flex min-h-9 items-center gap-2 px-3 py-1 text-12 text-fg-faint">
        {kind === 'checking' ? (
          <LoaderCircle className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        ) : kind === 'latest' ? (
          <Check className="size-3.5 shrink-0 text-win" strokeWidth={2.4} aria-hidden="true" />
        ) : null}
        <span className="min-w-0 flex-1 truncate">
          {kind === 'checking'
            ? 'Checking for updates…'
            : `towerdive v${state.currentVersion}${kind === 'latest' ? ' · Up to date' : ''}`}
        </span>
        {kind !== 'checking' && (
          <Act
            onSelect={updater.check}
            keepOpen
            label="Check for updates"
            className="-my-1 cursor-pointer rounded-[3px] px-1 py-1 text-12 font-semibold text-accent outline-none hover:underline focus-visible:underline data-[highlighted]:underline"
          >
            Check
          </Act>
        )}
      </div>
    </>
  )
}

function DownloadProgressBlock({ state }: { state: DesktopUpdater['state'] }) {
  const pct = downloadPercent(state.downloadedBytes, state.totalBytes)
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 text-12 text-fg-sub">
        <span>Downloading signed package</span>
        <span className="font-semibold text-fg">
          {pct !== null && state.totalBytes
            ? `${pct}% · ${formatMb(state.downloadedBytes)}/${formatMb(state.totalBytes)} MB`
            : `${formatMb(state.downloadedBytes)} MB`}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="Update download progress"
        aria-valuenow={pct ?? undefined}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-[5px] w-full overflow-hidden rounded-[3px] bg-seam"
      >
        <div
          className={cn(
            'h-full rounded-[3px] bg-accent transition-[width] duration-200 ease-out-expo',
            pct === null &&
              'w-2/5 animate-[fc-route-bar_1.2s_ease-in-out_infinite] motion-reduce:w-full motion-reduce:animate-none',
          )}
          style={pct !== null ? { width: `${pct}%` } : undefined}
        />
      </div>
      <p className="text-11 text-fg-faint">Safe to leave this page: progress stays on the account button.</p>
    </div>
  )
}

/** Status + action block for Settings → Desktop app → Updates (approved mock 5A). */
export function UpdatesSettingsStatus({ updater }: { updater: DesktopUpdater }) {
  const { state } = updater
  const kind = effectiveUpdateStatus(state, updater.inGame)
  const copy = statusCopy(updater, kind)

  return (
    <div className="flex flex-col gap-2.5 pb-3" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className={cn('grid size-8 shrink-0 place-items-center rounded-fc seam', copy.wellClass)}>
            {copy.icon}
          </span>
          <div className="min-w-0">
            <div className="text-14 font-semibold text-fg">{copy.title}</div>
            <p className="text-12 text-fg-sub">{copy.sub}</p>
          </div>
        </div>
        {kind !== 'downloading' && (
          <Button
            variant={copy.ctaVariant}
            size="sm"
            disabled={copy.disabled}
            onClick={() => {
              if (copy.action === 'check') updater.check()
              else if (copy.action === 'install') updater.install()
            }}
          >
            {copy.cta}
          </Button>
        )}
      </div>
      {kind === 'downloading' && <DownloadProgressBlock state={state} />}
    </div>
  )
}
