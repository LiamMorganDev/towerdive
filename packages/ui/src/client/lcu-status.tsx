import type { FlashKey, LcuAccount, LcuChampSelectDetail, LcuStatus } from '@towerdive/shared'
import { ChevronDown, ChevronRight, History, RefreshCw, Settings } from 'lucide-react'
import { Popover } from 'radix-ui'
import { createContext, type ReactNode, use } from 'react'
import { PlayerIcon } from '../account/avatar.tsx'
import { ProfileIcon } from '../components/riot-art.tsx'
import { cn } from '../lib/utils.ts'
import { DISCLAIMER } from '../stats/parts.tsx'
import { automationSummary, type HoverLists } from './automations.ts'
import { type LcuDotKind, type LcuView, lcuView, regionLabel } from './lcu-view.ts'
import { type DesktopUpdater, updateChip, updateLabel } from './updater.ts'
import { miniButton, UpdateBanner, UpdateChip, UpdateFooterLine } from './updater-ui.tsx'

/** A champion the hover editor can list (Data Dragon). */
export type HoverChampion = { key: number; id: string; name: string }

/** Your champ select as the desktop reads it from the client (one shared subscription). */
export type ChampSelectLive = {
  detail: LcuChampSelectDetail
  /** Pickable / bannable champion keys this turn; null = unknown. */
  pickable: Set<number> | null
  bannable: Set<number> | null
  /** Pickable / bannable have been read for this turn. */
  ready: boolean
  /** A Hover click: your own pick / ban action, may replace your own hover, never locks. Rejects on a client refusal. */
  hover: (actionId: number, championId: number) => Promise<void>
}

/** What the desktop shell gives the navbar: League client status and the local auto-import setting. */
export type DesktopNav = {
  lcu: LcuStatus
  /** The last account the client reported; shown (as "Offline") once League closes. */
  lastAccount: LcuAccount | null
  autoImport: boolean
  setAutoImport: (on: boolean) => void
  /** Which key spell import puts Flash on. Synced setting `flashKey`, `current` by default. */
  flashKey: FlashKey
  setFlashKey: (k: FlashKey) => void
  /** Open your live game when it loads in (from Home or your profile). Local setting `towerdive.autoOpenLiveGame`, on by default. */
  autoOpenLive: boolean
  setAutoOpenLive: (on: boolean) => void
  /** Open the end-game summary when a game ends. Synced setting `autoOpenGameSummary`, on by default. */
  autoOpenSummary: boolean
  setAutoOpenSummary: (on: boolean) => void
  /** Open the champ select companion when champ select starts. Synced setting `autoOpenChampSelect`, on by default. */
  autoOpenChampSelect: boolean
  setAutoOpenChampSelect: (on: boolean) => void
  /** The last game's summary (kept in local storage); null before the first summarised game. */
  lastGame: { label: string; open: () => void } | null
  /** Paint the region theme of the champion you pick, until the game ends. Local setting `towerdive.autoMatchTheme`, off by default. */
  autoTheme: boolean
  setAutoTheme: (on: boolean) => void
  /** LCU automations (SPEC §3.2), each a local-only setting (`LOCAL_KEYS`); all off by default except quiet. */
  autoAccept: boolean
  setAutoAccept: (on: boolean) => void
  autoRequeue: boolean
  setAutoRequeue: (on: boolean) => void
  autoHover: boolean
  setAutoHover: (on: boolean) => void
  /** Quiet in game: hold every toast while the game runs. On by default. */
  quiet: boolean
  setQuiet: (on: boolean) => void
  /** In-game skill-point overlay (device-only, on by default). */
  skillOverlay: boolean
  setSkillOverlay: (on: boolean) => void
  hoverLists: HoverLists
  setHoverLists: (lists: HoverLists) => void
  /** Every champion, for the hover editor; null while Data Dragon loads. */
  champions: HoverChampion[] | null
  /** Champion keys you own or rent (`owned-champions-minimal`); null = unknown (nothing shows as not owned). */
  owned: Set<number> | null
  /** Retry the client link after an error. */
  reconnect: () => void
  /** The League client popover / account menu (controlled). */
  menuOpen: boolean
  setMenuOpen: (open: boolean) => void
  /** Your champ select session; null / absent outside champ select. */
  champSelect?: ChampSelectLive | null | undefined
  /** In-app updater state and actions (SPEC §3.2 Auto-update). */
  updater?: DesktopUpdater | undefined
}

/** Null on the web: the navbar then shows no client status at all. */
export const DesktopNavContext = createContext<DesktopNav | null>(null)

/** The client status as the navbar shows it, or null outside the desktop app. */
export function useDesktopNav() {
  const nav = use(DesktopNavContext)
  return nav && { nav, view: lcuView(nav.lcu, nav.lastAccount) }
}

const DOT: Record<LcuDotKind, string> = {
  off: 'size-2.5 rounded-full border-[1.5px] border-fg-faint',
  conn: 'size-2.5 rounded-full border-[1.5px] border-dashed border-fg-sub animate-spin [animation-duration:1.6s] motion-reduce:animate-none',
  on: 'size-2.5 rounded-full bg-fg-sub',
  cs: 'size-2.5 rounded-full bg-accent outline-2 outline-offset-1 outline-accent/35',
  live: 'size-2.5 rounded-full bg-[#3fd17a]',
  err: 'size-[9px] rotate-45 rounded-[1px] bg-loss',
}

/** Shaped status dot: hollow ring (off), dashed spinner (connecting), filled (connected), accent (champ select), green (in game), diamond (error). */
export function LcuDot({ kind }: { kind: LcuDotKind }) {
  return <span aria-hidden="true" className={cn('inline-block shrink-0', DOT[kind])} />
}

/** Name (or "League" before the account is known) over the phase line. */
export function NameOverPhase({ name, phase }: { name: string; phase: string }) {
  return (
    <span className="flex max-w-[150px] flex-col text-13 leading-[1.2] max-sm:sr-only">
      <span className="truncate">{name}</span>
      <span className="truncate text-11 text-fg-faint">{phase}</span>
    </span>
  )
}

export const navButton =
  'flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-fc text-left text-fg-sub hover:bg-raised data-[state=open]:bg-raised'
export const navPopover =
  'z-50 max-h-(--radix-popover-content-available-height) w-[360px] max-w-[calc(100vw-16px)] overflow-y-auto overscroll-contain rounded-fc bg-raised p-1 seam data-[state=open]:animate-[fc-fade-in_150ms_ease-out]'

/** One popover row: 40px, 12px sides, 4px corner, seam highlight (hover, keyboard). */
export const popRow =
  'flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-[4px] px-3 py-1.5 text-left text-fg no-underline outline-none hover:bg-seam focus-visible:bg-seam data-[highlighted]:bg-seam'

/**
 * Something you can pick in the account popover: a `DropdownMenu.Item` in the signed-in menu (arrow keys reach it),
 * a plain button / link in the signed-out League popover. `keepOpen` leaves the popover open (Check, Try again).
 */
export type ActProps = {
  onSelect?: (() => void) | undefined
  href?: string | undefined
  keepOpen?: boolean | undefined
  className?: string | undefined
  label?: string | undefined
  children: ReactNode
}
export type Act = (p: ActProps) => ReactNode

/** The signed-out League popover's Act: a button (or external link) that closes the popover unless `keepOpen`. */
export function PopoverAct({ onSelect, href, keepOpen, className, label, children }: ActProps) {
  const nav = use(DesktopNavContext)
  const pick = () => {
    if (!keepOpen) nav?.setMenuOpen(false)
    onSelect?.()
  }
  return href ? (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      title={label}
      className={className}
      onClick={pick}
    >
      {children}
    </a>
  ) : (
    <button type="button" aria-label={label} title={label} className={className} onClick={pick}>
      {children}
    </button>
  )
}

/** The trigger's accessible name: the League phase, then the update state when one needs you. */
export function updateSuffix(nav: DesktopNav) {
  const u = nav.updater
  const kind = u && (updateChip(u.state, u.inGame) ? 'chip' : u.state.status === 'error' ? 'error' : null)
  return u && kind ? `. ${updateLabel(u.state, u.inGame)}` : ''
}

/** Signed out: the client status gets its own button (before Sign in) with a popover. */
export function LcuStatusButton({ nav, view, go }: { nav: DesktopNav; view: LcuView; go: (href: string) => void }) {
  return (
    <Popover.Root open={nav.menuOpen} onOpenChange={nav.setMenuOpen}>
      <Popover.Trigger
        aria-label={`League client: ${view.phaseText}${updateSuffix(nav)}`}
        className={cn(navButton, 'gap-2.5 px-2.5')}
      >
        <span className="grid w-3.5 place-items-center">
          <LcuDot kind={view.dot} />
        </span>
        <NameOverPhase name={view.account?.gameName ?? 'League'} phase={view.phaseText} />
        {nav.updater && <UpdateChip updater={nav.updater} />}
        <ChevronDown className="size-4 max-sm:hidden" aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          collisionPadding={8}
          aria-label="League client"
          className={navPopover}
        >
          {nav.updater && <UpdateBanner updater={nav.updater} Act={PopoverAct} />}
          <LcuClientSection nav={nav} view={view} Act={PopoverAct} />
          <div className="my-1 seam-t" />
          <AutomationsRow nav={nav} Act={PopoverAct} go={go} />
          {nav.updater && <UpdateFooterLine updater={nav.updater} Act={PopoverAct} />}
          {/* The app's one Riot notice (SPEC §8): this popover is on every desktop page, signed in or not. */}
          <p className="px-3 pt-1 pb-2 text-11 leading-snug text-fg-faint">{DISCLAIMER}</p>
          <div className="my-1 seam-t" />
          <div className="p-1">
            <PopoverAct className={popRow} onSelect={() => go('/settings')}>
              <Settings className="size-4 shrink-0 text-fg-faint" aria-hidden="true" />
              <span className="text-13 font-medium">Settings</span>
            </PopoverAct>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** Signed in: the dot sits on the avatar and the phase under the display name. */
export function AccountLcuBadge({ view }: { view: LcuView }) {
  return (
    <span className="absolute -right-[3px] -bottom-[2px] grid rounded-full bg-ground p-0.5 group-hover:bg-raised group-data-[state=open]:bg-raised">
      <LcuDot kind={view.dot} />
    </span>
  )
}

const PILL: Partial<Record<LcuDotKind, string>> = {
  cs: 'border-accent/45 bg-accent/10 text-accent',
  live: 'border-[#3fd17a]/45 text-[#3fd17a]',
  err: 'border-loss/45 text-loss',
}

/** The client phase as a pill: dot + phase text; champ select accent, in game green, error loss. */
function PhasePill({ view }: { view: LcuView }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full border border-seam bg-raised-2 px-2 py-[3px] text-12 leading-none whitespace-nowrap text-fg-sub',
        PILL[view.dot],
      )}
    >
      <LcuDot kind={view.dot} />
      {view.phaseText}
    </span>
  )
}

/** Your League profile, for the header link (or the My profile row when the client has no account). */
export type MyProfileLink = { open: () => void; iconId: number | null; gameName: string; tagLine: string }

/**
 * The popover's League block (approved mock 2026-12-13, 6C · 11A). With a client account: the identity header
 * (a link to your profile when `profile` is given, else a plain block), then Last game. Without one: "League client"
 * caption + phase pill + what to do, and a My profile row when signed in.
 */
export function LcuClientSection({
  nav,
  view,
  Act,
  profile,
}: {
  nav: DesktopNav
  view: LcuView
  Act: Act
  /** Signed in: your profile (the header links to it). */
  profile?: MyProfileLink | null | undefined
}) {
  const a = view.account
  if (!a) {
    return (
      <div className="px-3 py-2.5">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="label-caps text-11 text-fg-faint">League client</span>
          <PhasePill view={view} />
        </div>
        <p className="text-13 text-fg-sub">
          {view.kind === 'error'
            ? 'Restarting League usually fixes it.'
            : view.kind === 'off'
              ? 'Open League and towerdive connects on its own.'
              : 'Your League account shows here in a moment.'}
        </p>
        {view.kind === 'error' && (
          <Act onSelect={nav.reconnect} keepOpen className={cn(miniButton, 'mt-2 seam border-seam-strong text-fg')}>
            <RefreshCw className="size-3.5" aria-hidden="true" />
            Try again
          </Act>
        )}
        {profile && (
          <div className="-mx-3 mt-2 -mb-1">
            <Act onSelect={profile.open} className={popRow}>
              <PlayerIcon iconId={profile.iconId} name={profile.gameName} size={24} />
              <span className="min-w-0 flex-1">
                <span className="block text-13 font-semibold">My profile</span>
                <span className="block truncate text-12 text-fg-faint">
                  {profile.gameName}#{profile.tagLine}
                </span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-fg-faint" aria-hidden="true" />
            </Act>
          </div>
        )}
      </div>
    )
  }
  const region = regionLabel(a.platform)
  const identity = (
    <>
      <ProfileIcon iconId={a.profileIconId} size={40} className="shrink-0 rounded-full!" />
      <span className="min-w-0 flex-1">
        <b className="block truncate text-15 font-semibold text-fg" title={`${a.gameName}#${a.tagLine}`}>
          {a.gameName}
          <span className="text-fg-faint">#{a.tagLine}</span>
        </b>
        <span className="block truncate text-12 text-fg-faint">
          {region ? `${region} · ` : ''}Level {a.summonerLevel}
        </span>
      </span>
      <PhasePill view={view} />
    </>
  )
  return (
    <>
      {profile ? (
        <div className="p-1">
          <Act onSelect={profile.open} className={cn(popRow, 'min-h-14')}>
            {identity}
            <ChevronRight className="size-4 shrink-0 text-fg-faint" aria-hidden="true" />
          </Act>
        </div>
      ) : (
        <div className="flex items-center gap-2.5 px-3 py-2.5">{identity}</div>
      )}
      {view.kind === 'offline' && (
        <p className="px-3 pb-2 text-12 text-fg-sub">towerdive still treats this account as you.</p>
      )}
      {profile && nav.lastGame && (
        <div className="px-1">
          <Act onSelect={nav.lastGame.open} className={popRow}>
            <History className="size-4 shrink-0 text-fg-faint" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block text-13 font-semibold">Last game</span>
              <span className="block truncate text-12 text-fg-faint">{nav.lastGame.label}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-fg-faint" aria-hidden="true" />
          </Act>
        </div>
      )}
    </>
  )
}

/** Decision 3E: one row, "n of 7 on · labels…", Edit › opens Settings → Desktop app. */
export function AutomationsRow({ nav, Act, go }: { nav: DesktopNav; Act: Act; go: (href: string) => void }) {
  return (
    <div className="px-1">
      <Act onSelect={() => go('/settings#settings-desktop')} className={popRow}>
        <span className="min-w-0 flex-1">
          <span className="block text-13 font-semibold">Automations</span>
          <span className="block truncate text-12 text-fg-faint">{automationSummary(nav)}</span>
        </span>
        <span className="shrink-0 text-12 font-semibold text-accent">Edit ›</span>
      </Act>
    </div>
  )
}
