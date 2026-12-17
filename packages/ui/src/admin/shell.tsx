import { Bug, Eye, House, List, Radar, Server, SlidersHorizontal, Tag, Users, UsersRound } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '../lib/utils.ts'
import { TopNav } from '../profile/nav.tsx'
import { AppLink, type Navigate } from '../tiers/parts.tsx'
import { type AdminVersions, AdminVersionsContext, hintClass, inputClass } from './parts.tsx'

export const ADMIN_SECTIONS = [
  { id: 'overview', label: 'Overview', href: '/admin', Icon: House, group: 'Monitor' },
  { id: 'system', label: 'System', href: '/admin/system', Icon: Server, group: 'Monitor' },
  { id: 'crawler', label: 'Crawler', href: '/admin/crawler', Icon: Radar, group: 'Monitor' },
  { id: 'sentry', label: 'Sentry', href: '/admin/sentry', Icon: Bug, group: 'Monitor' },
  { id: 'visitors', label: 'Visitors', href: '/admin/visitors', Icon: Eye, group: 'Monitor' },
  { id: 'users', label: 'Users', href: '/admin/users', Icon: Users, group: 'People' },
  { id: 'squads', label: 'Squads', href: '/admin/squads', Icon: UsersRound, group: 'People' },
  { id: 'audit', label: 'Audit log', href: '/admin/audit', Icon: List, group: 'People' },
  { id: 'settings', label: 'Settings', href: '/admin/settings', Icon: SlidersHorizontal, group: 'Configure' },
  { id: 'releases', label: 'Releases', href: '/admin/releases', Icon: Tag, group: 'Configure' },
] as const
export type AdminSection = (typeof ADMIN_SECTIONS)[number]['id']

/** The section a pathname belongs to (user detail belongs to Users). */
export function sectionOf(pathname: string): AdminSection {
  const p = pathname.replace(/\/+$/, '')
  return (
    ADMIN_SECTIONS.find((s) => s.href !== '/admin' && (p === s.href || p.startsWith(`${s.href}/`)))?.id ?? 'overview'
  )
}

/**
 * Admin frame: the site navbar, a sticky grouped sidebar (decision 1), and on a phone one section `<select>` at the top
 * of the content (decision 2). Visitors runs edge to edge: no padding, its panel fills the rest of the screen.
 */
export function AdminShell({
  current,
  versions,
  onNavigate,
  children,
}: {
  current: AdminSection
  versions: AdminVersions
  onNavigate: Navigate
  children: ReactNode
}) {
  const bleed = current === 'visitors'
  return (
    <AdminVersionsContext value={versions}>
      {/* A column, so a page can fill what's left under the navbar (and the site banner when it's on). */}
      <div className="flex min-h-dvh flex-col">
        <TopNav onNavigate={onNavigate} adminChip />
        <div className="mx-auto grid w-full max-w-[1440px] flex-1 lg:grid-cols-[220px_minmax(0,1fr)]">
          <aside className="flex flex-col px-3 py-5 max-lg:hidden">
            <nav aria-label="Admin" className="sticky top-(--nav-h) flex flex-col gap-0.5">
              {ADMIN_SECTIONS.map((s, i) => {
                const heading = ADMIN_SECTIONS[i - 1]?.group !== s.group
                return (
                  <div key={s.id} className="contents">
                    {heading && (
                      <div className="mx-2.5 mt-3.5 mb-1 label-caps text-11 text-fg-faint first:mt-0">{s.group}</div>
                    )}
                    <AppLink
                      href={s.href}
                      onNavigate={onNavigate}
                      aria-current={current === s.id ? 'page' : undefined}
                      className={cn(
                        'flex h-[38px] items-center gap-2.5 rounded-fc px-2.5 font-medium transition-colors duration-150',
                        current === s.id
                          ? 'bg-accent/10 text-fg [&_svg]:text-accent'
                          : 'text-fg-sub hover:bg-raised hover:text-fg',
                      )}
                    >
                      <s.Icon aria-hidden="true" className="size-4 shrink-0" />
                      {s.label}
                    </AppLink>
                  </div>
                )
              })}
            </nav>
            {/* Pinned to the bottom of the screen however tall the page or the banner above is. */}
            {versions && (
              <p className={cn('sticky bottom-0 mt-auto bg-ground px-2.5 py-2', hintClass)}>
                Site {versions.site.replace(/^v?/, 'v')}
                {versions.desktop && ` · Desktop ${versions.desktop.replace(/^v?/, 'v')}`}
              </p>
            )}
          </aside>
          <main className={cn('flex min-w-0 flex-col', !bleed && 'px-4 pt-4 pb-24 lg:px-8 lg:pt-6')}>
            <div className={cn('mb-4 lg:hidden', bleed && 'mb-0 px-4 py-4')}>
              <label className="contents">
                <span className="sr-only">Section</span>
                <select
                  value={current}
                  onChange={(e) => {
                    const s = ADMIN_SECTIONS.find((x) => x.id === e.target.value)
                    if (s) onNavigate(s.href)
                  }}
                  className={cn(inputClass, 'text-16')}
                >
                  {ADMIN_SECTIONS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className={bleed ? 'flex flex-1 flex-col' : undefined}>{children}</div>
          </main>
        </div>
      </div>
    </AdminVersionsContext>
  )
}
