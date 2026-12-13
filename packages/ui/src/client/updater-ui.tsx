import {
  AlertTriangle,
  ArrowUp,
  Check,
  Clock,
  Download,
  ExternalLink,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'
import { Popover } from 'radix-ui'
import type { ReactNode } from 'react'
import { Button } from '../components/button.tsx'
import { cn } from '../lib/utils.ts'
import {
  type DesktopUpdater,
  downloadPercent,
  type EffectiveUpdateStatus,
  effectiveUpdateStatus,
  formatCheckedTime,
  formatMb,
  releaseUrlFor,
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

/**
 * Desktop version pill (SPEC §3.2 Auto-update; approved mock 2026-12-13: 1A · 2A · 3A · 4D · 6A).
 * Sits in the navbar right before the League/Account control and top-right on desktop Home.
 */
export function VersionPill({ updater, className }: { updater: DesktopUpdater; className?: string | undefined }) {
  const { state } = updater
  const kind = effectiveUpdateStatus(state, updater.inGame)
  const pct = downloadPercent(state.downloadedBytes, state.totalBytes)
  const ver = `v${state.currentVersion}`
  const next = state.nextVersion ? `v${state.nextVersion}` : null

  const pillClass = cn(
    'inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-fc bg-raised px-2.5 text-12 font-semibold whitespace-nowrap text-fg-sub seam transition-colors duration-150 hover:border-seam-strong hover:text-fg max-md:h-9',
    (kind === 'available' || kind === 'downloading') && 'border-accent/65 bg-accent/13 text-fg hover:border-accent',
    kind === 'held' && 'border-warn/55 text-warn hover:border-warn hover:text-warn',
    kind === 'error' && 'border-loss/65 text-loss hover:border-loss hover:text-loss',
    className,
  )

  const pillLabel =
    kind === 'available' && next
      ? `Update available: ${next}`
      : kind === 'downloading'
        ? pct !== null
          ? `Downloading update: ${pct}%`
          : 'Downloading update'
        : kind === 'held' && next
          ? `Update ${next} held while in game`
          : kind === 'checking'
            ? 'Checking for updates'
            : kind === 'error'
              ? `Version ${ver}, update check failed`
              : `towerdive ${ver}, check for updates`

  return (
    <Popover.Root>
      <Popover.Trigger type="button" aria-label={pillLabel} title={pillLabel} className={pillClass}>
        {kind === 'downloading' ? (
          <>
            <Download className="size-3.5 text-accent" strokeWidth={2.2} aria-hidden="true" />
            <span>{pct !== null ? `${pct}%` : `${formatMb(state.downloadedBytes)} MB`}</span>
            <span aria-hidden="true" className="h-1 w-[34px] overflow-hidden rounded-[2px] bg-seam max-sm:hidden">
              <span
                className={cn(
                  'block h-full bg-accent transition-[width] duration-200 ease-out-expo',
                  pct === null &&
                    'w-2/5 animate-[fc-route-bar_1.2s_ease-in-out_infinite] motion-reduce:w-full motion-reduce:animate-none',
                )}
                style={pct !== null ? { width: `${pct}%` } : undefined}
              />
            </span>
          </>
        ) : kind === 'available' && next ? (
          <>
            <ArrowUp className="size-3.5 text-accent" strokeWidth={2.4} aria-hidden="true" />
            <span>{next}</span>
          </>
        ) : kind === 'checking' ? (
          <>
            <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            <span className="max-sm:sr-only">Checking…</span>
          </>
        ) : kind === 'latest' ? (
          <>
            <Check className="size-3.5 text-win" strokeWidth={2.4} aria-hidden="true" />
            <span>{ver}</span>
          </>
        ) : kind === 'held' ? (
          <>
            <Clock className="size-3.5" aria-hidden="true" />
            <span>{ver} · Held</span>
          </>
        ) : kind === 'error' ? (
          <>
            <AlertTriangle className="size-3.5" aria-hidden="true" />
            <span>{ver}</span>
          </>
        ) : (
          <span>{ver}</span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          collisionPadding={8}
          aria-label="towerdive updates"
          className="z-50 w-[320px] max-w-[calc(100vw-16px)] overflow-hidden rounded-fc bg-raised seam panel-rim data-[state=open]:animate-[fc-fade-in_150ms_ease-out]"
        >
          <UpdateCardContent updater={updater} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

function UpdateCardContent({ updater }: { updater: DesktopUpdater }) {
  const { state } = updater
  const kind = effectiveUpdateStatus(state, updater.inGame)
  const copy = statusCopy(updater, kind)
  const showDiff = (kind === 'available' || kind === 'downloading' || kind === 'held') && !!state.nextVersion
  const showNotes = (kind === 'available' || kind === 'held') && state.notes.length > 0
  const releaseUrl = state.releaseUrl ?? releaseUrlFor(state.nextVersion)

  return (
    <>
      <div className="flex items-center justify-between gap-2 bg-raised-2 px-3.5 py-2.5 seam-b">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="size-3.5 text-accent" aria-hidden="true" />
          <span className="label-caps text-12 text-fg">towerdive desktop</span>
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="rounded-[3px] bg-seam px-1.5 py-0.5 text-11 leading-none font-semibold text-fg">
            v{state.currentVersion}
          </span>
          {showDiff && state.nextVersion && (
            <>
              <span aria-hidden="true" className="text-11 text-fg-faint">
                →
              </span>
              <span className="rounded-[3px] bg-accent/18 px-1.5 py-0.5 text-11 leading-none font-semibold text-accent">
                v{state.nextVersion}
              </span>
            </>
          )}
        </span>
      </div>

      <div className="flex flex-col gap-2.5 p-3.5" aria-live="polite">
        <div className="flex items-start gap-2.5">
          <span className={cn('grid size-8 shrink-0 place-items-center rounded-fc seam', copy.wellClass)}>
            {copy.icon}
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-14 leading-tight font-semibold text-fg">{copy.title}</div>
            <p className="mt-0.5 text-12 leading-snug text-fg-sub">{copy.sub}</p>
          </div>
        </div>

        {kind === 'held' && (
          <div className="inline-flex items-center gap-1.5 rounded-[4px] bg-warn/12 px-2.5 py-1 text-11 font-medium text-warn seam border-warn/40">
            <Clock className="size-3.5 shrink-0" aria-hidden="true" />
            <span>Auto-applies on launch · checks every 4h · held during games</span>
          </div>
        )}

        {showNotes && (
          <ul className="flex list-disc flex-col gap-1 rounded-fc bg-raised-2 py-2 pr-2.5 pl-6 text-12 text-fg-sub seam marker:text-accent">
            {state.notes.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}

        {kind === 'downloading' ? (
          <DownloadProgressBlock state={state} />
        ) : (
          <Button
            variant={copy.ctaVariant}
            size="sm"
            className="w-full"
            disabled={copy.disabled}
            onClick={() => {
              if (copy.action === 'check') updater.check()
              else if (copy.action === 'install') updater.install()
            }}
          >
            {copy.action === 'install' ? (
              <Download className="size-3.5" aria-hidden="true" />
            ) : kind === 'checking' ? (
              <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <RefreshCw className="size-3.5" aria-hidden="true" />
            )}
            {copy.cta}
          </Button>
        )}

        <div className="flex items-center justify-between gap-2 text-11 text-fg-faint">
          <span>{formatCheckedTime(state.checkedAt)} · Windows x64</span>
          <a
            href={releaseUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-accent no-underline hover:underline"
          >
            Full changelog
            <ExternalLink className="size-3" aria-hidden="true" />
          </a>
        </div>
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
      <p className="text-11 text-fg-faint">Safe to close this card — progress stays on the navbar pill.</p>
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
