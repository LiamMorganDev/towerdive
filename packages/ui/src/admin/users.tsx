import type { AdminUserRow, AdminUsersQuery } from '@towerdive/shared'
import { ADMIN_USERS_PAGE_SIZE } from '@towerdive/shared'
import { Search, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PROVIDER_NAME } from '../account/provider-marks.tsx'
import { Button } from '../components/button.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { cn } from '../lib/utils.ts'
import { AppLink, type Navigate } from '../tiers/parts.tsx'
import { useAdminApi } from './api.ts'
import { COPY } from './copy.ts'
import { dayMonth, num, plural, relative } from './format.ts'
import { Chip, EmptyBlock, ErrorBlock, inputClass, PageHead, UserAvatar } from './parts.tsx'
import { useQuery } from './use-query.ts'

export type UsersQuery = Partial<AdminUsersQuery>
export const riotText = (u: AdminUserRow['primary']) => (u ? `${u.riotId.gameName}#${u.riotId.tagLine}` : null)
const userHref = (id: string) => `/admin/users/${encodeURIComponent(id)}`

const sortLabel = { joined: 'Newest first', active: 'Last active' } as const
type Sort = NonNullable<AdminUsersQuery['sort']>
type Dir = 'asc' | 'desc'
/** Mirrors the API default: name A→Z, every other column biggest/newest first. */
const defaultDir = (s: Sort): Dir => (s === 'name' ? 'asc' : 'desc')
type OnSort = (s: Sort) => void

function SortHead({
  label,
  sort,
  current,
  dir,
  onSort,
}: {
  label: string
  sort: Sort
  current: Sort
  dir: Dir
  onSort: OnSort
}) {
  const on = current === sort
  return (
    <th
      scope="col"
      aria-sort={on ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}
      className="px-2.5 py-2 text-left label-caps text-11 whitespace-nowrap text-fg-faint"
    >
      <button
        type="button"
        onClick={() => onSort(sort)}
        className={cn('min-h-6 cursor-pointer rounded-[3px] uppercase', on && 'text-fg')}
      >
        {label}
        {on && <span aria-hidden="true"> {dir === 'asc' ? '↑' : '↓'}</span>}
      </button>
    </th>
  )
}

function Plain({ children, className }: { children: string; className?: string }) {
  return (
    <th
      scope="col"
      className={cn('px-2.5 py-2 text-left label-caps text-11 whitespace-nowrap text-fg-faint', className)}
    >
      {children}
    </th>
  )
}

function UserName({ u, onNavigate }: { u: AdminUserRow; onNavigate: Navigate }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5 font-semibold">
      <UserAvatar name={u.displayName} url={u.avatarUrl} size={26} />
      <AppLink
        href={userHref(u.id)}
        onNavigate={onNavigate}
        className="min-w-0 truncate rounded-[3px] hover:text-accent"
        title={u.displayName}
      >
        {u.displayName}
      </AppLink>
      {u.isAdmin && <Chip accent>Admin</Chip>}
    </span>
  )
}

function Table({
  rows,
  sort,
  dir,
  onSort,
  onNavigate,
}: {
  rows: AdminUserRow[]
  sort: Sort
  dir: Dir
  onSort: OnSort
  onNavigate: Navigate
}) {
  const td = 'px-2.5 py-1.5 align-middle'
  const head = (label: string, key: Sort) => (
    <SortHead label={label} sort={key} current={sort} dir={dir} onSort={onSort} />
  )
  return (
    <div className="overflow-x-auto rounded-fc bg-raised seam max-md:hidden">
      <table className="w-full min-w-[960px] border-collapse text-[13.5px]">
        <thead className="bg-raised-2">
          <tr>
            {head('User', 'name')}
            <Plain>Sign-in</Plain>
            <Plain>Email</Plain>
            <Plain>Primary Riot account</Plain>
            {head('Links', 'links')}
            {head('Favs', 'favs')}
            {head('Joined', 'joined')}
            {head('Last active', 'active')}
            {head('Sessions', 'sessions')}
          </tr>
        </thead>
        <tbody>
          {rows.map((u) => (
            <tr
              key={u.id}
              onClick={(e) => {
                // The name link handles its own clicks (and ctrl/middle-click → new tab); the row only adds the rest.
                if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
                if ((e.target as HTMLElement).closest('a')) return
                onNavigate(userHref(u.id))
              }}
              className="cursor-pointer not-last:seam-b hover:bg-raised-2"
            >
              <td className={cn(td, 'max-w-[220px]')}>
                <UserName u={u} onNavigate={onNavigate} />
              </td>
              <td className={td}>
                <span className="flex gap-1">
                  {u.providers.map((p) => (
                    <Chip key={p}>{PROVIDER_NAME[p]}</Chip>
                  ))}
                </span>
              </td>
              <td className={cn(td, 'max-w-[200px] truncate text-fg-sub')} title={u.email ?? undefined}>
                {u.email ?? '—'}
              </td>
              <td className={cn(td, 'max-w-[200px] truncate')} title={riotText(u.primary) ?? undefined}>
                {riotText(u.primary) ?? <span className="text-fg-faint">None linked</span>}
              </td>
              <td className={td}>{u.links}</td>
              <td className={td}>{u.favourites}</td>
              <td className={cn(td, 'whitespace-nowrap text-fg-sub')}>{dayMonth(u.createdAt)}</td>
              <td className={cn(td, 'whitespace-nowrap text-fg-sub')}>
                {u.lastActiveAt ? relative(u.lastActiveAt) : '—'}
              </td>
              <td className={td}>{u.sessions}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Phone: two-line rows (name + Admin chip / "Riot ID · provider · joined", last active on the right). */
function Rows({ rows, onNavigate }: { rows: AdminUserRow[]; onNavigate: Navigate }) {
  return (
    <ul className="rounded-fc bg-raised px-3.5 py-1 seam md:hidden">
      {rows.map((u) => (
        <li key={u.id} className="not-last:seam-b">
          <AppLink href={userHref(u.id)} onNavigate={onNavigate} className="flex items-center gap-2.5 py-3">
            <UserAvatar name={u.displayName} url={u.avatarUrl} size={26} />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 font-semibold">
                <span className="truncate" title={u.displayName}>
                  {u.displayName}
                </span>
                {u.isAdmin && <Chip accent>Admin</Chip>}
              </span>
              <span
                className="block truncate text-12 text-fg-faint"
                title={`${riotText(u.primary) ?? 'No Riot account'} · ${u.email ?? ''}`.replace(/ · $/, '')}
              >
                {riotText(u.primary) ?? 'No Riot account'} · {u.providers.map((p) => PROVIDER_NAME[p]).join(' + ')} ·
                joined {dayMonth(u.createdAt)}
              </span>
            </span>
            <span className="shrink-0 text-12 text-fg-faint">{u.lastActiveAt ? relative(u.lastActiveAt) : '—'}</span>
          </AppLink>
        </li>
      ))}
    </ul>
  )
}

/** Users (decision 6): dense table, search, sort, 50 per page. The query lives in the URL (`query` / `onQuery`). */
export function UsersView({
  query,
  onQuery,
  onNavigate,
}: {
  query: UsersQuery
  onQuery: (q: UsersQuery) => void
  onNavigate: Navigate
}) {
  const api = useAdminApi()
  const { q = '', sort = 'joined', page = 1 } = query
  const dir: Dir = query.dir ?? defaultDir(sort)
  const onSort: OnSort = (s) =>
    onQuery({ ...query, sort: s, dir: s === sort ? (dir === 'asc' ? 'desc' : 'asc') : defaultDir(s), page: 1 })
  const [text, setText] = useState(q)
  useEffect(() => setText(q), [q])
  // Debounced: typing 'tilt' is one request, not four.
  useEffect(() => {
    if (text.trim() === q) return
    const t = setTimeout(() => onQuery({ ...query, q: text.trim() || undefined, page: 1 }), 300)
    return () => clearTimeout(t)
  }, [text, q, query, onQuery])
  const res = useQuery(`users:${q}:${sort}:${dir}:${page}`, () => api.users({ q: q || undefined, sort, dir, page }))
  const d = res.data
  const from = d ? (page - 1) * ADMIN_USERS_PAGE_SIZE + 1 : 0
  const to = d ? from + d.rows.length - 1 : 0
  const head = (
    <PageHead title="Users" aside={d && `${plural(d.total, 'user')} · ${num(d.newThisWeek)} new this week`} />
  )
  return (
    <>
      {head}
      <div className="mb-3.5 flex flex-wrap gap-2.5">
        <label className="relative min-w-[260px] flex-1">
          <span className="sr-only">Search users</span>
          <Search aria-hidden="true" className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-faint" />
          <input
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Search name, email or Riot ID"
            className={cn(inputClass, 'pl-8')}
          />
        </label>
        <label className="contents">
          <span className="sr-only">Sort</span>
          <select
            value={sort in sortLabel && dir === defaultDir(sort) ? sort : ''}
            onChange={(e) => onQuery({ ...query, sort: e.target.value as Sort, dir: undefined, page: 1 })}
            className={cn(inputClass, 'w-auto')}
          >
            <option value="" disabled hidden>
              Sorted by column
            </option>
            {(Object.keys(sortLabel) as (keyof typeof sortLabel)[]).map((k) => (
              <option key={k} value={k}>
                {sortLabel[k]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {res.loading && !d ? (
        <div role="status" aria-busy="true" className="grid gap-2">
          <span className="sr-only">Loading users</span>
          {Array.from({ length: 8 }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholders
            <Skeleton key={i} className="h-10 w-full rounded-fc" />
          ))}
        </div>
      ) : !d ? (
        <ErrorBlock copy={COPY.users.error} onRetry={res.refetch} />
      ) : d.rows.length === 0 ? (
        <EmptyBlock icon={<Users />} copy={q || page > 1 ? COPY.users.none : COPY.users.empty} />
      ) : (
        <div aria-busy={res.stale} className={cn('transition-opacity', res.stale && 'opacity-60')}>
          <Table rows={d.rows} sort={sort} dir={dir} onSort={onSort} onNavigate={onNavigate} />
          <Rows rows={d.rows} onNavigate={onNavigate} />
          <div className="mt-3 flex items-center justify-between text-14 text-fg-sub">
            <span>
              {num(from)}–{num(to)} of {num(d.total)}
            </span>
            <span className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                className="max-md:h-11"
                disabled={page <= 1}
                onClick={() => onQuery({ ...query, page: page - 1 })}
              >
                Prev
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="max-md:h-11"
                disabled={to >= d.total}
                onClick={() => onQuery({ ...query, page: page + 1 })}
              >
                Next
              </Button>
            </span>
          </div>
        </div>
      )}
    </>
  )
}
