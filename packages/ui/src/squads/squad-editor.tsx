import {
  type Platform,
  type PlatformSlug,
  type ProfileSuggestion,
  platformBySlug,
  platformSchema,
  ROLE_ORDER,
  type Role,
  SQUAD_MEMBERS_MAX,
  SQUAD_MEMBERS_MIN,
  SQUAD_NAME_MAX,
  SQUAD_NAME_MIN,
  SQUAD_TAGLINE_MAX,
  type Squad,
  type SquadInput,
  type SquadMemberInput,
  type SquadPatch,
  type SquadSuggestion,
  slugify,
  squadRiotIdKey,
} from '@towerdive/shared'
import { Pencil, Plus, Search, X } from 'lucide-react'
import { Dialog, DropdownMenu } from 'radix-ui'
import { type FormEvent, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useAccount } from '../account/account-context.tsx'
import { PlayerIcon, regionOf } from '../account/avatar.tsx'
import { Button } from '../components/button.tsx'
import { AppDialog } from '../components/dialog.tsx'
import { ProfileIcon } from '../components/riot-art.tsx'
import { roleLabel } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'
import { BIO_ERROR_TEXT } from '../profile/customise-form.tsx'
import { useSearchEnv } from '../search/env.tsx'
import { SquadIcon } from './squad-icon.tsx'

export type SquadEditorMember = {
  gameName: string
  tagLine: string
  riotIdKey: string
  role: Role | null
  autoRole: Role | null
  profileIconId: number | null
}

export type SquadEditorDraft = {
  name: string
  tagline: string
  platform: Platform
  iconId: number | null
  members: SquadEditorMember[]
}

export type SquadSaveResult = { ok: true; squad: Squad } | { ok: false; code: string; field?: string | undefined }

const slugByPlatform = Object.fromEntries(Object.entries(platformBySlug).map(([s, p]) => [p, s])) as Record<
  Platform,
  PlatformSlug
>

function parseRiotIdInput(raw: string): { gameName: string; tagLine: string } | null {
  const idx = raw.lastIndexOf('#')
  if (idx <= 0) return null
  const gameName = raw.slice(0, idx).trim()
  const tagLine = raw.slice(idx + 1).trim()
  if (gameName.length < 3 || gameName.length > 16 || tagLine.length < 3 || tagLine.length > 5) return null
  return { gameName, tagLine }
}

function errorMessage(code: string, region: string): string {
  if (code === 'taken') return "That name's taken. Try another."
  if (code === 'full') return "You've got 5 squads. Delete one to make another."
  if (code === 'wrong_region') return `Only ${region} players can join this squad.`
  if (code === 'bad name') return 'Pick a name with at least 3 letters or numbers.'
  const bio = BIO_ERROR_TEXT[code]
  if (bio) return bio
  return "Couldn't save squad. Try again."
}

/**
 * Create / edit squad right drawer (400px under navbar on desktop, 78dvh bottom sheet on phone; Decisions 18–21).
 * The page behind stays visible for live preview while editing.
 */
export function SquadEditor({
  open,
  onClose,
  mode,
  initial,
  autoRoles,
  onDraftChange,
  onSave,
  onDelete,
  loadSuggestions,
}: {
  open: boolean
  onClose: () => void
  mode: 'create' | 'edit'
  initial?: Squad | undefined
  /** Optional map of `riotIdKey -> autoRole` from the squad's stats so role chips show auto vs set. */
  autoRoles?: Record<string, Role | null> | undefined
  onDraftChange?: ((draft: SquadEditorDraft | null) => void) | undefined
  onSave: (
    payload: { mode: 'create'; input: SquadInput } | { mode: 'edit'; id: string; patch: SquadPatch },
  ) => Promise<SquadSaveResult>
  onDelete?: ((id: string) => Promise<void>) | undefined
  loadSuggestions?:
    | ((params: { squadId?: string | undefined; platform: Platform }) => Promise<SquadSuggestion[]>)
    | undefined
}) {
  const { account } = useAccount()
  const searchEnv = useSearchEnv()
  const nameId = useId()
  const taglineId = useId()
  const platformId = useId()
  const addId = useId()

  const defaultPlatform: Platform = initial?.platform ?? account?.primary?.platform ?? 'EUW1'

  const buildInitialDraft = (): SquadEditorDraft => {
    if (initial) {
      return {
        name: initial.name,
        tagline: initial.tagline,
        platform: initial.platform,
        iconId: initial.iconId,
        members: initial.members.map((m) => ({
          gameName: m.gameName,
          tagLine: m.tagLine,
          riotIdKey: m.riotIdKey,
          role: m.role,
          autoRole: autoRoles?.[m.riotIdKey] ?? null,
          profileIconId: m.profileIconId,
        })),
      }
    }
    const primary = account?.primary
    const initialMembers: SquadEditorMember[] = primary
      ? [
          {
            gameName: primary.riotId.gameName,
            tagLine: primary.riotId.tagLine,
            riotIdKey: squadRiotIdKey(primary.riotId.gameName, primary.riotId.tagLine),
            role: null,
            autoRole: null,
            profileIconId: primary.profileIconId,
          },
        ]
      : []
    return {
      name: '',
      tagline: '',
      platform: defaultPlatform,
      iconId: null,
      members: initialMembers,
    }
  }

  const [draft, setDraft] = useState<SquadEditorDraft>(buildInitialDraft)
  const [top, setTop] = useState(56)
  const [pickingIcon, setPickingIcon] = useState(false)
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState<ProfileSuggestion[]>([])
  const [searching, setSearching] = useState(false)
  const [suggestions, setSuggestions] = useState<SquadSuggestion[]>([])
  const [addError, setAddError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string | undefined
    tagline?: string | undefined
    form?: string | undefined
  }>({})
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const lookupSeq = useRef(0)

  // Reset draft whenever drawer opens or target squad changes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional reset only when drawer opens or target squad changes
  useEffect(() => {
    if (!open) {
      onDraftChange?.(null)
      return
    }
    setTop(document.querySelector('header')?.getBoundingClientRect().bottom ?? 56)
    const next = buildInitialDraft()
    setDraft(next)
    setPickingIcon(false)
    setQuery('')
    setMatches([])
    setAddError(null)
    setFieldErrors({})
    setConfirmDelete(false)
  }, [open, initial?.id])

  useEffect(() => {
    if (open && mode === 'edit') onDraftChange?.(draft)
  }, [open, mode, draft, onDraftChange])

  // Load "You often play with" suggestions for the squad's platform.
  useEffect(() => {
    if (!open || !loadSuggestions) return
    let stop = false
    loadSuggestions({ squadId: initial?.id, platform: draft.platform }).then(
      (list) => {
        if (!stop) setSuggestions(list)
      },
      () => {
        if (!stop) setSuggestions([])
      },
    )
    return () => {
      stop = true
    }
  }, [open, initial?.id, draft.platform, loadSuggestions])

  // Live player search in the squad's region.
  useEffect(() => {
    const q = query.trim()
    if (!open || q.length < 2) {
      setMatches([])
      setSearching(false)
      return
    }
    const seq = ++lookupSeq.current
    setSearching(true)
    const t = setTimeout(() => {
      searchEnv.lookup(slugByPlatform[draft.platform], q).then(
        (res) => {
          if (lookupSeq.current === seq) {
            setMatches(res)
            setSearching(false)
          }
        },
        () => {
          if (lookupSeq.current === seq) {
            setMatches([])
            setSearching(false)
          }
        },
      )
    }, 180)
    return () => clearTimeout(t)
  }, [open, query, draft.platform, searchEnv])

  const region = regionOf(draft.platform)
  const atMax = draft.members.length >= SQUAD_MEMBERS_MAX
  const memberKeys = useMemo(() => new Set(draft.members.map((m) => m.riotIdKey)), [draft.members])

  const linkedKeys = useMemo(() => {
    const s = new Set<string>()
    for (const l of account?.linked ?? []) {
      if (l.platform === draft.platform) s.add(squadRiotIdKey(l.riotId.gameName, l.riotId.tagLine))
    }
    return s
  }, [account?.linked, draft.platform])

  const effectiveIconId =
    draft.iconId ??
    account?.primary?.profileIconId ??
    draft.members[0]?.profileIconId ??
    initial?.effectiveIconId ??
    null

  const iconChoices = useMemo(() => {
    const seen = new Set<number>()
    const out: { iconId: number; label: string }[] = []
    if (account?.primary?.profileIconId != null) {
      seen.add(account.primary.profileIconId)
      out.push({ iconId: account.primary.profileIconId, label: account.primary.riotId.gameName })
    }
    for (const m of draft.members) {
      if (m.profileIconId != null && !seen.has(m.profileIconId)) {
        seen.add(m.profileIconId)
        out.push({ iconId: m.profileIconId, label: m.gameName })
      }
    }
    return out
  }, [account?.primary, draft.members])

  const availableSuggestions = useMemo(
    () => suggestions.filter((s) => !memberKeys.has(s.riotIdKey)).slice(0, 6),
    [suggestions, memberKeys],
  )

  const addMember = (m: { gameName: string; tagLine: string; profileIconId: number | null; platform?: Platform }) => {
    setAddError(null)
    if (m.platform && m.platform !== draft.platform) {
      setAddError(`Only ${region} players can join this squad.`)
      return
    }
    if (draft.members.length >= SQUAD_MEMBERS_MAX) {
      setAddError(`Squad's full (${SQUAD_MEMBERS_MAX}/${SQUAD_MEMBERS_MAX}).`)
      return
    }
    const key = squadRiotIdKey(m.gameName, m.tagLine)
    if (memberKeys.has(key)) {
      setAddError(`${m.gameName}#${m.tagLine} is already in this squad.`)
      return
    }
    setDraft((d) => ({
      ...d,
      members: [
        ...d.members,
        {
          gameName: m.gameName,
          tagLine: m.tagLine,
          riotIdKey: key,
          role: null,
          autoRole: autoRoles?.[key] ?? null,
          profileIconId: m.profileIconId,
        },
      ],
    }))
    setQuery('')
    setMatches([])
  }

  const removeMember = (key: string) => {
    setAddError(null)
    setDraft((d) => ({ ...d, members: d.members.filter((m) => m.riotIdKey !== key) }))
  }

  const setMemberRole = (key: string, role: Role | null) => {
    setDraft((d) => ({
      ...d,
      members: d.members.map((m) => (m.riotIdKey === key ? { ...m, role } : m)),
    }))
  }

  const handleAddSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (atMax) return
    const first = matches.find((m) => !memberKeys.has(squadRiotIdKey(m.gameName, m.tagLine)))
    const parsed = parseRiotIdInput(query)
    if (parsed) {
      const exact = matches.find(
        (m) => squadRiotIdKey(m.gameName, m.tagLine) === squadRiotIdKey(parsed.gameName, parsed.tagLine),
      )
      addMember({
        gameName: exact?.gameName ?? parsed.gameName,
        tagLine: exact?.tagLine ?? parsed.tagLine,
        profileIconId: exact?.profileIconId ?? null,
      })
      return
    }
    if (first) {
      addMember({
        gameName: first.gameName,
        tagLine: first.tagLine,
        profileIconId: first.profileIconId,
      })
      return
    }
    setAddError(`Enter a Riot ID like Name#${region}.`)
  }

  const trimmedName = draft.name.trim()
  const canSave =
    !saving &&
    trimmedName.length >= SQUAD_NAME_MIN &&
    trimmedName.length <= SQUAD_NAME_MAX &&
    draft.members.length >= SQUAD_MEMBERS_MIN &&
    draft.members.length <= SQUAD_MEMBERS_MAX

  const handleSave = async () => {
    if (!canSave) return
    setSaving(true)
    setFieldErrors({})
    const membersPayload: SquadMemberInput[] = draft.members.map((m) => ({
      gameName: m.gameName,
      tagLine: m.tagLine,
      role: m.role,
    }))
    try {
      if (mode === 'edit' && !initial) return
      const res =
        mode === 'create'
          ? await onSave({
              mode: 'create',
              input: {
                name: trimmedName,
                tagline: draft.tagline.trim(),
                iconId: draft.iconId,
                platform: draft.platform,
                members: membersPayload,
              },
            })
          : await onSave({
              mode: 'edit',
              id: initial ? initial.id : '',
              patch: {
                name: trimmedName,
                tagline: draft.tagline.trim(),
                iconId: draft.iconId,
                members: membersPayload,
              },
            })
      if (res.ok) {
        onClose()
      } else {
        const msg = errorMessage(res.code, region)
        if (res.field === 'tagline') setFieldErrors({ tagline: msg })
        else if (res.field === 'name' || res.code === 'taken' || res.code === 'bad name') setFieldErrors({ name: msg })
        else setFieldErrors({ form: msg })
      }
    } catch {
      setFieldErrors({ form: "Couldn't save squad. Try again." })
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!initial || !onDelete || deleting) return
    setDeleting(true)
    try {
      await onDelete(initial.id)
      setConfirmDelete(false)
      onClose()
    } finally {
      setDeleting(false)
    }
  }

  const slugPreview = slugify(trimmedName) || 'your-squad'
  const parsedDirect = parseRiotIdInput(query)
  const filteredMatches = matches.filter((m) => !memberKeys.has(squadRiotIdKey(m.gameName, m.tagLine))).slice(0, 5)

  return (
    <>
      <Dialog.Root
        open={open}
        onOpenChange={(o) => {
          if (!o) onClose()
        }}
      >
        <Dialog.Portal>
          <Dialog.Content
            aria-describedby={undefined}
            onEscapeKeyDown={(e) => {
              e.preventDefault()
              onClose()
            }}
            onInteractOutside={(e) => e.preventDefault()}
            style={{ '--drawer-top': `${Math.max(0, top)}px` } as React.CSSProperties}
            className="fixed z-40 flex flex-col bg-raised-2 outline-none max-md:inset-x-0 max-md:bottom-0 max-md:h-[78dvh] max-md:rounded-t-xl max-md:seam-t max-md:motion-safe:animate-[fc-sheet-up_200ms_ease-out] md:top-(--drawer-top) md:right-0 md:bottom-0 md:w-[400px] md:border-l md:border-seam md:motion-safe:animate-[fc-fade-in_150ms_ease-out]"
          >
            <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-3">
              <Dialog.Title className="font-label text-24 leading-tight font-bold">
                {mode === 'edit' ? 'Edit squad' : 'New squad'}
              </Dialog.Title>
              <button
                type="button"
                aria-label="Close"
                onClick={onClose}
                className="grid size-9 cursor-pointer place-items-center rounded-fc text-fg-faint hover:bg-raised hover:text-fg max-md:size-11"
              >
                <X aria-hidden="true" className="size-[18px]" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
              {fieldErrors.form && (
                <p role="alert" className="mb-3 rounded-fc bg-loss/10 px-3 py-2 text-13 text-loss seam border-loss/40">
                  {fieldErrors.form}
                </p>
              )}

              {/* Name */}
              <div className="grid gap-1.5">
                <label htmlFor={nameId} className="label-caps text-11 text-fg-faint">
                  Name
                </label>
                <input
                  id={nameId}
                  type="text"
                  value={draft.name}
                  maxLength={SQUAD_NAME_MAX}
                  placeholder="Thursday Flex Stack"
                  aria-invalid={!!fieldErrors.name}
                  onChange={(e) => {
                    setDraft((d) => ({ ...d, name: e.target.value }))
                    if (fieldErrors.name) setFieldErrors((f) => ({ ...f, name: undefined }))
                  }}
                  className={cn(
                    'h-10 w-full rounded-fc bg-ground px-3 text-16 text-fg seam placeholder:text-fg-faint hover:border-seam-strong focus:border-accent focus:outline-none',
                    fieldErrors.name && 'border-loss',
                  )}
                />
                {fieldErrors.name ? (
                  <p role="alert" className="text-12 text-loss">
                    {fieldErrors.name}
                  </p>
                ) : (
                  <p className="truncate text-12 text-fg-faint">towerdive.gg/squad/{slugPreview} · name is unique</p>
                )}
              </div>

              {/* Tagline */}
              <div className="mt-3.5 grid gap-1.5">
                <label htmlFor={taglineId} className="label-caps text-11 text-fg-faint">
                  Tagline (optional)
                </label>
                <input
                  id={taglineId}
                  type="text"
                  value={draft.tagline}
                  maxLength={SQUAD_TAGLINE_MAX}
                  placeholder="Flex every Thursday. Tilt every Friday."
                  aria-invalid={!!fieldErrors.tagline}
                  onChange={(e) => {
                    setDraft((d) => ({ ...d, tagline: e.target.value }))
                    if (fieldErrors.tagline) setFieldErrors((f) => ({ ...f, tagline: undefined }))
                  }}
                  className={cn(
                    'h-10 w-full rounded-fc bg-ground px-3 text-14 text-fg seam placeholder:text-fg-faint hover:border-seam-strong focus:border-accent focus:outline-none',
                    fieldErrors.tagline && 'border-loss',
                  )}
                />
                <div className="flex items-center justify-between gap-2 text-12">
                  {fieldErrors.tagline ? (
                    <span role="alert" className="text-loss">
                      {fieldErrors.tagline}
                    </span>
                  ) : (
                    <span className="text-fg-faint">Plain text, no links</span>
                  )}
                  <span className="text-fg-faint">
                    {draft.tagline.length}/{SQUAD_TAGLINE_MAX}
                  </span>
                </div>
              </div>

              {/* Platform (selectable on create) */}
              {mode === 'create' && (
                <div className="mt-3.5 grid gap-1.5">
                  <label htmlFor={platformId} className="label-caps text-11 text-fg-faint">
                    Region
                  </label>
                  <select
                    id={platformId}
                    value={draft.platform}
                    onChange={(e) => {
                      const nextPlatform = e.target.value as Platform
                      setDraft((d) => ({
                        ...d,
                        platform: nextPlatform,
                        // Only keep members if platform didn't change
                        members: nextPlatform === d.platform ? d.members : [],
                      }))
                      setAddError(null)
                    }}
                    className="h-10 w-full cursor-pointer rounded-fc bg-ground px-3 text-14 text-fg seam hover:border-seam-strong focus:border-accent focus:outline-none"
                  >
                    {platformSchema.options.map((p) => (
                      <option key={p} value={p} className="bg-raised">
                        {regionOf(p)}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Icon (Decision 21) */}
              <div className="mt-3.5 grid gap-1.5">
                <span className="label-caps text-11 text-fg-faint">Icon</span>
                <div className="flex items-center gap-2.5">
                  <SquadIcon iconId={effectiveIconId} name={trimmedName || 'S'} size={40} />
                  <span className="min-w-0 flex-1 truncate text-13 text-fg-sub">
                    {draft.iconId == null ? "Auto (owner's icon)" : 'Custom icon'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPickingIcon((p) => !p)}
                    className="cursor-pointer text-13 font-medium text-accent underline underline-offset-2 hover:text-fg"
                  >
                    {pickingIcon ? 'Done' : 'Change'}
                  </button>
                </div>
                {pickingIcon && (
                  <div className="mt-1.5 flex flex-wrap gap-2 rounded-fc bg-raised p-2.5 seam">
                    <button
                      type="button"
                      onClick={() => setDraft((d) => ({ ...d, iconId: null }))}
                      className={cn(
                        'h-10 cursor-pointer rounded-fc px-2.5 label-caps text-11 text-fg-sub seam hover:text-fg',
                        draft.iconId == null && 'ring-2 ring-accent text-fg',
                      )}
                    >
                      Auto
                    </button>
                    {iconChoices.map((c) => (
                      <button
                        key={c.iconId}
                        type="button"
                        title={c.label}
                        aria-label={`Use ${c.label}'s icon`}
                        aria-pressed={draft.iconId === c.iconId}
                        onClick={() => setDraft((d) => ({ ...d, iconId: c.iconId }))}
                        className={cn(
                          'cursor-pointer rounded-fc p-0.5',
                          draft.iconId === c.iconId && 'ring-2 ring-accent',
                        )}
                      >
                        <ProfileIcon iconId={c.iconId} size={36} className="rounded-fc" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Members (Decisions 19 & 20) */}
              <div className="mt-4 grid gap-2">
                <div className="flex items-center justify-between label-caps text-11 text-fg-faint">
                  <span>Members</span>
                  <span>
                    {draft.members.length}/{SQUAD_MEMBERS_MAX} · {region} only
                  </span>
                </div>

                <form onSubmit={handleAddSubmit} className="relative">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-faint"
                  />
                  <input
                    id={addId}
                    type="text"
                    value={query}
                    disabled={atMax}
                    placeholder={
                      atMax
                        ? `Squad's full (${SQUAD_MEMBERS_MAX}/${SQUAD_MEMBERS_MAX})`
                        : `Add a player: Name#TAG (${region})`
                    }
                    onChange={(e) => {
                      setQuery(e.target.value)
                      if (addError) setAddError(null)
                    }}
                    className="h-10 w-full rounded-fc bg-ground pr-3 pl-9 text-14 text-fg seam placeholder:text-fg-faint hover:border-seam-strong focus:border-accent focus:outline-none disabled:cursor-not-allowed disabled:opacity-55"
                  />
                </form>

                {addError && (
                  <p role="alert" className="text-12 text-loss">
                    {addError}
                  </p>
                )}

                {/* Search results / direct add */}
                {!atMax && query.trim().length >= 2 && (filteredMatches.length > 0 || parsedDirect) && (
                  <div className="rounded-fc bg-raised p-1 seam">
                    {filteredMatches.map((m) => (
                      <button
                        key={`${m.gameName}#${m.tagLine}`}
                        type="button"
                        onClick={() =>
                          addMember({
                            gameName: m.gameName,
                            tagLine: m.tagLine,
                            profileIconId: m.profileIconId,
                          })
                        }
                        className="flex w-full cursor-pointer items-center gap-2 rounded-[4px] px-2.5 py-2 text-left text-13 hover:bg-seam"
                      >
                        <PlayerIcon iconId={m.profileIconId} name={m.gameName} size={22} />
                        <span className="min-w-0 flex-1 truncate">
                          <span className="font-semibold text-fg">{m.gameName}</span>
                          <span className="text-fg-faint">#{m.tagLine}</span>
                        </span>
                        <Plus aria-hidden="true" className="size-4 text-accent" />
                      </button>
                    ))}
                    {parsedDirect &&
                      !memberKeys.has(squadRiotIdKey(parsedDirect.gameName, parsedDirect.tagLine)) &&
                      !filteredMatches.some(
                        (m) =>
                          squadRiotIdKey(m.gameName, m.tagLine) ===
                          squadRiotIdKey(parsedDirect.gameName, parsedDirect.tagLine),
                      ) && (
                        <button
                          type="button"
                          onClick={() =>
                            addMember({
                              gameName: parsedDirect.gameName,
                              tagLine: parsedDirect.tagLine,
                              profileIconId: null,
                            })
                          }
                          className="flex w-full cursor-pointer items-center gap-2 rounded-[4px] px-2.5 py-2 text-left text-13 hover:bg-seam"
                        >
                          <Plus aria-hidden="true" className="size-4 text-accent" />
                          <span className="min-w-0 flex-1 truncate">
                            Add <strong className="font-semibold">{parsedDirect.gameName}</strong>
                            <span className="text-fg-faint">#{parsedDirect.tagLine}</span>
                          </span>
                        </button>
                      )}
                  </div>
                )}
                {!atMax && query.trim().length >= 2 && !searching && filteredMatches.length === 0 && !parsedDirect && (
                  <p className="text-12 text-fg-faint">
                    Couldn't find {query.trim()} on {region}. Add #TAG to add directly.
                  </p>
                )}

                {/* Suggestions from Encounters */}
                {!atMax && availableSuggestions.length > 0 && (
                  <div className="mt-1">
                    <div className="label-caps text-11 text-fg-faint">You often play with</div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {availableSuggestions.map((s) => (
                        <button
                          key={s.riotIdKey}
                          type="button"
                          onClick={() =>
                            addMember({
                              gameName: s.gameName,
                              tagLine: s.tagLine,
                              profileIconId: s.profileIconId,
                              platform: s.platform,
                            })
                          }
                          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[4px] bg-seam px-2 text-12 font-semibold text-fg transition-colors duration-150 hover:bg-seam-strong"
                        >
                          <PlayerIcon iconId={s.profileIconId} name={s.gameName} size={20} />
                          <span className="max-w-[110px] truncate">{s.gameName}</span>
                          <Plus aria-hidden="true" className="size-3.5 text-accent" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Current member rows */}
                <ul className="mt-1">
                  {draft.members.map((m, idx) => {
                    const isYou = linkedKeys.has(m.riotIdKey)
                    const isOverride = m.role != null
                    const shownRole = m.role ?? m.autoRole
                    const chipText = shownRole
                      ? `${roleLabel[shownRole]} · ${isOverride ? 'set by you' : 'auto'}`
                      : 'Role · auto'
                    return (
                      <li key={m.riotIdKey} className={cn('flex items-center gap-2 py-2', idx > 0 && 'seam-t')}>
                        <PlayerIcon iconId={m.profileIconId} name={m.gameName} size={30} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 truncate text-13">
                            <span className="truncate font-semibold text-fg">{m.gameName}</span>
                            <span className="shrink-0 text-fg-faint">#{m.tagLine}</span>
                            {isYou && (
                              <span className="shrink-0 rounded-[3px] bg-accent/16 px-1.5 py-0.5 text-10 leading-none font-semibold text-accent">
                                You
                              </span>
                            )}
                          </div>
                          <div className="mt-1">
                            <RolePickerChip
                              label={chipText}
                              override={isOverride}
                              value={m.role}
                              onChange={(r) => setMemberRole(m.riotIdKey, r)}
                            />
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label={`Remove ${m.gameName}`}
                          onClick={() => removeMember(m.riotIdKey)}
                          className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-fc text-fg-faint hover:bg-raised hover:text-fg"
                        >
                          <X aria-hidden="true" className="size-4" />
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>

              {/* Delete squad (edit mode, owner only) */}
              {mode === 'edit' && initial && onDelete && (
                <div className="mt-5 pt-3 seam-t">
                  <Button variant="danger" size="sm" onClick={() => setConfirmDelete(true)}>
                    Delete squad
                  </Button>
                </div>
              )}
            </div>

            {/* Sticky footer */}
            <div className="flex items-center justify-end gap-2 px-4 py-3 seam-t">
              <span className="mr-auto text-12 text-fg-faint">
                {draft.members.length < SQUAD_MEMBERS_MIN
                  ? `Add at least ${SQUAD_MEMBERS_MIN} players.`
                  : mode === 'edit'
                    ? 'Preview updates behind'
                    : 'Changes save together'}
              </span>
              <Button variant="ghost" size="sm" onClick={onClose} disabled={saving}>
                Cancel
              </Button>
              <Button size="sm" onClick={() => void handleSave()} disabled={!canSave}>
                {saving ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Delete confirmation dialog */}
      {initial && (
        <AppDialog
          open={confirmDelete}
          onOpenChange={(o) => !o && setConfirmDelete(false)}
          title={`Delete ${initial.name}?`}
          description="Deleting removes the squad and its link. Members' profiles stay."
        >
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={() => void handleDelete()} disabled={deleting}>
              {deleting ? 'Deleting…' : 'Delete squad'}
            </Button>
          </div>
        </AppDialog>
      )}
    </>
  )
}

function RolePickerChip({
  label,
  override,
  value,
  onChange,
}: {
  label: string
  override: boolean
  value: Role | null
  onChange: (r: Role | null) => void
}) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className={cn(
            'inline-flex h-[22px] cursor-pointer items-center gap-1 rounded-[3px] px-1.5 text-11 font-semibold transition-colors duration-150',
            override
              ? 'bg-warn/14 text-warn hover:bg-warn/22'
              : 'bg-seam text-fg-sub hover:bg-seam-strong hover:text-fg',
          )}
        >
          <span>{label}</span>
          <Pencil aria-hidden="true" className="size-2.5 opacity-80" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={4}
          className="z-50 min-w-36 rounded-fc bg-raised p-1 seam data-[state=open]:animate-[fc-fade-in_150ms_ease-out]"
        >
          {ROLE_ORDER.map((r) => (
            <DropdownMenu.Item
              key={r}
              onSelect={() => onChange(r)}
              className={cn(
                'flex cursor-pointer items-center justify-between rounded-[4px] px-2.5 py-1.5 text-13 outline-none data-[highlighted]:bg-seam',
                value === r ? 'font-semibold text-accent' : 'text-fg',
              )}
            >
              {roleLabel[r]}
            </DropdownMenu.Item>
          ))}
          <DropdownMenu.Separator className="my-1 seam-t" />
          <DropdownMenu.Item
            onSelect={() => onChange(null)}
            className={cn(
              'flex cursor-pointer items-center justify-between rounded-[4px] px-2.5 py-1.5 text-13 outline-none data-[highlighted]:bg-seam',
              value === null ? 'font-semibold text-accent' : 'text-fg',
            )}
          >
            Auto
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
