import { Check, Download, Smartphone } from 'lucide-react'
import { RadioGroup } from 'radix-ui'
import { Fragment, type ReactNode, useEffect, useState } from 'react'
import { useAccount } from '../account/account-context.tsx'
import { AccountSection, DangerZone } from '../account/account-section.tsx'
import { DOWNLOAD_URL } from '../account/download-app.tsx'
import { useDesktopNav } from '../client/lcu-status.tsx'
import { UpdatesSettingsStatus } from '../client/updater-ui.tsx'
import { Button } from '../components/button.tsx'
import { Panel } from '../components/panel.tsx'
import { cn } from '../lib/utils.ts'
import { TopNav } from '../profile/nav.tsx'
import { type PwaContextValue, usePwa } from '../pwa/pwa-context.tsx'
import { themeName } from '../themes/registry.ts'
import { useTheme } from '../themes/theme.tsx'
import { type Navigate, Segmented } from '../tiers/parts.tsx'
import { HoverEditor } from './hover-editor.tsx'
import { ThemePicker } from './theme-picker.tsx'

/** One Settings section: a panel with its own nav entry. Accounts adds its section by appending one of these. */
export type SettingsSection = {
  id: string
  title: string
  content: ReactNode
  /** The content brings its own panels (Account) instead of one titled panel. */
  bare?: boolean | undefined
}

/** A switch row. New desktop settings (e.g. live game auto-open) are one more entry in `useDesktopSettingsRows`. */
export type SettingsRowDef = {
  id: string
  label: string
  description: string
  /** Faint line under the description. */
  hint?: string | undefined
  checked: boolean
  onChange?: ((on: boolean) => void) | undefined
  /** Not built yet: dimmed, disabled, "Soon" tag. */
  soon?: boolean | undefined
  /** Live state chip beside the label (e.g. "Auto · Ionia"). */
  badge?: string | undefined
  /** Plain outline chip beside the label for a requirement (e.g. "Borderless / Windowed"). */
  note?: string | undefined
  /** Small picture left of the label column (the skill overlay thumbnail). */
  preview?: ReactNode
  /** Full-width content under the row (the hover editor). */
  extra?: ReactNode
}

/** A labelled run of rows in one panel (Desktop app: Queue · Champ select · In game · After the game). */
export type SettingsGroupDef = { title: string; rows: SettingsRowDef[] }

/** Same switch as the League client menu's auto-import. */
function Switch({
  checked,
  label,
  onChange,
  disabled,
  describedBy,
}: {
  checked: boolean
  label: string
  onChange?: ((on: boolean) => void) | undefined
  disabled?: boolean | undefined
  describedBy?: string | undefined
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={cn(
        'relative mt-0.5 h-5 w-9 shrink-0 cursor-pointer rounded-[10px] after:absolute after:top-[3px] after:left-[3px] after:size-3.5 after:rounded-full after:transition-transform after:duration-150 after:ease-out disabled:cursor-default',
        checked ? 'bg-accent after:translate-x-4 after:bg-accent-ink' : 'bg-seam after:bg-fg-faint',
      )}
    />
  )
}

/** `lead` = first row under a group header (no seam above); unset = first in its container. */
export function SettingsRow({ row, lead }: { row: SettingsRowDef; lead?: boolean | undefined }) {
  const desc = `settings-row-${row.id}-desc`
  const hint = `settings-row-${row.id}-hint`
  return (
    <div
      className={cn(
        'flex items-start justify-between gap-3 py-3 last:pb-0',
        lead === undefined ? 'not-first:seam-t first:pt-0' : lead ? 'pt-0' : 'seam-t',
        row.extra && 'flex-wrap',
        row.soon && 'opacity-60',
      )}
    >
      {row.preview && <div className="mr-1 shrink-0">{row.preview}</div>}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 text-14 font-semibold text-fg">
          {row.label}
          {row.soon && (
            <span className="rounded-[3px] px-1 label-caps text-10 leading-[15px] text-fg-faint seam">Soon</span>
          )}
          {row.badge && (
            <span className="rounded-[3px] bg-accent/15 px-1 label-caps text-10 leading-[15px] text-accent">
              {row.badge}
            </span>
          )}
          {row.note && (
            <span className="rounded-[3px] border border-seam-strong px-1.5 font-label text-11 leading-4 font-semibold tracking-[.06em] text-fg-faint">
              {row.note}
            </span>
          )}
        </div>
        <p id={desc} className="max-w-[60ch] text-12 text-pretty text-fg-sub">
          {row.description}
        </p>
        {row.hint && (
          <p id={hint} className="mt-1 text-12 text-fg-faint">
            {row.hint}
          </p>
        )}
      </div>
      <Switch
        checked={row.checked}
        label={row.label}
        onChange={row.onChange}
        disabled={row.soon || !row.onChange}
        describedBy={row.hint ? `${desc} ${hint}` : desc}
      />
      {row.extra && <div className="-mt-1 basis-full">{row.extra}</div>}
    </div>
  )
}

/** One of the two theme modes (desktop): a radio card. */
function ModeCard({
  value,
  title,
  sub,
  children,
}: {
  value: string
  title: ReactNode
  sub: string
  children?: ReactNode
}) {
  return (
    <RadioGroup.Item
      value={value}
      className="group flex cursor-pointer items-start gap-2.5 rounded-fc bg-raised-2 p-3 text-left text-fg seam transition-colors duration-150 hover:border-seam-strong data-[state=checked]:border-accent data-[state=checked]:shadow-[inset_0_0_0_1px_var(--color-accent)]"
    >
      <span
        aria-hidden="true"
        className="mt-0.5 size-4 shrink-0 rounded-full border-2 border-seam-strong transition-[border] duration-150 group-data-[state=checked]:border-[5px] group-data-[state=checked]:border-accent"
      />
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-2 text-14 font-semibold">{title}</span>
        <span className="block text-12 text-pretty text-fg-sub">{sub}</span>
        {children}
      </span>
    </RadioGroup.Item>
  )
}

function Appearance() {
  const desktop = useDesktopNav()
  const { theme, auto } = useTheme()
  const nav = desktop?.nav
  const on = !!nav?.autoTheme
  const pickId = nav?.lcu.champSelect?.championId
  const champ = pickId ? nav?.champions?.find((c) => c.key === pickId)?.name : undefined
  return (
    <div className="p-4">
      {nav && (
        <RadioGroup.Root
          aria-label="Theme mode"
          value={on ? 'match' : 'mine'}
          onValueChange={(v) => nav.setAutoTheme(v === 'match')}
          className="mb-4 grid grid-cols-2 gap-2.5"
        >
          <ModeCard value="mine" title="Always my theme" sub="The theme you pick below, everywhere." />
          <ModeCard
            value="match"
            title={
              <>
                Match my champion
                {auto && (
                  <span className="rounded-[3px] bg-accent/15 px-1 label-caps text-10 leading-[15px] text-accent">
                    Auto · {themeName(auto)}
                  </span>
                )}
              </>
            }
            sub="Region of your champ select pick, until the game ends."
          >
            {on && (
              <span role="status" className="mt-1.5 flex items-center gap-1.5 text-12 text-fg-sub">
                <span
                  aria-hidden="true"
                  className={cn(
                    'size-2 shrink-0 rounded-full',
                    auto
                      ? 'bg-accent shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-accent)_25%,transparent)]'
                      : 'bg-fg-faint',
                  )}
                />
                {auto ? (
                  <span>
                    Showing <strong className="font-semibold text-fg">{themeName(auto)}</strong>
                    {champ && ` for ${champ}`} · back to {themeName(theme)} after the game
                  </span>
                ) : (
                  'Waiting for champ select'
                )}
              </span>
            )}
          </ModeCard>
        </RadioGroup.Root>
      )}
      <h3 className="text-14 font-semibold">{on ? 'Your theme' : 'Theme'}</h3>
      <p className="mt-0.5 mb-3 max-w-[60ch] text-13 text-fg-sub">
        {on ? 'Used outside champ select and games.' : 'Restyles the site and app on this device.'} Win and loss always
        keep their shapes.
      </p>
      <ThemePicker showing={auto} />
    </div>
  )
}

/** Mini picture of the in-game skill overlay: a game-ish scene, the ability bar, an accent "Q" tile above it. */
function SkillOverlayThumb() {
  return (
    <div
      aria-hidden="true"
      className="relative h-[54px] w-24 overflow-hidden rounded-[4px] bg-[linear-gradient(160deg,#1a2a1a,#16241f)] seam"
    >
      <i className="absolute bottom-1.5 left-1/2 h-[9px] w-11 -translate-x-1/2 rounded-[2px] bg-[#232a33]" />
      <b className="absolute bottom-[18px] left-1/2 size-4 -translate-x-1/2 rounded-[3px] bg-accent text-center font-label text-12 leading-4 font-bold text-accent-ink">
        Q
      </b>
    </div>
  )
}

/** Desktop-app-only rows, grouped by game moment (empty on the web). */
export function useDesktopSettingsGroups(): SettingsGroupDef[] {
  const desktop = useDesktopNav()
  if (!desktop) return []
  const { nav } = desktop
  return [
    {
      title: 'Queue',
      rows: [
        {
          id: 'auto-accept',
          label: 'Auto-accept ready checks',
          description:
            'Accepts the match 2 seconds after it pops; a toast here counts down with Decline. Missed the toast? Decline in the League client. Off by default.',
          checked: nav.autoAccept,
          onChange: nav.setAutoAccept,
        },
      ],
    },
    {
      title: 'Champ select',
      rows: [
        {
          id: 'auto-hover',
          label: 'Auto-hover picks and bans',
          description:
            "Hovers the first champion on your list for your assigned position that isn't banned, taken or unowned; in the ban phase, your first ban nobody has banned or an ally is hovering. No assigned position (blind pick): hovers nothing. Never locks in. Off by default.",
          checked: nav.autoHover,
          onChange: nav.setAutoHover,
          extra: nav.autoHover && (
            <HoverEditor
              lists={nav.hoverLists}
              setLists={nav.setHoverLists}
              champions={nav.champions}
              owned={nav.owned}
            />
          ),
        },
        {
          id: 'auto-open-champ-select',
          label: 'Open champ select companion',
          description:
            'Opens your teams, scout, picks and build when champ select starts; back where you were if it ends early. Skips Arena and custom games. On by default.',
          checked: nav.autoOpenChampSelect,
          onChange: nav.setAutoOpenChampSelect,
        },
        {
          id: 'auto-import',
          label: 'Auto-import on lock-in',
          description: 'Imports runes, items and spells for your assigned role when you lock in. Off by default.',
          checked: nav.autoImport,
          onChange: nav.setAutoImport,
          extra: nav.autoImport && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <span className="text-12 text-fg-sub">Flash on</span>
              <Segmented
                label="Flash key"
                value={nav.flashKey}
                onChange={nav.setFlashKey}
                options={[
                  { value: 'current', label: 'Keep current' },
                  { value: 'D', label: 'D (left)' },
                  { value: 'F', label: 'F (right)' },
                ]}
              />
            </div>
          ),
        },
      ],
    },
    {
      title: 'In game',
      rows: [
        {
          id: 'auto-open-live',
          label: 'Auto-open live game',
          description:
            'Opens your live game when it loads in, from Home or your profile. Elsewhere a banner offers it. On by default.',
          checked: nav.autoOpenLive,
          onChange: nav.setAutoOpenLive,
        },
        {
          id: 'skill-overlay',
          label: 'Level-up skill overlay',
          description:
            'Shows which ability to level when you have a skill point, from the build you imported or the top build for your role. On by default.',
          note: 'Borderless / Windowed',
          preview: <SkillOverlayThumb />,
          checked: nav.skillOverlay,
          onChange: nav.setSkillOverlay,
        },
        {
          id: 'quiet',
          label: 'Quiet in game',
          description:
            "Holds all of towerdive's toasts while a game runs and shows them as they were when it ends. On by default.",
          checked: nav.quiet,
          onChange: nav.setQuiet,
        },
      ],
    },
    {
      title: 'After the game',
      rows: [
        {
          id: 'auto-open-summary',
          label: 'Open game summary when a game ends',
          description:
            'Opens the summary and share card for the game you just played, from Home, your profile or your live game. Elsewhere a toast offers it. On by default.',
          checked: nav.autoOpenSummary,
          onChange: nav.setAutoOpenSummary,
        },
        {
          id: 'auto-requeue',
          label: 'Queue again after a game',
          description:
            'Back in the lobby as party leader, towerdive presses Play again and finds a match in the same queue. Skips customs, practice tool, dodges and remakes. Off by default.',
          checked: nav.autoRequeue,
          onChange: nav.setAutoRequeue,
        },
      ],
    },
  ]
}

function WebAppSection({ pwa }: { pwa: PwaContextValue }) {
  return (
    <div className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-14 font-semibold text-fg">
            towerdive for Windows
            <span className="rounded-[3px] px-1.5 py-0.5 label-caps text-10 leading-none text-fg-faint seam">
              Desktop
            </span>
          </div>
          <p className="mt-1 max-w-[60ch] text-13 text-pretty text-fg-sub">
            One-click rune and item import, live-game scouting in champ select, and post-game debrief against your own
            history.
          </p>
          <p className="mt-1 text-12 text-fg-faint">Windows installer (.exe) · auto-updates</p>
        </div>
        <Button asChild className="shrink-0 max-sm:h-11 max-sm:w-full">
          <a href={DOWNLOAD_URL}>
            <Download aria-hidden="true" />
            Download for Windows
          </a>
        </Button>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4 pt-4 seam-t">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-14 font-semibold text-fg">
            Install web app
            {(pwa.standalone || pwa.installed) && (
              <span className="inline-flex items-center gap-1 rounded-[3px] bg-win/15 px-1.5 py-0.5 label-caps text-10 leading-none text-win">
                <Check aria-hidden="true" className="size-3" />
                Installed
              </span>
            )}
          </div>
          <p className="mt-1 max-w-[60ch] text-13 text-pretty text-fg-sub">
            {pwa.standalone
              ? "You're running towerdive as an installed app. Recently visited profiles, champions, items and runes stay available offline."
              : pwa.canInstall
                ? 'Launch full-screen from your home screen with offline access to recently visited pages and quick-launch icon shortcuts.'
                : pwa.installed
                  ? 'towerdive is installed on this device. Open it from your home screen or app launcher for full-screen mode.'
                  : 'Open towerdive in Chrome, Edge, or Safari on iOS to install it to your home screen for full-screen launch and offline caching.'}
          </p>
        </div>
        {pwa.canInstall && (
          <Button variant="outline" onClick={() => void pwa.install()} className="shrink-0 max-sm:h-11 max-sm:w-full">
            <Smartphone aria-hidden="true" />
            {pwa.platform === 'ios' ? 'Add to Home Screen' : 'Install web app'}
          </Button>
        )}
      </div>
    </div>
  )
}

/** The sections every surface shows: Appearance, Account while signed in, Desktop app inside the desktop app. */
export function useSettingsSections(): SettingsSection[] {
  const desktop = useDesktopNav()
  const groups = useDesktopSettingsGroups()
  const { account } = useAccount()
  const pwa = usePwa()
  const updater = desktop?.nav.updater
  return [
    { id: 'appearance', title: 'Appearance', content: <Appearance /> },
    ...(account
      ? [{ id: 'account', title: 'Account', content: <AccountSection account={account} />, bare: true }]
      : []),
    ...(pwa && !desktop ? [{ id: 'app', title: 'App', content: <WebAppSection pwa={pwa} /> }] : []),
    ...(groups.length
      ? [
          {
            id: 'desktop',
            title: 'Desktop app',
            content: (
              <div className="p-4">
                {groups.map((g, i) => (
                  <Fragment key={g.title}>
                    <h3 className={cn('pb-1.5 label-caps text-11 text-fg-faint', i > 0 && 'pt-4 seam-t')}>{g.title}</h3>
                    {g.rows.map((r, j) => (
                      <SettingsRow key={r.id} row={r} lead={j === 0} />
                    ))}
                  </Fragment>
                ))}
                {updater && (
                  <>
                    <h3 className="pt-4 pb-2 label-caps text-11 text-fg-faint seam-t">Updates</h3>
                    <UpdatesSettingsStatus updater={updater} />
                    <SettingsRow
                      row={{
                        id: 'auto-check-updates',
                        label: 'Check for updates in the background',
                        description: 'Checks every 4 hours while open; holds prompts during League matches.',
                        checked: updater.autoCheck,
                        onChange: updater.setAutoCheck,
                      }}
                    />
                  </>
                )}
              </div>
            ),
          },
        ]
      : []),
    ...(account ? [{ id: 'danger', title: 'Danger zone', content: <DangerZone account={account} />, bare: true }] : []),
  ]
}

/** `/settings` on web and desktop: section nav (left at lg, tabs above on smaller screens) + section panels. */
export function SettingsPage({
  sections,
  onNavigate,
}: {
  sections: SettingsSection[]
  onNavigate?: Navigate | undefined
}) {
  const [active, setActive] = useState(sections[0]?.id)
  const go = (id: string) => {
    setActive(id)
    document.getElementById(`settings-${id}`)?.scrollIntoView({ block: 'start' })
  }
  // "/settings#settings-account" (the menu's "All favourites ›") or "?section=account" (the Connect round trip) lands
  // on that section.
  const ids = sections.map((s) => s.id).join()
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the section list changes (Account appears)
  useEffect(() => {
    const id =
      window.location.hash.replace(/^#settings-/, '') || new URLSearchParams(window.location.search).get('section')
    if (!id || !sections.some((s) => s.id === id)) return
    // After the router's own scroll restoration, which would put the page back at the top.
    const t = setTimeout(() => go(id), 50)
    return () => clearTimeout(t)
  }, [ids])
  return (
    <div className="min-h-dvh">
      <TopNav onNavigate={onNavigate} />
      <main className="mx-auto max-w-[1440px] px-4 pt-4 pb-6 md:px-10 md:pt-6">
        <h1 data-enter="" className="mb-4 font-label text-30 leading-[1.1] font-bold">
          Settings
        </h1>
        <div className="grid gap-4 lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-6">
          <nav aria-label="Settings sections" className="flex gap-1 seam-b lg:flex-col lg:self-start lg:border-b-0">
            {sections.map((s) => (
              <a
                key={s.id}
                href={`#settings-${s.id}`}
                aria-current={active === s.id ? 'true' : undefined}
                onClick={(e) => {
                  e.preventDefault()
                  go(s.id)
                }}
                className={cn(
                  'rounded-fc px-3 py-2 text-14 text-fg-sub no-underline hover:text-fg max-lg:rounded-none max-lg:border-b-2 max-lg:border-transparent',
                  active === s.id && 'text-fg max-lg:border-accent lg:bg-raised',
                )}
              >
                {s.title}
              </a>
            ))}
          </nav>
          <div className="flex min-w-0 flex-col gap-4">
            {sections.map((s) => (
              <div key={s.id} id={`settings-${s.id}`} className="scroll-mt-20">
                {s.bare ? (
                  <>
                    <h2 className="sr-only">{s.title}</h2>
                    {s.content}
                  </>
                ) : (
                  <Panel title={s.title}>{s.content}</Panel>
                )}
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  )
}
