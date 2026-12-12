import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { Popover } from 'radix-ui'
import { useEffect, useState } from 'react'
import { HOVER_MAX, HOVER_ROLES, type HoverLists, type HoverRole } from '../client/automations.ts'
import type { HoverChampion } from '../client/lcu-status.tsx'
import { ChampionIcon } from '../components/riot-art.tsx'
import { cn } from '../lib/utils.ts'
import { useSearchEnv } from '../search/env.tsx'

type ListKind = 'picks' | 'bans'
type Props = {
  lists: HoverLists
  setLists: (l: HoverLists) => void
  champions: HoverChampion[] | null
  owned: Set<number> | null
}

const fold = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const iconDim = 'opacity-50 border-dashed!'

/** Auto-hover's picks and bans per assigned position: an accordion, one role open at a time (mock 3C, 4C, 5A, 6A). */
export function HoverEditor(props: Props) {
  const { lists, champions } = props
  const [open, setOpen] = useState<HoverRole | null>(null)
  const byKey = new Map(champions?.map((c) => [c.key, c]))
  const mini = (keys: number[]) =>
    keys.map((k) => {
      const c = byKey.get(k)
      return c && <ChampionIcon key={k} championId={c.id} name={c.name} size={22} />
    })
  return (
    <div className="mt-3 rounded-fc bg-raised-2 seam">
      {HOVER_ROLES.map(([role, label]) => {
        const l = lists[role]
        const on = open === role
        return (
          <div key={role} className="not-first:seam-t">
            <button
              type="button"
              aria-expanded={on}
              onClick={() => setOpen(on ? null : role)}
              className="flex min-h-12 w-full cursor-pointer items-center gap-2.5 px-3 py-1.5 text-left hover:bg-raised"
            >
              <span className="w-18 label-caps text-13 text-fg">{label}</span>
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-[3px] text-12 text-fg-faint">
                {l.picks.length ? mini(l.picks) : 'Nothing set'}
                {l.bans.length > 0 && (
                  <>
                    <span className="mr-1 ml-2.5">Bans</span>
                    {mini(l.bans)}
                  </>
                )}
              </span>
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  'size-4 shrink-0 text-fg-faint transition-transform duration-200 ease-(--ease-out-expo)',
                  on && 'rotate-180',
                )}
              />
            </button>
            {on && (
              <div className="grid grid-cols-1 gap-4 px-3 pt-1 pb-3 sm:grid-cols-2">
                <Column {...props} role={role} label={label} kind="picks" byKey={byKey} />
                <Column {...props} role={role} label={label} kind="bans" byKey={byKey} />
              </div>
            )}
          </div>
        )
      })}
      <p className="px-3 pt-2 pb-2.5 text-12 text-fg-faint seam-t">
        Tried in order. Uses your assigned position; no position (blind pick) hovers nothing. Dimmed: you don't own it,
        so it's skipped.
      </p>
    </div>
  )
}

function Column({
  lists,
  setLists,
  champions,
  owned,
  role,
  label,
  kind,
  byKey,
}: Props & { role: HoverRole; label: string; kind: ListKind; byKey: Map<number, HoverChampion> }) {
  const list = lists[role][kind]
  const noun = kind === 'picks' ? 'pick' : 'ban'
  const write = (next: number[]) => setLists({ ...lists, [role]: { ...lists[role], [kind]: next } })
  const unowned = (k: number) => kind === 'picks' && !!owned && !owned.has(k)
  const move = (i: number, d: number) => {
    const next = [...list]
    ;[next[i], next[i + d]] = [next[i + d] as number, next[i] as number]
    write(next)
  }
  return (
    <div>
      <h4 className="mb-1.5 label-caps text-11 text-fg-faint">{kind === 'picks' ? 'Picks' : 'Bans'}</h4>
      <div className="flex flex-col gap-1">
        {list.map((k, i) => {
          const c = byKey.get(k)
          const name = c?.name ?? `Champion ${k}`
          const no = unowned(k)
          return (
            <div key={k} className="flex h-9 items-center gap-2 rounded-[4px] bg-raised pr-1 pl-1.5 text-13 seam">
              <span className="w-4 text-center text-fg-faint">{i + 1}</span>
              {c ? (
                <ChampionIcon championId={c.id} name={c.name} size={24} className={cn(no && iconDim)} />
              ) : (
                <span className="size-6 shrink-0 rounded-[4px] bg-raised-2 seam" />
              )}
              <span className="min-w-0 flex-1 truncate">
                {name}
                {no && (
                  <small className="text-12 text-fg-faint">
                    {' '}
                    · not owned<span className="sr-only">, skipped</span>
                  </small>
                )}
              </span>
              <IconButton label={`Move ${name} earlier`} disabled={i === 0} onClick={() => move(i, -1)}>
                <ChevronUp className="size-4" aria-hidden="true" />
              </IconButton>
              <IconButton label={`Move ${name} later`} disabled={i === list.length - 1} onClick={() => move(i, 1)}>
                <ChevronDown className="size-4" aria-hidden="true" />
              </IconButton>
              <IconButton label={`Remove ${name}`} onClick={() => write(list.filter((x) => x !== k))}>
                <X className="size-4" aria-hidden="true" />
              </IconButton>
            </div>
          )
        })}
        {list.length < HOVER_MAX && (
          <AddChampion
            label={`Add ${label} ${noun} ${list.length + 1}`}
            champions={champions}
            exclude={list}
            unowned={unowned}
            onPick={(k) => write([...list, k])}
          />
        )}
      </div>
    </div>
  )
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-[3px] text-fg-faint hover:bg-seam hover:text-fg disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-fg-faint"
    >
      {children}
    </button>
  )
}

/** Dashed "+ Add" row → search-list popover (icon, name, main role; Esc closes). */
function AddChampion({
  label,
  champions,
  exclude,
  unowned,
  onPick,
}: {
  label: string
  champions: HoverChampion[] | null
  exclude: number[]
  unowned: (k: number) => boolean
  onPick: (k: number) => void
}) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const roles = useMainRoles(open)
  const f = fold(q)
  const res = (champions ?? []).filter((c) => !exclude.includes(c.key) && fold(c.name).includes(f))
  return (
    <Popover.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        setQ('')
      }}
    >
      <Popover.Trigger
        aria-label={label}
        className="flex h-9 w-full cursor-pointer items-center justify-center rounded-[4px] border-dashed! bg-raised text-13 text-fg-faint seam hover:text-fg"
      >
        + Add
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          collisionPadding={8}
          className="z-50 w-[280px] max-w-[calc(100vw-16px)] rounded-fc bg-raised p-1 seam data-[state=open]:animate-[fc-fade-in_150ms_ease-out]"
        >
          <label className="sr-only" htmlFor="hover-champion-search">
            Search champions
          </label>
          <input
            id="hover-champion-search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search a champion"
            autoComplete="off"
            className="h-9 w-full rounded-[4px] bg-ground px-2.5 text-14 text-fg seam outline-none placeholder:text-fg-faint focus:border-accent"
          />
          <div className="mt-1 max-h-[220px] overflow-auto overscroll-contain">
            {res.length ? (
              res.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => {
                    onPick(c.key)
                    setOpen(false)
                  }}
                  className="flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-[4px] px-2 py-1 text-left text-14 hover:bg-seam focus-visible:bg-seam"
                >
                  <ChampionIcon championId={c.id} name={c.name} size={28} />
                  <span className="min-w-0">
                    <span className="block truncate">{c.name}</span>
                    {roles?.get(c.id) && <small className="block text-12 text-fg-faint">{roles.get(c.id)}</small>}
                  </span>
                  {unowned(c.key) && <span className="ml-auto shrink-0 text-11 text-fg-faint">Not owned</span>}
                </button>
              ))
            ) : (
              <p className="mb-1 px-2.5 py-1.5 text-12 text-fg-faint seam-b">
                {champions ? 'No champion called that.' : 'Loading champions…'}
              </p>
            )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** Champion id → main role(s) line, from the search index (its champion meta), loaded on first open. */
function useMainRoles(open: boolean) {
  const env = useSearchEnv()
  const [roles, setRoles] = useState<Map<string, string> | null>(null)
  useEffect(() => {
    if (!open || roles) return
    env.loadIndex().then(
      (all) => setRoles(new Map(all.filter((e) => e.type === 'champion').map((e) => [e.id, e.meta]))),
      () => {},
    )
  }, [open, roles, env])
  return roles
}
