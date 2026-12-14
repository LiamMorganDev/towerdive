import { type AdminSquadDetail, SQUAD_MEMBERS_MAX, SQUAD_MEMBERS_MIN, type SquadMember } from '@towerdive/shared'
import { ArrowLeftRight, ChevronLeft, Pencil, Plus, Search, Trash2, UsersRound } from 'lucide-react'
import { useState } from 'react'
import { useAccount } from '../account/account-context.tsx'
import { PlayerIcon, profileHref, regionOf } from '../account/avatar.tsx'
import { PROVIDER_NAME } from '../account/provider-marks.tsx'
import { Button } from '../components/button.tsx'
import { Panel } from '../components/panel.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { roleLabel } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'
import { SquadIcon } from '../squads/squad-icon.tsx'
import { AppLink, type Navigate } from '../tiers/parts.tsx'
import { useAdminApi } from './api.ts'
import { describe, whoOf } from './audit-text.tsx'
import { COPY } from './copy.ts'
import { dayHeading, dayMonth, hm } from './format.ts'
import { Chip, ConfirmDialog, EmptyBlock, ErrorBlock, hintClass, inputClass, useAction } from './parts.tsx'
import { DeleteSquadDialog, parseRiotIdInput, RenameSquadDialog, TransferOwnerDialog } from './squad-dialogs.tsx'
import { useQuery } from './use-query.ts'

type Dialog = 'rename' | 'transfer' | 'delete' | null

const row = 'flex items-center gap-2.5 py-2.5 not-last:seam-b'
const userHref = (id: string) => `/admin/users/${encodeURIComponent(id)}`
const publicSquadHref = (slug: string) => `/squad/${encodeURIComponent(slug)}`

function Detail({ d, onNavigate, reload }: { d: AdminSquadDetail; onNavigate: Navigate; reload: () => void }) {
  const api = useAdminApi()
  const { account } = useAccount()
  const act = useAction()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [removing, setRemoving] = useState<SquadMember | null>(null)
  const [addInput, setAddInput] = useState('')

  const s = d.squad
  const full = s.members.length >= SQUAD_MEMBERS_MAX
  const atMin = s.members.length <= SQUAD_MEMBERS_MIN
  const parsed = parseRiotIdInput(addInput)
  const providers = d.ownerProviders.map((p) => PROVIDER_NAME[p]).join(' + ')

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault()
    if (!parsed || full || act.busy) return
    const r = await act.run('add-member', () => api.addAdminSquadMember(s.id, { ...parsed, role: null }), {
      ok: `Added ${parsed.gameName}#${parsed.tagLine}`,
      fail: "Couldn't add that member",
      meta: 'Logged',
    })
    if (r.ok) {
      setAddInput('')
      reload()
    }
  }

  return (
    <>
      <AppLink
        href="/admin/squads"
        onNavigate={onNavigate}
        className="mb-2.5 -ml-1 inline-flex items-center gap-1 rounded-fc px-1 py-1 label-caps text-13 text-fg-sub hover:text-accent max-md:py-3"
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
        Squads
      </AppLink>

      <div className="mb-[18px] flex flex-wrap items-center gap-3.5">
        <SquadIcon iconId={s.effectiveIconId} name={s.name} size={48} />
        <div className="min-w-0 flex-1">
          <h1 className="font-label text-30 leading-tight font-bold [overflow-wrap:anywhere]">{s.name}</h1>
          <p className="text-13 text-fg-sub [overflow-wrap:anywhere]">
            {regionOf(s.platform)} · owner{' '}
            <AppLink
              href={userHref(s.ownerId)}
              onNavigate={onNavigate}
              className="rounded-[3px] underline decoration-seam-strong underline-offset-2 hover:text-accent"
            >
              {s.ownerName}
            </AppLink>
            {providers ? ` (${providers})` : ''} · created {dayMonth(s.createdAt)} ·{' '}
            <AppLink href={publicSquadHref(s.slug)} onNavigate={onNavigate} className="rounded-[3px] hover:text-accent">
              /squad/{s.slug}
            </AppLink>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" className="max-md:h-11" onClick={() => setDialog('rename')}>
            <Pencil aria-hidden="true" />
            Rename
          </Button>
          <Button variant="outline" size="sm" className="max-md:h-11" onClick={() => setDialog('transfer')}>
            <ArrowLeftRight aria-hidden="true" />
            Transfer owner
          </Button>
        </div>
      </div>

      <div className="grid gap-4">
        <Panel title="Members" aside={`${s.members.length}/${SQUAD_MEMBERS_MAX}`}>
          <div className="px-4 py-1">
            {s.members.map((m) => (
              <div key={m.riotIdKey} className={row}>
                <PlayerIcon iconId={m.profileIconId} name={m.gameName} size={26} />
                <AppLink
                  href={profileHref(s.platform, m)}
                  onNavigate={onNavigate}
                  className="min-w-0 flex-1 truncate rounded-[3px] font-semibold hover:text-accent"
                >
                  {m.gameName}
                  <span className="font-normal text-fg-faint">#{m.tagLine}</span>
                </AppLink>
                <Chip>{m.role ? roleLabel[m.role] : 'Auto'}</Chip>
                <Button
                  variant="danger"
                  size="sm"
                  className="max-md:h-11"
                  disabled={atMin}
                  title={atMin ? `A squad needs at least ${SQUAD_MEMBERS_MIN} members` : undefined}
                  onClick={() => setRemoving(m)}
                >
                  Remove
                </Button>
              </div>
            ))}
            <form onSubmit={handleAddMember} className="flex flex-wrap items-center gap-2 py-2.5">
              <label className="relative min-w-[200px] flex-1">
                <span className="sr-only">Add member by Riot ID</span>
                <Search
                  aria-hidden="true"
                  className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-fg-faint"
                />
                <input
                  value={addInput}
                  onChange={(e) => setAddInput(e.target.value)}
                  disabled={full || act.busy === 'add-member'}
                  placeholder={
                    full
                      ? `Squad's full (${SQUAD_MEMBERS_MAX}/${SQUAD_MEMBERS_MAX})`
                      : 'Add member by Riot ID (Name#TAG)'
                  }
                  autoComplete="off"
                  spellCheck={false}
                  className={cn(inputClass, 'pl-8')}
                />
              </label>
              <Button
                type="submit"
                variant="outline"
                size="sm"
                className="max-md:h-11"
                disabled={full || !parsed || act.busy === 'add-member'}
              >
                <Plus aria-hidden="true" />
                {act.busy === 'add-member' ? 'Adding…' : 'Add'}
              </Button>
            </form>
          </div>
        </Panel>

        <Panel title="Audit">
          <div className="px-4 py-1">
            {d.audit.length === 0 && <p className="py-3 text-14 text-fg-sub">Nothing logged for this squad.</p>}
            {d.audit.map((a) => {
              const t = describe(a)
              const who = whoOf(a, account?.id)
              return (
                <div key={a.id} className={`${row} items-start`}>
                  <span className={`w-[92px] shrink-0 pt-px ${hintClass}`}>
                    {dayHeading(a.createdAt)} {hm(a.createdAt)}
                  </span>
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    <b className="font-semibold">{who}</b> {t.text}
                    {t.detail && <span className={`block ${hintClass}`}>{t.detail}</span>}
                  </span>
                </div>
              )
            })}
          </div>
        </Panel>

        <Panel
          title="Danger zone"
          className="border-[color-mix(in_oklab,var(--color-loss)_40%,var(--color-seam))]"
          headClassName="[&_h2]:text-loss"
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5 p-4">
            <span className="min-w-[220px] flex-1 text-14 text-fg-sub">
              Delete the squad and its link. Type the name to confirm.
            </span>
            <Button variant="danger" className="max-md:h-11" onClick={() => setDialog('delete')}>
              <Trash2 aria-hidden="true" />
              Delete squad
            </Button>
          </div>
        </Panel>
      </div>

      <RenameSquadDialog squad={dialog === 'rename' ? s : null} onClose={() => setDialog(null)} onDone={reload} />
      <TransferOwnerDialog squad={dialog === 'transfer' ? s : null} onClose={() => setDialog(null)} onDone={reload} />
      <DeleteSquadDialog
        squad={dialog === 'delete' ? s : null}
        onClose={() => setDialog(null)}
        onDone={() => onNavigate('/admin/squads')}
      />
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title={removing ? `Remove ${removing.gameName}#${removing.tagLine}?` : 'Remove member?'}
        description={`Removes them from "${s.name}". Their profile and match data stay.`}
        confirm="Remove"
        busyLabel="Removing…"
        danger
        busy={act.busy === 'remove-member'}
        onConfirm={async () => {
          if (!removing) return
          const r = await act.run('remove-member', () => api.removeAdminSquadMember(s.id, removing.riotIdKey), {
            ok: `Removed ${removing.gameName}#${removing.tagLine}`,
            fail: "Couldn't remove that member",
            meta: 'Logged',
          })
          if (r.ok) {
            setRemoving(null)
            reload()
          }
        }}
      />
    </>
  )
}

/** Admin squad detail (decision 25): full page with members, audit and danger zone. */
export function SquadDetailView({ id, onNavigate }: { id: string; onNavigate: Navigate }) {
  const api = useAdminApi()
  const q = useQuery(`squad:${id}`, () => api.getAdminSquad(id))
  if (q.loading && q.data === undefined)
    return (
      <div role="status" aria-busy="true" className="grid gap-4">
        <span className="sr-only">Loading squad</span>
        <Skeleton className="h-[52px] w-72 rounded-fc" />
        <Skeleton className="h-[240px] rounded-fc" />
        <Skeleton className="h-[140px] rounded-fc" />
      </div>
    )
  if (q.error && q.data === undefined) return <ErrorBlock copy={COPY.squad.error} onRetry={q.refetch} />
  if (q.data === null || q.data === undefined)
    return (
      <>
        <AppLink
          href="/admin/squads"
          onNavigate={onNavigate}
          className="mb-3 inline-flex items-center gap-1 label-caps text-13 text-fg-sub hover:text-accent"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          Squads
        </AppLink>
        <EmptyBlock icon={<UsersRound />} title="No such squad" copy={COPY.squad.gone} />
      </>
    )
  return <Detail d={q.data} onNavigate={onNavigate} reload={q.refetch} />
}
