import type { AdminUserDetail, AdminUserSquad } from '@towerdive/shared'
import { ChevronLeft, DatabaseZap, Ellipsis, Eraser, Eye, LogOut, Trash2, Unlink } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { useId, useRef, useState } from 'react'
import { useAccount } from '../account/account-context.tsx'
import { profileHref, regionOf, slugByPlatform } from '../account/avatar.tsx'
import { PROVIDER_NAME } from '../account/provider-marks.tsx'
import { Button } from '../components/button.tsx'
import { Panel } from '../components/panel.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { cn } from '../lib/utils.ts'
import { SquadIcon } from '../squads/squad-icon.tsx'
import { AppLink, type Navigate } from '../tiers/parts.tsx'
import { useAdminApi } from './api.ts'
import { describe, whoOf } from './audit-text.tsx'
import { COPY } from './copy.ts'
import { dayHeading, dayMonth, hm, plural, relative } from './format.ts'
import {
  Chip,
  ConfirmDialog,
  EmptyBlock,
  ErrorBlock,
  hintClass,
  inputClass,
  RadioCard,
  UserAvatar,
  useAction,
} from './parts.tsx'
import { adminMenuContent, adminMenuItem, DeleteSquadDialog } from './squad-dialogs.tsx'
import { useQuery } from './use-query.ts'

type Dialog = 'signout' | 'unlink' | 'delete' | 'bio' | null

function Rows({ children }: { children: React.ReactNode }) {
  return <div className="px-4 py-1">{children}</div>
}
const row = 'flex items-center gap-2.5 py-2.5 not-last:seam-b'

function DeleteBody({
  d,
  target,
  typed,
  setTyped,
  inputRef,
}: {
  d: AdminUserDetail
  target: string
  typed: string
  setTyped: (s: string) => void
  inputRef: React.RefObject<HTMLInputElement | null>
}) {
  const id = useId()
  const c = d.counts
  return (
    <>
      <p className="mb-2 text-14">This deletes for good:</p>
      <ul className="mb-3 list-disc pl-[18px] text-14 text-fg-sub">
        <li>{plural(c.sessions, 'session')}</li>
        <li>{plural(c.signIns, 'sign-in')}</li>
        <li>{plural(c.links, 'linked Riot account')}</li>
        <li>
          {plural(c.favourites, 'favourite')}
          {c.hasSettings && ' and synced settings'}
        </li>
      </ul>
      <p className={`mb-3 ${hintClass}`}>Stored profiles and match data stay.</p>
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
    </>
  )
}

function UnlinkBody({ d, pick, setPick }: { d: AdminUserDetail; pick: string; setPick: (p: string) => void }) {
  return (
    <div className="grid gap-2" role="radiogroup" aria-label="Riot account">
      {d.links.map((l) => (
        <RadioCard
          key={l.puuid}
          name="unlink"
          checked={pick === l.puuid}
          onSelect={() => setPick(l.puuid)}
          title={`${l.riotId.gameName}#${l.riotId.tagLine}`}
          hint={`${regionOf(l.platform)}${l.primary ? ' · Primary' : ''} · linked ${dayMonth(l.linkedAt)}`}
        />
      ))}
    </div>
  )
}

function Detail({ d, onNavigate, reload }: { d: AdminUserDetail; onNavigate: Navigate; reload: () => void }) {
  const api = useAdminApi()
  const { account } = useAccount()
  const act = useAction()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [deletingSquad, setDeletingSquad] = useState<AdminUserSquad | null>(null)
  const squadMenuFocusRef = useRef<HTMLElement | null>(null)
  const [typed, setTyped] = useState('')
  const typedRef = useRef<HTMLInputElement>(null)
  // A blank display name falls back to the id, so the confirmation is never an empty match.
  const u = d.user
  const target = u.displayName.trim() || u.id
  const [pick, setPick] = useState('')
  const close = () => {
    setDialog(null)
    setTyped('')
  }
  const pickedLink = d.links.find((l) => l.puuid === pick)
  const ownedCount = d.squads.filter((s) => s.relation === 'owner').length
  const memberCount = d.squads.length - ownedCount
  const squadsAside =
    [ownedCount ? `${ownedCount} owned` : null, memberCount ? `${memberCount} member` : null]
      .filter(Boolean)
      .join(' · ') || undefined

  return (
    <>
      <AppLink
        href="/admin/users"
        onNavigate={onNavigate}
        className="mb-2.5 -ml-1 inline-flex items-center gap-1 rounded-fc px-1 py-1 label-caps text-13 text-fg-sub hover:text-accent max-md:py-3"
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
        Users
      </AppLink>
      <div className="mb-[18px] flex items-center gap-3.5">
        <UserAvatar name={u.displayName} url={u.avatarUrl} size={52} />
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 font-label text-24 leading-tight font-bold">
            <span className="min-w-0 [overflow-wrap:anywhere]">{u.displayName}</span>
            {u.isAdmin && <Chip accent>Admin</Chip>}
          </h1>
          <p className="text-14 text-fg-sub [overflow-wrap:anywhere]">
            Joined {dayMonth(u.createdAt)} · last active {u.lastActiveAt ? relative(u.lastActiveAt) : 'never'} · id{' '}
            {u.id}
          </p>
        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="grid gap-4">
          <Panel title="Sign-in">
            <Rows>
              {d.identities.length === 0 && <p className="py-3 text-14 text-fg-sub">No sign-in left.</p>}
              {d.identities.map((i) => (
                <div key={`${i.provider}${i.createdAt}`} className={row}>
                  <Chip>{PROVIDER_NAME[i.provider]}</Chip>
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    {i.email ?? <span className="text-fg-faint">No email shared</span>}
                  </span>
                  <span className={hintClass}>since {dayMonth(i.createdAt)}</span>
                </div>
              ))}
            </Rows>
          </Panel>
          <Panel title="Riot accounts">
            <Rows>
              {d.links.length === 0 && <p className="py-3 text-14 text-fg-sub">No Riot account linked.</p>}
              {d.links.map((l) => (
                <div key={l.puuid} className={row}>
                  <AppLink
                    href={profileHref(l.platform, l.riotId)}
                    onNavigate={onNavigate}
                    className="min-w-0 rounded-[3px] font-semibold [overflow-wrap:anywhere] hover:text-accent"
                  >
                    {l.riotId.gameName}#{l.riotId.tagLine}
                  </AppLink>
                  <span className={hintClass}>{regionOf(l.platform)}</span>
                  {l.primary && <Chip accent>Primary</Chip>}
                  <span className="flex-1" />
                  <span className={hintClass}>linked {dayMonth(l.linkedAt)}</span>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="-my-1.5 shrink-0"
                    aria-label={`Full refresh ${l.riotId.gameName}#${l.riotId.tagLine}`}
                    title="Full refresh: newest 100 games, fetched again"
                    disabled={act.busy === `full:${l.puuid}`}
                    onClick={async () => {
                      const name = `${l.riotId.gameName}#${l.riotId.tagLine}`
                      const slug = `${l.riotId.gameName}-${l.riotId.tagLine}`
                      const r = await act.run(
                        `full:${l.puuid}`,
                        () => api.fullRefreshProfile(slugByPlatform[l.platform], slug),
                        {
                          ok: `Full refresh queued for ${name}`,
                          fail: "Couldn't queue the full refresh",
                          meta: 'Logged',
                        },
                      )
                      if (r.ok) reload()
                    }}
                  >
                    <DatabaseZap aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </Rows>
          </Panel>
          <Panel title="Squads" aside={squadsAside}>
            <Rows>
              {d.squads.length === 0 && <p className="py-3 text-14 text-fg-sub">Not in any squads.</p>}
              {d.squads.map((s) => {
                const href = `/admin/squads/${encodeURIComponent(s.id)}`
                return (
                  <div key={s.id} className={row}>
                    <SquadIcon iconId={s.effectiveIconId} name={s.name} size={28} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <AppLink
                          href={href}
                          onNavigate={onNavigate}
                          className="min-w-0 truncate rounded-[3px] text-13 font-semibold hover:text-accent"
                          title={s.name}
                        >
                          {s.name}
                        </AppLink>
                        <Chip accent={s.relation === 'owner'}>{s.relation === 'owner' ? 'Owner' : 'Member'}</Chip>
                      </div>
                      <p className={cn('truncate', hintClass)}>
                        {plural(s.memberCount, 'member')} · {plural(s.gamesTogether, 'game')} together
                      </p>
                    </div>
                    <DropdownMenu.Root>
                      <DropdownMenu.Trigger asChild>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Actions for ${s.name}`}
                          className="size-8 shrink-0 px-0 text-fg-sub hover:text-fg max-md:size-11"
                          onClick={(e) => {
                            squadMenuFocusRef.current = e.currentTarget
                          }}
                        >
                          <Ellipsis aria-hidden="true" />
                        </Button>
                      </DropdownMenu.Trigger>
                      <DropdownMenu.Portal>
                        <DropdownMenu.Content align="end" sideOffset={4} className={adminMenuContent}>
                          <DropdownMenu.Item className={adminMenuItem} onSelect={() => onNavigate(href)}>
                            <Eye aria-hidden="true" />
                            View
                          </DropdownMenu.Item>
                          {s.relation === 'owner' && (
                            <DropdownMenu.Item
                              className={cn(adminMenuItem, 'text-loss')}
                              onSelect={() => setDeletingSquad(s)}
                            >
                              <Trash2 aria-hidden="true" />
                              Delete squad
                            </DropdownMenu.Item>
                          )}
                        </DropdownMenu.Content>
                      </DropdownMenu.Portal>
                    </DropdownMenu.Root>
                  </div>
                )
              })}
            </Rows>
          </Panel>
        </div>
        <div className="grid gap-4">
          <Panel title={`Sessions · ${d.sessions.length}`}>
            <Rows>
              {d.sessions.length === 0 && <p className="py-3 text-14 text-fg-sub">Signed out everywhere.</p>}
              {d.sessions.map((s) => {
                const name = s.client === 'desktop' ? 'Desktop app' : 'Web'
                return (
                  <div key={s.key} className={row}>
                    <b>{name}</b>
                    <span className="flex-1" />
                    <span className={hintClass}>
                      since {dayMonth(s.createdAt)} · seen {relative(s.lastSeenAt)}
                    </span>
                    {!u.isAdmin && (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="-my-1.5 shrink-0 hover:text-loss max-md:size-11"
                        aria-label={`Sign out this ${name} session, seen ${relative(s.lastSeenAt)}`}
                        title="Sign out this session"
                        disabled={act.busy === `session:${s.key}`}
                        onClick={async () => {
                          const r = await act.run(`session:${s.key}`, () => api.signOutSession(u.id, s.key), {
                            ok: `Signed out ${u.displayName} on ${name}`,
                            fail: "Couldn't sign out that session",
                            meta: 'Logged',
                          })
                          if (r.ok) reload()
                        }}
                      >
                        <LogOut aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                )
              })}
            </Rows>
          </Panel>
          <Panel title="Admin log">
            <Rows>
              {d.audit.length === 0 && <p className="py-3 text-14 text-fg-sub">Nothing logged for this user.</p>}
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
            </Rows>
          </Panel>
        </div>
      </div>

      <Panel
        title="Danger zone"
        className="mt-4 border-[color-mix(in_oklab,var(--color-loss)_40%,var(--color-seam))]"
        headClassName="[&_h2]:text-loss"
      >
        <div className="flex flex-wrap items-center gap-2.5 p-4">
          {u.isAdmin ? (
            <p className="text-14 text-fg-sub">Admins can't be signed out, unlinked or deleted from here.</p>
          ) : (
            <>
              <span className="min-w-[220px] flex-1 text-14 text-fg-sub">Each action is logged.</span>
              <Button
                variant="danger"
                className="max-md:h-11"
                disabled={d.sessions.length === 0}
                onClick={() => setDialog('signout')}
              >
                <LogOut aria-hidden="true" />
                Sign out everywhere
              </Button>
              <Button
                variant="danger"
                className="max-md:h-11"
                disabled={d.links.length === 0}
                onClick={() => {
                  setPick(d.links[0]?.puuid ?? '')
                  setDialog('unlink')
                }}
              >
                <Unlink aria-hidden="true" />
                Unlink Riot account…
              </Button>
              <Button variant="danger" className="max-md:h-11" disabled={!d.bio} onClick={() => setDialog('bio')}>
                <Eraser aria-hidden="true" />
                Clear bio
              </Button>
              <Button variant="danger" className="max-md:h-11" onClick={() => setDialog('delete')}>
                <Trash2 aria-hidden="true" />
                Delete account
              </Button>
            </>
          )}
        </div>
      </Panel>

      <ConfirmDialog
        open={dialog === 'signout'}
        onClose={close}
        title={`Sign out ${u.displayName} everywhere?`}
        description={`Ends ${plural(d.sessions.length, 'session')}. They can sign in again.`}
        confirm="Sign out everywhere"
        busyLabel="Signing out…"
        danger
        busy={act.busy === 'signout'}
        onConfirm={async () => {
          const r = await act.run('signout', () => api.signOutUser(u.id), {
            ok: (v) => `Signed out ${u.displayName} on ${plural(v.count, 'session')}`,
            fail: "Couldn't sign them out",
            meta: 'Logged',
          })
          if (r.ok) {
            close()
            reload()
          }
        }}
      />
      <ConfirmDialog
        open={dialog === 'bio'}
        onClose={close}
        title={`Clear ${u.displayName}'s bio?`}
        description={`"${d.bio}" goes from every profile that shows their look.`}
        confirm="Clear bio"
        busyLabel="Clearing…"
        danger
        busy={act.busy === 'bio'}
        onConfirm={async () => {
          const r = await act.run('bio', () => api.clearBio(u.id), {
            ok: `Cleared ${u.displayName}'s bio`,
            fail: "Couldn't clear the bio",
            meta: 'Logged',
          })
          if (r.ok) {
            close()
            reload()
          }
        }}
      />
      <ConfirmDialog
        open={dialog === 'unlink'}
        onClose={close}
        title="Unlink a Riot account"
        description={`Pick the account to remove from ${u.displayName}. Stored profiles stay.`}
        confirm={pickedLink ? `Unlink ${pickedLink.riotId.gameName}#${pickedLink.riotId.tagLine}` : 'Unlink'}
        busyLabel="Unlinking…"
        danger
        disabled={!pickedLink}
        busy={act.busy === 'unlink'}
        onConfirm={async () => {
          if (!pickedLink) return
          const r = await act.run('unlink', () => api.unlinkUser(u.id, pickedLink.puuid), {
            ok: `Unlinked ${pickedLink.riotId.gameName}#${pickedLink.riotId.tagLine}`,
            fail: "Couldn't unlink that account",
            meta: 'Logged',
          })
          if (r.ok) {
            close()
            reload()
          }
        }}
      >
        <UnlinkBody d={d} pick={pick} setPick={setPick} />
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === 'delete'}
        onClose={close}
        title={`Delete ${u.displayName}?`}
        confirm="Delete account"
        busyLabel="Deleting…"
        danger
        solid
        initialFocus={typedRef}
        disabled={typed.trim() !== target}
        busy={act.busy === 'delete'}
        onConfirm={async () => {
          const r = await act.run('delete', () => api.deleteUser(u.id), {
            ok: `Deleted ${u.displayName}`,
            fail: "Couldn't delete the account",
            meta: 'Logged',
          })
          if (r.ok) {
            close()
            onNavigate('/admin/users')
          }
        }}
      >
        <DeleteBody d={d} target={target} typed={typed} setTyped={setTyped} inputRef={typedRef} />
      </ConfirmDialog>
      <DeleteSquadDialog
        squad={deletingSquad}
        onClose={() => setDeletingSquad(null)}
        onDone={reload}
        returnFocus={squadMenuFocusRef}
      />
    </>
  )
}

/** User detail (decisions 7-9): two columns, a Danger zone below, dialogs with real counts. */
export function UserDetailView({ id, onNavigate }: { id: string; onNavigate: Navigate }) {
  const api = useAdminApi()
  const q = useQuery(`user:${id}`, () => api.user(id))
  if (q.loading && q.data === undefined)
    return (
      <div role="status" aria-busy="true" className="grid gap-4">
        <span className="sr-only">Loading user</span>
        <Skeleton className="h-[52px] w-72 rounded-fc" />
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-[220px] rounded-fc" />
          <Skeleton className="h-[220px] rounded-fc" />
        </div>
      </div>
    )
  if (q.error && q.data === undefined) return <ErrorBlock copy={COPY.user.error} onRetry={q.refetch} />
  if (q.data === null || q.data === undefined)
    return (
      <>
        <AppLink
          href="/admin/users"
          onNavigate={onNavigate}
          className="mb-3 inline-flex items-center gap-1 label-caps text-13 text-fg-sub hover:text-accent"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          Users
        </AppLink>
        <EmptyBlock icon={<Unlink />} title="No such user" copy={COPY.user.gone} />
      </>
    )
  return <Detail d={q.data} onNavigate={onNavigate} reload={q.refetch} />
}
