import { AlertTriangle, ArrowUp, Check, Clock, Download, LoaderCircle, RefreshCw } from 'lucide-react'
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
  updateChip,
  updateLabel,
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

export const menuCard =
  'flex min-h-[46px] min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-fc bg-seam/40 px-1 text-12 font-semibold text-fg border-(length:--seam) border-seam outline-none hover:bg-seam focus-visible:border-accent data-[highlighted]:border-accent data-[disabled]:cursor-default disabled:cursor-default [&_svg]:size-[15px] [&_svg]:shrink-0'

export function UpdateCard({ updater, Act }: { updater: DesktopUpdater; Act: Act }) {
  const { state, inGame } = updater
  const kind = effectiveUpdateStatus(state, inGame)
  const chip = updateChip(state, inGame)
  const ready = kind === 'available'
  const busy = kind === 'checking' || kind === 'downloading' || kind === 'held'
  const text = ready
    ? 'Update'
    : kind === 'checking'
      ? 'Checking'
      : kind === 'error'
        ? 'Retry'
        : (chip?.text ?? 'Check')
  const Icon =
    ready || kind === 'downloading' ? Download : kind === 'held' ? Clock : kind === 'error' ? AlertTriangle : RefreshCw
  return (
    <Act
      onSelect={ready ? updater.install : updater.check}
      keepOpen
      disabled={busy}
      label={
        kind === 'latest'
          ? `Check for updates · v${state.currentVersion} up to date`
          : kind === 'idle'
            ? 'Check for updates'
            : updateLabel(state, inGame)
      }
      className={cn(
        menuCard,
        ready && 'border-accent/60 bg-accent/15 text-accent',
        kind === 'held' && 'text-warn',
        kind === 'error' && 'text-loss',
      )}
    >
      <Icon aria-hidden="true" className={cn(kind === 'checking' && 'animate-spin motion-reduce:animate-none')} />
      <span aria-live="polite" className="truncate">
        {text}
      </span>
    </Act>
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
