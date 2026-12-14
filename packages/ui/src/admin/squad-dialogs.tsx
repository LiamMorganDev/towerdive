import {
  type AdminUserRow,
  type Platform,
  ROLE_ORDER,
  type Role,
  SQUAD_NAME_MAX,
  SQUAD_NAME_MIN,
  type Squad,
} from '@towerdive/shared'
import { Search } from 'lucide-react'
import { type RefObject, useEffect, useId, useRef, useState } from 'react'
import { regionOf } from '../account/avatar.tsx'
import { roleLabel } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'
import { useAdminApi } from './api.ts'
import { ConfirmDialog, hintClass, inputClass, labelClass, RadioCard, useAction } from './parts.tsx'

/** Shared menu styles matching admin `system.tsx`. */
export const adminMenuContent =
  'z-50 min-w-[190px] rounded-fc bg-raised-2 p-1.5 seam data-[state=open]:animate-[fc-fade-in_150ms_ease-out]'
export const adminMenuItem =
  'flex h-[38px] max-md:h-11 cursor-pointer items-center gap-2 rounded-[4px] px-2.5 text-14 outline-none data-[disabled]:cursor-default data-[disabled]:text-fg-faint data-[highlighted]:bg-raised [&_svg]:size-4 [&_svg]:shrink-0'

/** Parse "Name#TAG" into trimmed Riot ID parts, or null if malformed. */
export function parseRiotIdInput(raw: string): { gameName: string; tagLine: string } | null {
  const idx = raw.lastIndexOf('#')
  if (idx <= 0) return null
  const gameName = raw.slice(0, idx).trim()
  const tagLine = raw.slice(idx + 1).trim()
  if (gameName.length < 3 || gameName.length > 16) return null
  if (tagLine.length < 3 || tagLine.length > 5) return null
  return { gameName, tagLine }
}

export function RenameSquadDialog({
  squad,
  onClose,
  onDone,
  returnFocus,
}: {
  squad: { id: string; name: string } | null
  onClose: () => void
  onDone: (updated: Squad) => void
  returnFocus?: RefObject<HTMLElement | null>
}) {
  const api = useAdminApi()
  const act = useAction()
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [name, setName] = useState('')
  useEffect(() => {
    setName(squad?.name ?? '')
  }, [squad])

  const trimmed = name.trim()
  const valid =
    squad !== null && trimmed.length >= SQUAD_NAME_MIN && trimmed.length <= SQUAD_NAME_MAX && trimmed !== squad.name

  return (
    <ConfirmDialog
      open={squad !== null}
      onClose={onClose}
      title="Rename squad"
      description={squad ? `Current name: "${squad.name}".` : undefined}
      confirm="Rename"
      busyLabel="Renaming…"
      disabled={!valid}
      busy={act.busy === 'rename'}
      initialFocus={inputRef}
      {...(returnFocus && { returnFocus })}
      onConfirm={async () => {
        if (!squad || !valid) return
        const r = await act.run('rename', () => api.patchAdminSquad(squad.id, { name: trimmed }), {
          ok: (s) => `Renamed squad to "${s.name}"`,
          fail: "Couldn't rename the squad",
          meta: 'Logged',
        })
        if (r.ok) {
          onClose()
          onDone(r.value)
        }
      }}
    >
      <label htmlFor={id} className={cn('mb-1 block', labelClass)}>
        New name
      </label>
      <input
        id={id}
        ref={inputRef}
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={SQUAD_NAME_MAX}
        autoComplete="off"
        className={inputClass}
      />
      <p className={cn('mt-1.5', hintClass)}>
        {SQUAD_NAME_MIN}–{SQUAD_NAME_MAX} characters. Renaming updates the public /squad/ link.
      </p>
    </ConfirmDialog>
  )
}

export function AddMemberDialog({
  squad,
  onClose,
  onDone,
  returnFocus,
}: {
  squad: { id: string; name: string; platform: Platform } | null
  onClose: () => void
  onDone: (updated: Squad) => void
  returnFocus?: RefObject<HTMLElement | null>
}) {
  const api = useAdminApi()
  const act = useAction()
  const idInput = useId()
  const roleId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [riotId, setRiotId] = useState('')
  const [role, setRole] = useState<Role | ''>('')
  useEffect(() => {
    if (squad) {
      setRiotId('')
      setRole('')
    }
  }, [squad])

  const parsed = parseRiotIdInput(riotId)

  return (
    <ConfirmDialog
      open={squad !== null}
      onClose={onClose}
      title="Add member"
      description={squad ? `Add a ${regionOf(squad.platform)} player to "${squad.name}".` : undefined}
      confirm="Add member"
      busyLabel="Adding…"
      disabled={!parsed}
      busy={act.busy === 'add'}
      initialFocus={inputRef}
      {...(returnFocus && { returnFocus })}
      onConfirm={async () => {
        if (!squad || !parsed) return
        const r = await act.run('add', () => api.addAdminSquadMember(squad.id, { ...parsed, role: role || null }), {
          ok: `Added ${parsed.gameName}#${parsed.tagLine}`,
          fail: "Couldn't add that member",
          meta: 'Logged',
        })
        if (r.ok) {
          onClose()
          onDone(r.value)
        }
      }}
    >
      <div className="grid gap-3">
        <div>
          <label htmlFor={idInput} className={cn('mb-1 block', labelClass)}>
            Riot ID
          </label>
          <input
            id={idInput}
            ref={inputRef}
            value={riotId}
            onChange={(e) => setRiotId(e.target.value)}
            placeholder="Name#TAG"
            autoComplete="off"
            spellCheck={false}
            className={inputClass}
          />
          <p className={cn('mt-1', hintClass)}>Format: Name#TAG ({squad ? regionOf(squad.platform) : ''} only).</p>
        </div>
        <div>
          <label htmlFor={roleId} className={cn('mb-1 block', labelClass)}>
            Role (optional)
          </label>
          <select
            id={roleId}
            value={role}
            onChange={(e) => setRole(e.target.value as Role | '')}
            className={inputClass}
          >
            <option value="">Auto</option>
            {ROLE_ORDER.map((r) => (
              <option key={r} value={r}>
                {roleLabel[r]}
              </option>
            ))}
          </select>
        </div>
      </div>
    </ConfirmDialog>
  )
}

export function TransferOwnerDialog({
  squad,
  onClose,
  onDone,
  returnFocus,
}: {
  squad: { id: string; name: string; ownerId: string } | null
  onClose: () => void
  onDone: (updated: Squad) => void
  returnFocus?: RefObject<HTMLElement | null>
}) {
  const api = useAdminApi()
  const act = useAction()
  const inputRef = useRef<HTMLInputElement>(null)
  const [q, setQ] = useState('')
  const [users, setUsers] = useState<AdminUserRow[]>([])
  const [loading, setLoading] = useState(false)
  const [pick, setPick] = useState('')

  useEffect(() => {
    if (!squad) {
      setQ('')
      setUsers([])
      setPick('')
      return
    }
    let alive = true
    setLoading(true)
    const t = setTimeout(() => {
      api
        .users({ q: q.trim() || undefined, page: 1 })
        .then((res) => {
          if (!alive) return
          const filtered = res.rows.filter((u) => u.id !== squad.ownerId).slice(0, 8)
          setUsers(filtered)
        })
        .catch(() => {
          if (alive) setUsers([])
        })
        .finally(() => {
          if (alive) setLoading(false)
        })
    }, 250)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [api, q, squad])

  const pickedUser = users.find((u) => u.id === pick)

  return (
    <ConfirmDialog
      open={squad !== null}
      onClose={onClose}
      title="Transfer owner"
      description={squad ? `Move "${squad.name}" to another user.` : undefined}
      confirm="Transfer"
      busyLabel="Transferring…"
      disabled={!pick}
      busy={act.busy === 'transfer'}
      initialFocus={inputRef}
      {...(returnFocus && { returnFocus })}
      onConfirm={async () => {
        if (!squad || !pick) return
        const r = await act.run('transfer', () => api.patchAdminSquad(squad.id, { ownerId: pick }), {
          ok: () => `Transferred "${squad.name}" to ${pickedUser?.displayName ?? 'new owner'}`,
          fail: "Couldn't transfer ownership",
          meta: 'Logged',
        })
        if (r.ok) {
          onClose()
          onDone(r.value)
        }
      }}
    >
      <label className="relative mb-3 block">
        <span className="sr-only">Search users</span>
        <Search aria-hidden="true" className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-faint" />
        <input
          ref={inputRef}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search users"
          className={cn(inputClass, 'pl-8')}
        />
      </label>
      <div className="grid max-h-[240px] gap-2 overflow-y-auto" role="radiogroup" aria-label="New owner">
        {loading && users.length === 0 ? (
          <p className={cn('py-2', hintClass)}>Searching users…</p>
        ) : users.length === 0 ? (
          <p className={cn('py-2', hintClass)}>No other users found.</p>
        ) : (
          users.map((u) => {
            const riot = u.primary ? `${u.primary.riotId.gameName}#${u.primary.riotId.tagLine}` : null
            const hint = [riot, u.email].filter(Boolean).join(' · ') || u.id
            return (
              <RadioCard
                key={u.id}
                name="transfer-owner"
                checked={pick === u.id}
                onSelect={() => setPick(u.id)}
                title={u.displayName}
                hint={hint}
              />
            )
          })
        )}
      </div>
    </ConfirmDialog>
  )
}

export function DeleteSquadDialog({
  squad,
  onClose,
  onDone,
  returnFocus,
}: {
  squad: { id: string; name: string; slug: string } | null
  onClose: () => void
  onDone: () => void
  returnFocus?: RefObject<HTMLElement | null>
}) {
  const api = useAdminApi()
  const act = useAction()
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [typed, setTyped] = useState('')
  useEffect(() => {
    if (squad) setTyped('')
  }, [squad])

  const target = squad?.name.trim() || squad?.id || ''

  return (
    <ConfirmDialog
      open={squad !== null}
      onClose={onClose}
      title={squad ? `Delete ${squad.name}?` : 'Delete squad?'}
      confirm="Delete squad"
      busyLabel="Deleting…"
      danger
      solid
      initialFocus={inputRef}
      {...(returnFocus && { returnFocus })}
      disabled={!squad || typed.trim() !== target}
      busy={act.busy === 'delete'}
      onConfirm={async () => {
        if (!squad) return
        const r = await act.run('delete', () => api.deleteAdminSquad(squad.id), {
          ok: `Deleted "${squad.name}"`,
          fail: "Couldn't delete the squad",
          meta: 'Logged',
        })
        if (r.ok) {
          onClose()
          onDone()
        }
      }}
    >
      <p className="mb-3 text-14 text-fg-sub">
        Deletes the squad and its link (<span className="text-fg">/squad/{squad?.slug}</span>). Members' profiles and
        match data stay.
      </p>
      <label htmlFor={id} className="mb-1 block text-13 font-semibold">
        Type <b>{target}</b> to confirm
      </label>
      <input
        id={id}
        ref={inputRef}
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        autoComplete="off"
        spellCheck={false}
        className={inputClass}
      />
    </ConfirmDialog>
  )
}
