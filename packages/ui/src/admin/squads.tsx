import type { AdminSquadRow } from '@towerdive/shared'
import { ArrowLeftRight, Ellipsis, Eye, Pencil, Search, Trash2, UserPlus, UsersRound } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { useEffect, useMemo, useRef, useState } from 'react'
import { regionOf } from '../account/avatar.tsx'
import { Button } from '../components/button.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { cn } from '../lib/utils.ts'
import { SquadIcon } from '../squads/squad-icon.tsx'
import { AppLink, type Navigate } from '../tiers/parts.tsx'
import { useAdminApi } from './api.ts'
import { COPY } from './copy.ts'
import { dayMonth, num, plural } from './format.ts'
import { EmptyBlock, ErrorBlock, inputClass, PageHead } from './parts.tsx'
import {
  AddMemberDialog,
  adminMenuContent,
  adminMenuItem,
  DeleteSquadDialog,
  RenameSquadDialog,
  TransferOwnerDialog,
} from './squad-dialogs.tsx'
import { useQuery } from './use-query.ts'

export type SquadsQuery = { q?: string | undefined }
type Sort = 'name' | 'owner' | 'members' | 'games' | 'created'
type Dir = 'asc' | 'desc'
type RowAction = 'rename' | 'add' | 'transfer' | 'delete'

const squadHref = (id: string) => `/admin/squads/${encodeURIComponent(id)}`
const userHref = (id: string) => `/admin/users/${encodeURIComponent(id)}`
const defaultDir = (s: Sort): Dir => (s === 'name' || s === 'owner' ? 'asc' : 'desc')

function sortRows(rows: AdminSquadRow[], sort: Sort, dir: Dir): AdminSquadRow[] {
  const m = dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    switch (sort) {
      case 'name':
        return a.name.localeCompare(b.name) * m
      case 'owner':
        return a.ownerName.localeCompare(b.ownerName) * m
      case 'members':
        return (a.memberCount - b.memberCount) * m
      case 'games':
        return (a.gamesTogether - b.gamesTogether) * m
      default:
        return (Date.parse(a.createdAt) - Date.parse(b.createdAt)) * m
    }
  })
}

function SortHead({
  label,
  sort,
  current,
  dir,
  onSort,
  className,
}: {
  label: string
  sort: Sort
  current: Sort
  dir: Dir
  onSort: (s: Sort) => void
  className?: string
}) {
  const on = current === sort
  return (
    <th
      scope="col"
      aria-sort={on ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={cn('px-2.5 py-2 text-left label-caps text-11 whitespace-nowrap text-fg-faint', className)}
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

function RowMenu({
  s,
  onNavigate,
  onAction,
}: {
  s: AdminSquadRow
  onNavigate: Navigate
  onAction: (action: RowAction, squad: AdminSquadRow, trigger: HTMLElement | null) => void
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button
          ref={trigger}
          variant="ghost"
          size="sm"
          aria-label={`Actions for ${s.name}`}
          className="size-8 px-0 text-fg-sub hover:text-fg max-md:size-11"
        >
          <Ellipsis aria-hidden="true" />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={4} className={adminMenuContent}>
          <DropdownMenu.Item className={adminMenuItem} onSelect={() => onNavigate(squadHref(s.id))}>
            <Eye aria-hidden="true" />
            View
          </DropdownMenu.Item>
          <DropdownMenu.Item className={adminMenuItem} onSelect={() => onAction('rename', s, trigger.current)}>
            <Pencil aria-hidden="true" />
            Rename
          </DropdownMenu.Item>
          <DropdownMenu.Item className={adminMenuItem} onSelect={() => onAction('add', s, trigger.current)}>
            <UserPlus aria-hidden="true" />
            Add member
          </DropdownMenu.Item>
          <DropdownMenu.Item className={adminMenuItem} onSelect={() => onAction('transfer', s, trigger.current)}>
            <ArrowLeftRight aria-hidden="true" />
            Transfer owner
          </DropdownMenu.Item>
          <DropdownMenu.Item
            className={cn(adminMenuItem, 'text-loss')}
            onSelect={() => onAction('delete', s, trigger.current)}
          >
            <Trash2 aria-hidden="true" />
            Delete squad
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

function Table({
  rows,
  sort,
  dir,
  onSort,
  onNavigate,
  onAction,
}: {
  rows: AdminSquadRow[]
  sort: Sort
  dir: Dir
  onSort: (s: Sort) => void
  onNavigate: Navigate
  onAction: (action: RowAction, squad: AdminSquadRow, trigger: HTMLElement | null) => void
}) {
  const td = 'px-2.5 py-2 align-middle'
  return (
    <div className="overflow-x-auto rounded-fc bg-raised seam max-md:hidden">
      <table className="w-full min-w-[680px] border-collapse text-[13.5px]">
        <thead className="bg-raised-2">
          <tr>
            <SortHead label="Squad" sort="name" current={sort} dir={dir} onSort={onSort} />
            <SortHead label="Owner" sort="owner" current={sort} dir={dir} onSort={onSort} />
            <SortHead label="Members" sort="members" current={sort} dir={dir} onSort={onSort} className="text-right" />
            <SortHead
              label="Games"
              sort="games"
              current={sort}
              dir={dir}
              onSort={onSort}
              className="text-right max-sm:hidden"
            />
            <SortHead label="Created" sort="created" current={sort} dir={dir} onSort={onSort} />
            <th scope="col" className="w-11 px-2.5 py-2">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr
              key={s.id}
              onClick={(e) => {
                if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
                if ((e.target as HTMLElement).closest('a,button,[role="menu"]')) return
                onNavigate(squadHref(s.id))
              }}
              className="cursor-pointer not-last:seam-b hover:bg-raised-2"
            >
              <td className={cn(td, 'max-w-[260px]')}>
                <span className="flex min-w-0 items-center gap-2.5 font-semibold">
                  <SquadIcon iconId={s.effectiveIconId} name={s.name} size={24} />
                  <AppLink
                    href={squadHref(s.id)}
                    onNavigate={onNavigate}
                    className="min-w-0 truncate rounded-[3px] hover:text-accent"
                    title={s.name}
                  >
                    {s.name}
                  </AppLink>
                </span>
              </td>
              <td className={cn(td, 'max-w-[200px] truncate')}>
                <AppLink
                  href={userHref(s.ownerId)}
                  onNavigate={onNavigate}
                  className="rounded-[3px] text-fg-sub hover:text-accent"
                  title={s.ownerName}
                >
                  {s.ownerName}
                </AppLink>
              </td>
              <td className={cn(td, 'text-right tabular-nums')}>{num(s.memberCount)}</td>
              <td className={cn(td, 'text-right tabular-nums max-sm:hidden', s.gamesTogether === 0 && 'text-fg-faint')}>
                {num(s.gamesTogether)}
              </td>
              <td className={cn(td, 'whitespace-nowrap text-fg-sub')}>{dayMonth(s.createdAt)}</td>
              <td className={cn(td, 'text-right')}>
                <RowMenu s={s} onNavigate={onNavigate} onAction={onAction} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Phone: two-line rows (name + owner / members · region · games · created) with ⋯ menu on the right. */
function Rows({
  rows,
  onNavigate,
  onAction,
}: {
  rows: AdminSquadRow[]
  onNavigate: Navigate
  onAction: (action: RowAction, squad: AdminSquadRow, trigger: HTMLElement | null) => void
}) {
  return (
    <ul className="rounded-fc bg-raised px-3.5 py-1 seam md:hidden">
      {rows.map((s) => (
        <li key={s.id} className="flex items-center gap-2 py-2.5 not-last:seam-b">
          <AppLink href={squadHref(s.id)} onNavigate={onNavigate} className="flex min-w-0 flex-1 items-center gap-2.5">
            <SquadIcon iconId={s.effectiveIconId} name={s.name} size={28} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">
                {s.name} <span className="font-normal text-12 text-fg-faint">by {s.ownerName}</span>
              </span>
              <span className="block truncate text-12 text-fg-faint">
                {plural(s.memberCount, 'member')} · {regionOf(s.platform)} · {plural(s.gamesTogether, 'game')} together
                · created {dayMonth(s.createdAt)}
              </span>
            </span>
          </AppLink>
          <RowMenu s={s} onNavigate={onNavigate} onAction={onAction} />
        </li>
      ))}
    </ul>
  )
}

/** Admin squads list (decision 24): searchable table with ⋯ menu and action dialogs. */
export function SquadsView({
  query,
  onQuery,
  onNavigate,
}: {
  query: SquadsQuery
  onQuery: (q: SquadsQuery) => void
  onNavigate: Navigate
}) {
  const api = useAdminApi()
  const q = query.q ?? ''
  const [text, setText] = useState(q)
  const [sort, setSort] = useState<Sort>('created')
  const [dir, setDir] = useState<Dir>('desc')
  const [pending, setPending] = useState<{ action: RowAction; squad: AdminSquadRow } | null>(null)
  const returnFocusRef = useRef<HTMLElement | null>(null)

  useEffect(() => setText(q), [q])
  useEffect(() => {
    if (text.trim() === q) return
    const t = setTimeout(() => onQuery({ q: text.trim() || undefined }), 300)
    return () => clearTimeout(t)
  }, [text, q, onQuery])

  const res = useQuery(`squads:${q}`, () => api.listAdminSquads(q || undefined))
  const d = res.data

  const onSort = (s: Sort) => {
    if (s === sort) setDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))
    else {
      setSort(s)
      setDir(defaultDir(s))
    }
  }

  const onAction = (action: RowAction, squad: AdminSquadRow, trigger: HTMLElement | null) => {
    returnFocusRef.current = trigger
    setPending({ action, squad })
  }

  const sorted = useMemo(() => (d ? sortRows(d.rows, sort, dir) : []), [d, sort, dir])

  return (
    <>
      <PageHead title="Squads" aside={d && plural(d.total, 'squad')} />
      <div className="mb-3.5 flex flex-wrap gap-2.5">
        <label className="relative min-w-[260px] flex-1 max-w-[360px]">
          <span className="sr-only">Search squads</span>
          <Search aria-hidden="true" className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-faint" />
          <input
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Search name, owner, member"
            className={cn(inputClass, 'pl-8')}
          />
        </label>
      </div>
      {res.loading && !d ? (
        <div role="status" aria-busy="true" className="grid gap-2">
          <span className="sr-only">Loading squads</span>
          {Array.from({ length: 6 }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholders
            <Skeleton key={i} className="h-10 w-full rounded-fc" />
          ))}
        </div>
      ) : !d ? (
        <ErrorBlock copy={COPY.squads.error} onRetry={res.refetch} />
      ) : d.rows.length === 0 ? (
        <EmptyBlock icon={<UsersRound />} copy={q ? COPY.squads.none : COPY.squads.empty} />
      ) : (
        <div aria-busy={res.stale} className={cn('transition-opacity', res.stale && 'opacity-60')}>
          <Table rows={sorted} sort={sort} dir={dir} onSort={onSort} onNavigate={onNavigate} onAction={onAction} />
          <Rows rows={sorted} onNavigate={onNavigate} onAction={onAction} />
        </div>
      )}

      <RenameSquadDialog
        squad={pending?.action === 'rename' ? pending.squad : null}
        onClose={() => setPending(null)}
        onDone={res.refetch}
        returnFocus={returnFocusRef}
      />
      <AddMemberDialog
        squad={pending?.action === 'add' ? pending.squad : null}
        onClose={() => setPending(null)}
        onDone={res.refetch}
        returnFocus={returnFocusRef}
      />
      <TransferOwnerDialog
        squad={pending?.action === 'transfer' ? pending.squad : null}
        onClose={() => setPending(null)}
        onDone={res.refetch}
        returnFocus={returnFocusRef}
      />
      <DeleteSquadDialog
        squad={pending?.action === 'delete' ? pending.squad : null}
        onClose={() => setPending(null)}
        onDone={res.refetch}
        returnFocus={returnFocusRef}
      />
    </>
  )
}
