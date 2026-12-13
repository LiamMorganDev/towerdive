import type { Platform, Rank } from '@towerdive/shared'
import { Check, Download, House, LoaderCircle, Power, RefreshCw, UserRound } from 'lucide-react'
import { type KeyboardEvent, type ReactNode, useEffect, useRef } from 'react'
import { TowerMark } from '../components/brand.tsx'
import { ProfileIcon } from '../components/riot-art.tsx'
import { rankName } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'

/** The account the tray header shows (written by the main window, read by the tray window). */
export type TrayAccount = {
  platform: Platform
  gameName: string
  tagLine: string
  profileIconId: number | null
  rank: Pick<Rank, 'tier' | 'division' | 'lp'> | null
}
export type TrayUpdate =
  | 'idle'
  | 'checking'
  | 'latest'
  | 'error'
  | 'installing'
  | { installing: number | null }
  | { version: string }

/** Desktop system-tray right-click menu (approved mock 2026-12-12: Panel, Account header, descriptions, red Quit row). */
export function TrayMenu({
  account,
  version,
  update,
  onHome,
  onProfile,
  onCheck,
  onInstall,
  onQuit,
  onClose,
}: {
  account: TrayAccount | null
  version: string
  update: TrayUpdate
  onHome: () => void
  onProfile: () => void
  onCheck: () => void
  onInstall: () => void
  onQuit: () => void
  onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('[role=menuitem]:not(:disabled)')?.focus()
  }, [])
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return onClose()
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>('[role=menuitem]:not(:disabled)') ?? [])]
    const i = items.indexOf(document.activeElement as HTMLButtonElement)
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
  }
  const available = typeof update === 'object' && 'version' in update
  const installing = update === 'installing' || (typeof update === 'object' && 'installing' in update)
  const installPct = typeof update === 'object' && 'installing' in update ? update.installing : null
  return (
    <div
      ref={ref}
      role="menu"
      aria-label="towerdive"
      onKeyDown={onKey}
      className="w-[268px] origin-[85%_100%] animate-[fc-tray-rise_220ms_cubic-bezier(.2,.9,.3,1.2)] rounded-[10px] border border-seam bg-raised p-1 text-14 text-fg shadow-[0_18px_50px_#000a,0_0_0_1px_#0004]"
    >
      <div className="-mx-1 -mt-1 mb-1 flex items-center gap-2.5 rounded-t-[10px] border-b border-seam bg-[linear-gradient(180deg,color-mix(in_oklab,var(--color-accent)_8%,transparent),transparent)] px-3.5 py-3">
        {account ? (
          <>
            {account.profileIconId != null ? (
              <ProfileIcon iconId={account.profileIconId} size={36} className="rounded-[8px]!" />
            ) : (
              <span
                aria-hidden="true"
                className="grid size-9 shrink-0 place-items-center rounded-[8px] bg-[linear-gradient(135deg,#6c4bb4,#2d2150)] text-13 font-bold text-white"
              >
                {account.gameName.slice(0, 2).toUpperCase()}
              </span>
            )}
            <span className="min-w-0 leading-[1.15]">
              <span className="block truncate font-semibold">{account.gameName}</span>
              <span className="block truncate text-12 font-medium text-fg-faint">
                #{account.tagLine} · {account.rank ? `${rankName(account.rank)} · ${account.rank.lp} LP` : 'Unranked'}
              </span>
            </span>
          </>
        ) : (
          <>
            <span className="size-7 text-accent">
              <TowerMark />
            </span>
            <span className="leading-[1.15]">
              <span className="block font-semibold">towerdive</span>
              <span className="block text-12 font-medium text-fg-faint">Not signed in</span>
            </span>
          </>
        )}
      </div>
      <Row icon={<House />} label="Home" sub="Search, tier list, champions" onClick={onHome} />
      <Row
        icon={<UserRound />}
        label="My profile"
        sub={account ? `${account.gameName}#${account.tagLine}` : 'Sign in or open League'}
        onClick={onProfile}
        disabled={!account}
      />
      <Row
        icon={<RefreshCw />}
        label="Check for updates"
        sub={`You have v${version}`}
        onClick={available ? onInstall : onCheck}
        disabled={update === 'checking' || installing}
        meta={
          update === 'checking' || installing ? (
            <>
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              {installing && (installPct !== null ? `${installPct}%` : 'Installing')}
            </>
          ) : update === 'latest' ? (
            <span className="flex items-center gap-1 text-win">
              <Check className="size-4" strokeWidth={2.5} aria-hidden="true" />
              Up to date
            </span>
          ) : update === 'error' ? (
            <span className="text-loss">Check failed</span>
          ) : available ? (
            <span className="flex items-center gap-1 font-semibold text-accent">
              <Download className="size-4" aria-hidden="true" />v{update.version} · Install
            </span>
          ) : null
        }
        progress={update === 'checking'}
      />
      <div className="mx-1.5 my-1 h-px bg-seam" />
      <Row icon={<Power />} label="Quit towerdive" sub="Stops LCU automations too" onClick={onQuit} quit />
    </div>
  )
}

function Row({
  icon,
  label,
  sub,
  meta,
  progress,
  quit,
  disabled,
  onClick,
}: {
  icon: ReactNode
  label: string
  sub: string
  meta?: ReactNode
  progress?: boolean
  quit?: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'group relative flex h-[50px] w-full cursor-pointer items-center gap-2.5 rounded-[6px] px-2.5 text-left outline-none',
        'before:absolute before:inset-y-2.5 before:left-0 before:w-[3px] before:rounded-[2px] before:bg-accent before:opacity-0',
        'enabled:hover:before:opacity-100 focus-visible:before:opacity-100 disabled:cursor-default',
        quit
          ? 'text-loss enabled:hover:bg-loss/12 focus-visible:bg-loss/12'
          : 'enabled:hover:bg-seam focus-visible:bg-seam',
        disabled && !meta && 'opacity-50',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'grid shrink-0 [&_svg]:size-4',
          quit ? 'text-loss' : 'text-fg-sub group-enabled:group-hover:text-accent group-focus-visible:text-accent',
        )}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1 leading-[1.2]">
        {label}
        <small className="block truncate text-12 text-fg-faint">{sub}</small>
      </span>
      {meta && <span className="flex shrink-0 items-center gap-[5px] text-12 text-fg-faint">{meta}</span>}
      {progress && (
        <span
          aria-hidden="true"
          className="absolute inset-x-2.5 bottom-1 h-[3px] overflow-hidden rounded-[2px] bg-seam-strong"
        >
          <span className="block h-full w-2/5 animate-[fc-route-bar_1.2s_ease-in-out_infinite] bg-accent" />
        </span>
      )}
    </button>
  )
}
