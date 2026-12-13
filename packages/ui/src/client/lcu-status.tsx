import type { LcuAccount, LcuStatus } from '@towerdive/shared'
import { ChevronDown, ChevronRight, RefreshCw } from 'lucide-react'
import { Popover } from 'radix-ui'
import { createContext, use } from 'react'
import { Button } from '../components/button.tsx'
import { ProfileIcon } from '../components/riot-art.tsx'
import { cn } from '../lib/utils.ts'
import type { HoverLists } from './automations.ts'
import { type LcuDotKind, type LcuView, lcuView, regionLabel } from './lcu-view.ts'
import type { DesktopUpdater } from './updater.ts'

/** A champion the hover editor can list (Data Dragon). */
export type HoverChampion = { key: number; id: string; name: string }

/** What the desktop shell gives the navbar: League client status and the local auto-import setting. */
export type DesktopNav = {
  lcu: LcuStatus
  /** The last account the client reported; shown (as "Offline") once League closes. */
  lastAccount: LcuAccount | null
  autoImport: boolean
  setAutoImport: (on: boolean) => void
  /** Open your live game when it loads in (from Home or your profile). Local setting `towerdive.autoOpenLiveGame`, on by default. */
  autoOpenLive: boolean
  setAutoOpenLive: (on: boolean) => void
  /** Open the end-game summary when a game ends. Synced setting `autoOpenGameSummary`, on by default. */
  autoOpenSummary: boolean
  setAutoOpenSummary: (on: boolean) => void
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
  hoverLists: HoverLists
  setHoverLists: (lists: HoverLists) => void
  /** Every champion, for the hover editor; null while Data Dragon loads. */
  champions: HoverChampion[] | null
  /** Champion keys you own or rent (`owned-champions-minimal`); null = unknown (nothing shows as not owned). */
  owned: Set<number> | null
  /** Retry the client link after an error. */
  reconnect: () => void
  /** The League client popover / account menu, controlled so the Runes echo line's "Change" can open it. */
  menuOpen: boolean
  setMenuOpen: (open: boolean) => void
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
  'z-50 max-h-(--radix-popover-content-available-height) w-[300px] max-w-[calc(100vw-16px)] overflow-y-auto overscroll-contain rounded-fc bg-raised p-1 seam data-[state=open]:animate-[fc-fade-in_150ms_ease-out]'

/** Signed out: the client status gets its own button (before Sign in) with a popover. */
export function LcuStatusButton({ nav, view }: { nav: DesktopNav; view: LcuView }) {
  return (
    <Popover.Root open={nav.menuOpen} onOpenChange={nav.setMenuOpen}>
      <Popover.Trigger aria-label={`League client: ${view.phaseText}`} className={cn(navButton, 'gap-2.5 px-2.5')}>
        <span className="grid w-3.5 place-items-center">
          <LcuDot kind={view.dot} />
        </span>
        <NameOverPhase name={view.account?.gameName ?? 'League'} phase={view.phaseText} />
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
          <LcuClientSection nav={nav} view={view} />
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

/** The popover / account-menu "League client" section: account, region, level, auto-import toggle; Try again on error. */
export function LcuClientSection({ nav, view }: { nav: DesktopNav; view: LcuView }) {
  const a = view.account
  const region = a && regionLabel(a.platform)
  return (
    <div className="flex flex-col gap-2.5 rounded-[4px] bg-raised-2 px-3 py-2.5">
      <span className="label-caps text-11 text-fg-faint">League client</span>
      {a ? (
        <>
          <div className="flex items-center gap-2.5">
            <ProfileIcon iconId={a.profileIconId} size={36} className="rounded-full!" />
            <div className="min-w-0">
              <b className="block truncate text-14 font-semibold text-fg">
                {a.gameName}
                <span className="text-fg-faint">#{a.tagLine}</span>
              </b>
              <span className="text-12 text-fg-faint">
                {region ? `${region} · ` : ''}Level {a.summonerLevel}
              </span>
            </div>
          </div>
          {view.kind === 'offline' && (
            <p className="text-12 text-fg-sub">towerdive still treats this account as you.</p>
          )}
        </>
      ) : view.kind === 'error' ? (
        <>
          <p className="text-13 text-fg-sub">Restarting League usually fixes it.</p>
          <div>
            <Button variant="outline" className="h-7 px-2.5 text-12" onClick={nav.reconnect}>
              <RefreshCw aria-hidden="true" />
              Try again
            </Button>
          </div>
        </>
      ) : (
        <p className="text-13 text-fg-sub">
          {view.kind === 'off'
            ? 'Open League and towerdive connects on its own.'
            : 'Your League account shows here in a moment.'}
        </p>
      )}
      <Toggle
        title="Auto-import on lock-in"
        help="Runes, item set and spells for your assigned role when you lock in. No role: the champion's most-played one."
        on={nav.autoImport}
        set={nav.setAutoImport}
      />
      {nav.lastGame && (
        <button
          type="button"
          onClick={() => {
            nav.setMenuOpen(false)
            nav.lastGame?.open()
          }}
          className="-mx-1.5 flex min-h-11 cursor-pointer items-center gap-2 rounded-[4px] px-1.5 text-left hover:bg-seam"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-13 font-semibold text-fg">Last game summary</span>
            <span className="block truncate text-12 text-fg-faint">{nav.lastGame.label}</span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-fg-faint" aria-hidden="true" />
        </button>
      )}
      <Toggle
        title="Auto-open live game"
        help="Opens your live game when it loads in, from Home or your profile. Elsewhere a banner offers it."
        on={nav.autoOpenLive}
        set={nav.setAutoOpenLive}
      />
      <Toggle
        title="Open game summary when a game ends"
        help="From Home, your profile or your live game. Elsewhere a toast offers it."
        on={nav.autoOpenSummary}
        set={nav.setAutoOpenSummary}
      />
      <Toggle
        title="Auto-accept ready checks"
        help="Accepts 2s after it pops; Decline in the toast, or in the League client if you miss it."
        on={nav.autoAccept}
        set={nav.setAutoAccept}
      />
      <Toggle
        title="Queue again after a game"
        help="Same queue, when you lead the party. Skips customs, practice tool, dodges and remakes."
        on={nav.autoRequeue}
        set={nav.setAutoRequeue}
      />
      <Toggle
        title="Auto-hover picks and bans"
        help="Your list for your assigned position; no position hovers nothing. Never locks in."
        on={nav.autoHover}
        set={nav.setAutoHover}
      />
      <Toggle title="Quiet in game" help="Holds all toasts until the game ends." on={nav.quiet} set={nav.setQuiet} />
    </div>
  )
}

function Toggle({ title, help, on, set }: { title: string; help: string; on: boolean; set: (on: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-3 pt-2.5 seam-t">
      <div>
        <div className="text-13 font-semibold text-fg">{title}</div>
        <div className="text-12 text-fg-faint">{help}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={title}
        onClick={() => set(!on)}
        className={cn(
          'relative mt-0.5 h-5 w-9 shrink-0 cursor-pointer rounded-[10px] after:absolute after:top-[3px] after:left-[3px] after:size-3.5 after:rounded-full after:transition-transform after:duration-150 after:ease-out',
          on ? 'bg-accent after:translate-x-4 after:bg-accent-ink' : 'bg-seam after:bg-fg-faint',
        )}
      />
    </div>
  )
}
