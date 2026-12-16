// Decisions D4 A + D5 B + D6 A: the owner's Edit look drawer (theme, header splash, clan tag, default filters, signature
// picks, League icon). Same shell as the profile's Customise drawer: 400px under the navbar, phone bottom sheet; the
// page behind previews the draft live (the page repaints with the draft theme).

import {
  DEFAULT_TEXTURE_STRENGTH,
  type ProfileCustomisation,
  type QueueFilter,
  type SearchIndexEntry,
  SQUAD_SIGNATURE_MAX,
  SQUAD_TAG_MAX,
  SQUAD_TAG_MIN,
  type Squad,
  type SquadIcon as SquadIconValue,
  type SquadPatch,
  type SquadSeasonDefault,
  squadThemeSchema,
} from '@towerdive/shared'
import { ChevronDown, ChevronRight, Search, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { useEffect, useId, useMemo, useState } from 'react'
import { Art } from '../components/riot-art.tsx'
import { TextureSlider } from '../components/texture-slider.tsx'
import { showToast } from '../components/toast.tsx'
import { QUEUE_FILTER_ORDER, queueFilterLabel } from '../lib/format.ts'
import { cn } from '../lib/utils.ts'
import {
  BackgroundField,
  BIO_ERROR_TEXT,
  chip,
  FavField,
  Field,
  FormFooter,
  fieldLabel,
  ThemeField,
} from '../profile/customise-form.tsx'
import { championName, useChampions } from '../profile/look.tsx'
import { useSearchEnv } from '../search/env.tsx'
import { FilterSelect, Segmented } from '../tiers/parts.tsx'
import type { SquadSaveResult } from './squad-editor.tsx'
import {
  CURATED_ICONS,
  ICON_SETS,
  type IconOption,
  type IconSet,
  indexIcons,
  QUICK_CRESTS,
  SPELL_ICONS,
  sameIcon,
  squadIconSrc,
} from './squad-icons-catalog.ts'

export type SquadLook = {
  icon: SquadIconValue | null
  theme: string | null
  splash: ProfileCustomisation['splash']
  tag: string
  textureStrength: number
  signatureChampions: string[]
  defaultQueue: QueueFilter | null
  defaultSeason: SquadSeasonDefault | null
  defaultMin: number | null
}

export const lookOf = (s: Squad): SquadLook => ({
  icon: s.icon,
  theme: s.theme,
  splash:
    s.splashChampion != null && s.splashSkin != null
      ? {
          championId: s.splashChampion,
          skinNum: s.splashSkin,
          ...(s.splashFocusY != null && { focusY: s.splashFocusY }),
        }
      : null,
  tag: s.tag,
  textureStrength: s.textureStrength,
  signatureChampions: s.signatureChampions,
  defaultQueue: s.defaultQueue,
  defaultSeason: s.defaultSeason,
  defaultMin: s.defaultMin,
})

export const lookPatch = (l: SquadLook): SquadPatch => ({
  icon: l.icon,
  theme: squadThemeSchema.safeParse(l.theme).data ?? null,
  splashChampion: l.splash?.championId ?? null,
  splashSkin: l.splash?.skinNum ?? null,
  splashFocusY: l.splash?.focusY ?? null,
  tag: l.tag,
  textureStrength: l.textureStrength,
  signatureChampions: l.signatureChampions,
  defaultQueue: l.defaultQueue,
  defaultSeason: l.defaultSeason,
  defaultMin: l.defaultMin,
})

/** True once the owner has set any look field (the Edit look chip's dot shows until then). */
export const hasLook = (s: Squad) => JSON.stringify(lookPatch(lookOf(s))) !== JSON.stringify(EMPTY_PATCH)
const EMPTY_PATCH = lookPatch({
  icon: null,
  theme: null,
  splash: null,
  tag: '',
  textureStrength: DEFAULT_TEXTURE_STRENGTH,
  signatureChampions: [],
  defaultQueue: null,
  defaultSeason: null,
  defaultMin: null,
})

const tagValid = (t: string) => t === '' || (t.length >= SQUAD_TAG_MIN && t.length <= SQUAD_TAG_MAX)

const SEASONS: { value: SquadSeasonDefault; label: string }[] = [
  { value: 'all', label: 'This + last' },
  { value: 'this', label: 'This season' },
  { value: 'last', label: 'Last season' },
]

export function SquadLookDrawer({
  open,
  onClose,
  squad,
  mostPlayed,
  onDraftChange,
  onSave,
}: {
  open: boolean
  onClose: () => void
  squad: Squad
  /** The squad's most-played champions (quick splash chips). */
  mostPlayed: string[]
  /** The live draft while open, null when closed (the page previews it). */
  onDraftChange: (draft: SquadLook | null) => void
  onSave: (patch: SquadPatch) => Promise<SquadSaveResult>
}) {
  const saved = useMemo(() => lookOf(squad), [squad])
  const [draft, setDraft] = useState(saved)
  const [saving, setSaving] = useState(false)
  const [tagError, setTagError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [top, setTop] = useState(56)
  const dirty = JSON.stringify(lookPatch(draft)) !== JSON.stringify(lookPatch(saved))
  const change = (patch: Partial<SquadLook>) => {
    if ('tag' in patch) setTagError(null)
    setDraft((d) => ({ ...d, ...patch }))
  }

  // Fresh draft each time it opens.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset only on open
  useEffect(() => {
    if (!open) return
    setDraft(saved)
    setTagError(null)
    setConfirming(false)
  }, [open])

  useEffect(() => onDraftChange(open ? draft : null), [open, draft, onDraftChange])

  const close = () => {
    if (dirty) setConfirming(true)
    else discard()
  }
  const discard = () => {
    setConfirming(false)
    setDraft(saved)
    onClose()
  }
  const save = async (): Promise<void> => {
    if (!tagValid(draft.tag)) {
      setTagError(`Use ${SQUAD_TAG_MIN}–${SQUAD_TAG_MAX} letters, numbers or symbols, or leave it empty.`)
      return
    }
    setSaving(true)
    try {
      const res = await onSave(lookPatch(draft))
      if (res.ok) {
        showToast({ id: 'squad-look', title: 'Squad look saved' })
        onClose()
        return
      }
      const bio = res.field === 'tag' ? BIO_ERROR_TEXT[res.code] : undefined
      if (bio) setTagError(bio)
      else throw new Error(res.code)
    } catch {
      showToast({
        id: 'squad-look',
        tone: 'error',
        title: "Couldn't save the squad look",
        meta: 'Check your connection',
        actions: [{ label: 'Retry', onClick: () => void save() }],
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(o) => {
        if (o) setTop(document.querySelector('header')?.getBoundingClientRect().bottom ?? 56)
        else close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={() => setTop(document.querySelector('header')?.getBoundingClientRect().bottom ?? 56)}
          onEscapeKeyDown={(e) => {
            e.preventDefault()
            close()
          }}
          // The page behind is the live preview, not a dismiss target.
          onInteractOutside={(e) => e.preventDefault()}
          style={{ '--drawer-top': `${Math.max(0, top)}px` } as React.CSSProperties}
          className="fixed z-40 flex flex-col bg-raised-2 outline-none max-md:inset-x-0 max-md:bottom-0 max-md:h-[72dvh] max-md:rounded-t-xl max-md:seam-t max-md:motion-safe:animate-[fc-sheet-up_200ms_ease-out] md:top-(--drawer-top) md:right-0 md:bottom-0 md:w-[400px] md:border-l md:border-seam md:motion-safe:animate-[fc-fade-in_150ms_ease-out]"
        >
          <div className="flex items-center justify-between gap-3 px-[18px] pt-4 pb-3">
            <Dialog.Title className="font-label text-24 leading-tight font-bold">Customise squad</Dialog.Title>
            <button
              type="button"
              aria-label="Close"
              onClick={close}
              className="grid size-9 cursor-pointer place-items-center rounded-fc text-fg-faint hover:bg-raised hover:text-fg max-md:size-11"
            >
              <X aria-hidden="true" className="size-[18px]" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-[18px] pb-4">
            <BackgroundField
              defaultLabel="None (default)"
              quickLabel="Squad's most played"
              value={draft.splash}
              onChange={(splash) => change({ splash })}
              mostPlayed={mostPlayed}
            />
            <ThemeField title="Squad theme" value={draft.theme} onChange={(theme) => change({ theme })} />
            <TextureSlider value={draft.textureStrength} onChange={(textureStrength) => change({ textureStrength })} />
            <TagField draft={draft} change={change} error={tagError} />
            <FilterPreset draft={draft} change={change} memberCount={squad.members.length} />
            <FavField
              title="Signature champions"
              max={SQUAD_SIGNATURE_MAX}
              value={draft.signatureChampions}
              onChange={(signatureChampions) => change({ signatureChampions })}
            />
            <IconField squad={squad} value={draft.icon} onChange={(icon) => change({ icon })} />
          </div>
          <FormFooter
            className="px-[18px] py-3 seam-t"
            hint="Changes preview live."
            dirty={dirty}
            saving={saving}
            confirming={confirming}
            onCancel={close}
            onSave={() => void save()}
            onKeep={() => setConfirming(false)}
            onDiscard={discard}
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** Clan tag (2–5 letters/numbers/symbols, no spaces); shows as [TAG] before the name. */
function TagField({
  draft,
  change,
  error,
}: {
  draft: SquadLook
  change: (p: Partial<SquadLook>) => void
  error: string | null
}) {
  const id = useId()
  const short = draft.tag.length > 0 && draft.tag.length < SQUAD_TAG_MIN
  return (
    <div className="mt-4 flex min-w-0 flex-col gap-2">
      <label htmlFor={id} className={fieldLabel}>
        Clan tag
      </label>
      <input
        id={id}
        value={draft.tag}
        maxLength={SQUAD_TAG_MAX}
        placeholder="INT"
        autoComplete="off"
        spellCheck={false}
        aria-invalid={!!error || short}
        aria-describedby={`${id}-hint`}
        onChange={(e) =>
          change({
            tag: e.target.value
              .toUpperCase()
              .replace(/[^!-~]/g, '') // printable ASCII, no spaces
              .slice(0, SQUAD_TAG_MAX),
          })
        }
        className="h-9 w-[110px] min-w-0 rounded-fc border border-seam bg-raised px-2.5 font-label text-16 font-bold tracking-[0.08em] text-fg uppercase outline-none placeholder:text-fg-faint placeholder:font-normal focus-visible:border-accent aria-invalid:border-loss max-md:h-11"
      />
      <p id={`${id}-hint`} className="text-12 text-fg-faint">
        {error ? (
          <span role="alert" className="text-loss">
            {error}
          </span>
        ) : short ? (
          <span className="text-loss">
            Tags are {SQUAD_TAG_MIN}–{SQUAD_TAG_MAX} letters, numbers or symbols.
          </span>
        ) : (
          'Shows as [TAG] before the name.'
        )}
      </p>
    </div>
  )
}

// Caption above each select, so the 1x3 row fits the 400px drawer (the inline label is kept for screen readers).
const presetSelect =
  'w-full min-w-0 max-md:h-11 [&>select]:min-w-0 [&>select]:flex-1 [&>select]:truncate [&>span:first-child]:sr-only'

/** The page's opening filters (queue, season, lineup size) when the URL sets none: one 1x3 row. */
function FilterPreset({
  draft,
  change,
  memberCount,
}: {
  draft: SquadLook
  change: (p: Partial<SquadLook>) => void
  memberCount: number
}) {
  const sizes = [{ value: '2', label: '2+' }]
  for (let n = 3; n < memberCount; n++) sizes.push({ value: String(n), label: `${n}+` })
  if (memberCount > 2) sizes.push({ value: String(memberCount), label: `All ${memberCount}` })
  const size = String(Math.min(draft.defaultMin ?? 2, Math.max(memberCount, 2)))
  const cell = (caption: string, select: React.ReactNode) => (
    <div className="flex min-w-0 flex-col gap-1">
      <span aria-hidden="true" className="text-11 text-fg-faint">
        {caption}
      </span>
      {select}
    </div>
  )
  return (
    <div className="mt-4 flex min-w-0 flex-col gap-2">
      <span className={fieldLabel}>Default filter preset</span>
      <div className="grid grid-cols-3 gap-1.5">
        {cell(
          'Queue',
          <FilterSelect
            label="Queue"
            className={presetSelect}
            value={draft.defaultQueue ?? 'ALL'}
            options={QUEUE_FILTER_ORDER.map((q) => ({ value: q, label: queueFilterLabel[q] }))}
            onChange={(q) => change({ defaultQueue: q === 'ALL' ? null : q })}
          />,
        )}
        {cell(
          'Season',
          <FilterSelect
            label="Season"
            className={presetSelect}
            value={draft.defaultSeason ?? 'all'}
            options={SEASONS}
            onChange={(s) => change({ defaultSeason: s === 'all' ? null : s })}
          />,
        )}
        {cell(
          'Lineup',
          <FilterSelect
            label="Lineup"
            className={presetSelect}
            value={size}
            options={sizes}
            onChange={(v) => change({ defaultMin: v === '2' ? null : Number(v) })}
          />,
        )}
      </div>
      <p className="text-12 text-fg-faint">The page opens on these filters unless a link sets its own.</p>
    </div>
  )
}

/** One icon choice: a square tile with the art, pressed = chosen. */
function IconTile({
  opt,
  on,
  onPick,
  size = 34,
}: {
  opt: IconOption
  on: boolean
  onPick: (icon: SquadIconValue) => void
  size?: number
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={opt.label}
      title={opt.label}
      onClick={() => onPick(opt.icon)}
      className="cursor-pointer rounded-fc border border-seam bg-raised p-0.5 transition-colors duration-150 hover:border-seam-strong aria-pressed:border-accent aria-pressed:outline-2 aria-pressed:-outline-offset-2 aria-pressed:outline-accent max-md:p-1"
    >
      <Art
        src={squadIconSrc(opt.icon)}
        fallback={opt.label.slice(0, 2)}
        size={size}
        imgClassName={opt.icon.type === 'champion' ? 'scale-110' : undefined}
        className="rounded-[6px] bg-raised-2"
      />
    </button>
  )
}

let index: Promise<SearchIndexEntry[]> | undefined

/** D5 B: Auto + members' icons + 6 Clash crests inline; "Browse all League icons…" opens the 4 searchable sets. */
function IconField({
  squad,
  value,
  onChange,
}: {
  squad: Squad
  value: SquadIconValue | null
  onChange: (v: SquadIconValue | null) => void
}) {
  const env = useSearchEnv()
  const champions = useChampions()
  const [open, setOpen] = useState(false)
  const [set, setSet] = useState<IconSet>('curated')
  const [q, setQ] = useState('')
  const [entries, setEntries] = useState<SearchIndexEntry[] | null>(null)

  const members = useMemo(() => {
    const seen = new Set<number>()
    const out: IconOption[] = []
    for (const m of squad.members)
      if (m.profileIconId != null && !seen.has(m.profileIconId)) {
        seen.add(m.profileIconId)
        out.push({ icon: { type: 'profile', value: String(m.profileIconId) }, label: m.gameName })
      }
    return out
  }, [squad.members])

  // The static index (champions, items, runes) loads only once the browser opens.
  useEffect(() => {
    if (!open || entries) return
    let stop = false
    index ??= env.loadIndex().catch(() => {
      index = undefined
      return []
    })
    index.then((e) => !stop && setEntries(e))
    return () => {
      stop = true
    }
  }, [open, entries, env])

  const list =
    set === 'curated' ? CURATED_ICONS : set === 'members' ? members : entries ? indexIcons(entries, set) : null
  const needle = q.trim().toLowerCase()
  const hits = list?.filter((o) => !needle || o.label.toLowerCase().includes(needle)).slice(0, 60)

  const label = !value
    ? 'Auto'
    : ([...members, ...CURATED_ICONS, ...SPELL_ICONS].find((o) => sameIcon(o.icon, value))?.label ??
      (value.type === 'champion'
        ? championName(champions, value.value)
        : ((entries && indexIcons(entries, 'items').find((o) => sameIcon(o.icon, value))?.label) ?? 'League icon')))

  const quick = [...members, ...QUICK_CRESTS.filter((c) => !members.some((m) => sameIcon(m.icon, c.icon)))]

  return (
    <Field title={`Squad icon · ${label}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" aria-pressed={!value} onClick={() => onChange(null)} className={cn(chip, 'pl-2')}>
          Auto
        </button>
        {quick.map((o) => (
          <IconTile key={`${o.icon.type}:${o.icon.value}`} opt={o} on={sameIcon(o.icon, value)} onPick={onChange} />
        ))}
      </div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-8 w-fit cursor-pointer items-center gap-1 rounded-fc px-1 text-12 text-accent hover:underline max-md:h-11"
      >
        {open ? (
          <ChevronDown aria-hidden="true" className="size-4" />
        ) : (
          <ChevronRight aria-hidden="true" className="size-4" />
        )}
        {open ? 'Hide League icon browser' : 'Browse all League icons (Champions, Items, Runes, Spells)…'}
      </button>
      {open && (
        <div data-icon-browser="" className="flex flex-col gap-2 rounded-fc bg-raised p-2.5 seam">
          <Segmented
            label="Icon set"
            value={set}
            options={ICON_SETS.map((s) => ({ value: s.id, label: s.label }))}
            onChange={(s) => setSet(s)}
          />
          <label className="flex h-9 items-center gap-2 rounded-fc border border-seam bg-raised-2 px-2.5 text-14 focus-within:border-accent max-md:h-11">
            <Search aria-hidden="true" className="size-3.5 shrink-0 text-fg-faint" />
            <span className="sr-only">Search icons in this set</span>
            <input
              value={q}
              placeholder="Search icons in this set…"
              onChange={(e) => setQ(e.target.value)}
              className="min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-fg-faint max-md:text-16"
            />
          </label>
          {!hits ? (
            <p className="py-3 text-center text-12 text-fg-faint">Loading League icons…</p>
          ) : hits.length === 0 ? (
            <p className="py-3 text-center text-12 text-fg-faint">
              {set === 'members' && !needle ? 'No member icons yet.' : 'No icons match that search.'}
            </p>
          ) : (
            <div className="grid max-h-64 grid-cols-6 justify-items-center gap-1.5 overflow-y-auto overscroll-contain p-0.5">
              {hits.map((o) => (
                <IconTile
                  key={`${o.icon.type}:${o.icon.value}`}
                  opt={o}
                  on={sameIcon(o.icon, value)}
                  onPick={onChange}
                  size={36}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </Field>
  )
}
