import { type ReactNode, useEffect, useState } from 'react'
import { useAccount } from '../account/account-context.tsx'
import { AccountSection } from '../account/account-section.tsx'
import { useDesktopNav } from '../client/lcu-status.tsx'
import { Panel } from '../components/panel.tsx'
import { cn } from '../lib/utils.ts'
import { TopNav } from '../profile/nav.tsx'
import { StatsFooter } from '../stats/page-shell.tsx'
import { themeName } from '../themes/registry.ts'
import { useTheme } from '../themes/theme.tsx'
import type { Navigate } from '../tiers/parts.tsx'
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
}

/** Same switch as the League client menu's auto-import. */
function Switch({
  checked,
  label,
  onChange,
  disabled,
}: {
  checked: boolean
  label: string
  onChange?: ((on: boolean) => void) | undefined
  disabled?: boolean | undefined
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={cn(
        'relative mt-0.5 h-5 w-9 shrink-0 cursor-pointer rounded-[10px] after:absolute after:top-[3px] after:left-[3px] after:size-3.5 after:rounded-full after:transition-transform after:duration-150 after:ease-out disabled:cursor-default',
        checked ? 'bg-accent after:translate-x-4 after:bg-accent-ink' : 'bg-seam after:bg-fg-faint',
      )}
    />
  )
}

export function SettingsRow({ row }: { row: SettingsRowDef }) {
  return (
    <div
      className={cn(
        'flex items-start justify-between gap-3 py-3 not-first:seam-t first:pt-0 last:pb-0',
        row.soon && 'opacity-60',
      )}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-14 font-semibold text-fg">
          {row.label}
          {row.soon && (
            <span className="rounded-[3px] px-1 label-caps text-10 leading-[15px] text-fg-faint seam">Soon</span>
          )}
          {row.badge && (
            <span className="rounded-[3px] bg-accent/15 px-1 label-caps text-10 leading-[15px] text-accent">
              {row.badge}
            </span>
          )}
        </div>
        <p className="max-w-[60ch] text-12 text-fg-sub">{row.description}</p>
        {row.hint && <p className="mt-1 text-12 text-fg-faint">{row.hint}</p>}
      </div>
      <Switch checked={row.checked} label={row.label} onChange={row.onChange} disabled={row.soon || !row.onChange} />
    </div>
  )
}

function Appearance() {
  const desktop = useDesktopNav()
  const { auto } = useTheme()
  return (
    <div className="p-4">
      <h3 className="text-14 font-semibold">Theme</h3>
      <p className="mt-0.5 mb-3 max-w-[60ch] text-13 text-fg-sub">
        Restyles the site and app on this device. Win and loss always keep their shapes.
      </p>
      <ThemePicker />
      {desktop && (
        <div className="mt-4 pt-3 seam-t">
          <SettingsRow
            row={{
              id: 'auto-theme',
              label: 'Match champion region',
              description:
                'Switches to the region of the champion you pick in champ select, back to your theme after the game. Off by default.',
              checked: desktop.nav.autoTheme,
              onChange: desktop.nav.setAutoTheme,
              badge: auto ? `Auto · ${themeName(auto)}` : undefined,
            }}
          />
        </div>
      )}
    </div>
  )
}

/** Desktop-app-only rows (empty on the web). */
export function useDesktopSettingsRows(): SettingsRowDef[] {
  const desktop = useDesktopNav()
  if (!desktop) return []
  const { nav } = desktop
  return [
    {
      id: 'auto-import',
      label: 'Auto-import on lock-in',
      description: 'Imports runes, items and spells for your assigned role when you lock in. Off by default.',
      hint: 'Also in the League client menu, top right.',
      checked: nav.autoImport,
      onChange: nav.setAutoImport,
    },
    {
      id: 'auto-open-live',
      label: 'Auto-open live game',
      description:
        'Opens your live game when it loads in, from Home or your profile. Elsewhere a banner offers it. On by default.',
      hint: 'Also in the League client menu, top right.',
      checked: nav.autoOpenLive,
      onChange: nav.setAutoOpenLive,
    },
    {
      id: 'auto-open-summary',
      label: 'Open game summary when a game ends',
      description:
        'Opens the summary and share card for the game you just played, from Home, your profile or your live game. Elsewhere a toast offers it. On by default.',
      hint: 'Also in the League client menu, top right.',
      checked: nav.autoOpenSummary,
      onChange: nav.setAutoOpenSummary,
    },
  ]
}

/** The sections every surface shows: Appearance, Desktop app inside the desktop app, Account while signed in. */
export function useSettingsSections(): SettingsSection[] {
  const rows = useDesktopSettingsRows()
  const { account } = useAccount()
  return [
    { id: 'appearance', title: 'Appearance', content: <Appearance /> },
    ...(rows.length
      ? [
          {
            id: 'desktop',
            title: 'Desktop app',
            content: (
              <div className="p-4">
                {rows.map((r) => (
                  <SettingsRow key={r.id} row={r} />
                ))}
              </div>
            ),
          },
        ]
      : []),
    ...(account
      ? [{ id: 'account', title: 'Account', content: <AccountSection account={account} />, bare: true }]
      : []),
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
  // "/settings#settings-account" (the menu's "All favourites ›") lands on that section.
  const ids = sections.map((s) => s.id).join()
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the section list changes (Account appears)
  useEffect(() => {
    const id = window.location.hash.replace(/^#settings-/, '')
    if (id && sections.some((s) => s.id === id)) go(id)
  }, [ids])
  return (
    <div className="min-h-dvh">
      <TopNav onNavigate={onNavigate} />
      <main className="mx-auto max-w-[1200px] px-4 pt-4 pb-6 md:px-10 md:pt-6">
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
      <StatsFooter />
    </div>
  )
}
