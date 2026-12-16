// The profile customisation fields for the profile's Customise drawer (decisions 11-13). The theme row, background
// picker, champion search and footer are shared with the squad's Edit look drawer (squads/squad-look-drawer.tsx).

import { BIO_MAX, FAV_CHAMPIONS_MAX, type LinkedAccount, type ProfileCustomisation } from '@towerdive/shared'
import { Search, X } from 'lucide-react'
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { useAccount } from '../account/account-context.tsx'
import { Switch } from '../admin/parts.tsx'
import { Button } from '../components/button.tsx'
import { artSrc, ChampionIcon, SPLASH_FOCUS_Y } from '../components/riot-art.tsx'
import { TextureSlider } from '../components/texture-slider.tsx'
import { showToast } from '../components/toast.tsx'
import { cn } from '../lib/utils.ts'
import { THEMES } from '../themes/registry.ts'
import { type ChampionOption, championName, useChampions } from './look.tsx'

export const fieldLabel = 'label-caps text-11 text-fg-faint'
const label = fieldLabel
export const chip =
  'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-fc border border-seam bg-ground/70 pr-2 pl-[3px] text-13 whitespace-nowrap text-fg transition-colors duration-150 hover:border-seam-strong aria-pressed:border-accent aria-pressed:text-accent max-md:h-9'

/** The bio errors the api returns, as the field shows them. */
export const BIO_ERROR_TEXT: Record<string, string> = {
  bio_blocked: "Keep it friendly: that bio has a word we don't allow.",
  bio_link: 'No links in bios.',
}

export function Field({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2 not-first:mt-4">
      <legend className={cn(label, 'mb-2')}>{title}</legend>
      {children}
    </fieldset>
  )
}

/** Type-ahead over every champion: up to 8 matches in a listbox under the field. */
export function ChampionSearch({
  placeholder,
  onPick,
  exclude = [],
}: {
  placeholder: string
  onPick: (c: ChampionOption) => void
  exclude?: string[]
}) {
  const champions = useChampions()
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const id = useId()
  const needle = q.trim().toLowerCase()
  const hits = needle
    ? champions.filter((c) => !exclude.includes(c.id) && c.name.toLowerCase().includes(needle)).slice(0, 8)
    : []
  const pick = (c: ChampionOption | undefined) => {
    if (!c) return
    onPick(c)
    setQ('')
  }
  return (
    <div className="relative">
      <label className="flex h-9 items-center gap-2 rounded-fc border border-seam bg-raised px-2.5 text-14 focus-within:border-accent max-md:h-11">
        <Search aria-hidden="true" className="size-3.5 shrink-0 text-fg-faint" />
        <span className="sr-only">{placeholder}</span>
        <input
          role="combobox"
          aria-expanded={hits.length > 0}
          aria-controls={id}
          aria-autocomplete="list"
          aria-activedescendant={hits[active] ? `${id}-${hits[active].id}` : undefined}
          value={q}
          placeholder={placeholder}
          onChange={(e) => {
            setQ(e.target.value)
            setActive(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') setActive((a) => Math.min(a + 1, hits.length - 1))
            else if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0))
            else if (e.key === 'Enter') pick(hits[active])
            else if (e.key === 'Escape' && q) setQ('')
            else return
            e.preventDefault()
            e.stopPropagation()
          }}
          className="min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-fg-faint max-md:text-16"
        />
      </label>
      {hits.length > 0 && (
        <div
          id={id}
          role="listbox"
          aria-label="Champions"
          className="absolute inset-x-0 top-full z-10 mt-1 max-h-64 overflow-y-auto rounded-fc bg-raised p-1 seam"
        >
          {hits.map((c, i) => (
            // biome-ignore lint/a11y/useKeyWithClickEvents: keys are handled by the combobox input
            <div
              key={c.id}
              id={`${id}-${c.id}`}
              role="option"
              tabIndex={-1}
              aria-selected={i === active}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => pick(c)}
              onPointerEnter={() => setActive(i)}
              className="flex min-h-10 cursor-pointer items-center gap-2 rounded-[4px] px-2 text-14 aria-selected:bg-seam"
            >
              <ChampionIcon championId={c.id} name={c.name} size={24} />
              {c.name}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

const tile = (id: string, num: number) => `https://ddragon.leagueoflegends.com/cdn/img/champion/tiles/${id}_${num}.jpg`

/** Scrolls a sideways strip (not the page) so its chosen item shows. */
function revealPressed(strip: HTMLElement | null) {
  const on = strip?.querySelector('[aria-pressed="true"]')
  if (strip && on) strip.scrollLeft += on.getBoundingClientRect().left - strip.getBoundingClientRect().left - 8
}

const SPLASH_AR = 717 / 1215

/** The share of a splash's height the profile or squad header shows (object-cover); a wide-header guess when none is on screen. */
function useHeaderShare() {
  const [share, setShare] = useState(0.32)
  useEffect(() => {
    const measure = () => {
      const h = document.querySelector('[data-splash-header]')
      if (h?.clientWidth) setShare(Math.min(1, h.clientHeight / (h.clientWidth * SPLASH_AR)))
    }
    measure()
    addEventListener('resize', measure)
    return () => removeEventListener('resize', measure)
  }, [])
  return share
}

/** Splash position (approved mock 2026-12-14, 1C): the whole splash with the header's visible strip as a draggable box. */
function SplashCrop({
  championId,
  skinNum,
  focusY,
  onChange,
}: {
  championId: string
  skinNum: number
  focusY: number
  /** undefined = back to the default position. */
  onChange: (y: number | undefined) => void
}) {
  const share = useHeaderShare()
  const frame = useRef<HTMLDivElement>(null)
  const drag = useRef<{ y: number; from: number } | null>(null)
  const set = (y: number) => onChange(Math.round(Math.max(0, Math.min(100, y))))
  const src = artSrc.splash(championId, skinNum)
  return (
    <div className="mt-1 flex flex-col gap-2">
      <span className={label}>Position · drag the box</span>
      <div
        ref={frame}
        className="relative aspect-[1215/717] touch-none overflow-hidden rounded-fc border border-seam-strong select-none"
      >
        <img src={src} alt="" draggable={false} className="block size-full brightness-50" />
        <div
          role="slider"
          tabIndex={0}
          aria-label="Background position"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={focusY}
          aria-valuetext={`${focusY}% from the top`}
          onKeyDown={(e) => {
            const step = ({ ArrowUp: -5, ArrowDown: 5, PageUp: -20, PageDown: 20 } as Record<string, number>)[e.key]
            if (e.key === 'Home') set(0)
            else if (e.key === 'End') set(100)
            else if (step != null) set(focusY + step)
            else return
            e.preventDefault()
          }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            drag.current = { y: e.clientY, from: focusY }
          }}
          onPointerMove={(e) => {
            const range = (frame.current?.clientHeight ?? 0) * (1 - share)
            if (drag.current && range > 0) set(drag.current.from + ((e.clientY - drag.current.y) / range) * 100)
          }}
          onPointerUp={() => {
            drag.current = null
          }}
          style={{
            height: `${share * 100}%`,
            top: `${(1 - share) * focusY}%`,
            backgroundImage: `url(${src})`,
            backgroundSize: '100% auto',
            backgroundPosition: `0 ${focusY}%`,
          }}
          className="absolute inset-x-0 cursor-grab rounded-[4px] border-2 border-accent bg-no-repeat shadow-[0_0_0_1px_var(--color-accent-ink)] outline-offset-2 focus-visible:outline-2 focus-visible:outline-fg active:cursor-grabbing"
        />
      </div>
      <div className="flex items-center gap-2">
        <span className="text-12 text-fg-faint">The box is what the header shows. Arrow keys move it.</span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="ml-auto max-md:h-11"
          disabled={focusY === SPLASH_FOCUS_Y}
          onClick={() => onChange(undefined)}
        >
          Reset
        </Button>
      </div>
    </div>
  )
}

/**
 * Decision 11 C: a default chip, up to 5 quick champion chips, search, then that champion's skins (112px strip).
 * Profile: "Most played (default)" + "From your games"; squad: "None (default)" + the squad's most played.
 */
export function BackgroundField({
  value,
  onChange,
  mostPlayed,
  title = 'Background',
  defaultLabel = 'Most played (default)',
  quickLabel = 'From your games',
}: {
  value: ProfileCustomisation['splash']
  onChange: (v: ProfileCustomisation['splash']) => void
  mostPlayed: string[]
  title?: string
  defaultLabel?: string
  /** Line above the quick chips; null = none. */
  quickLabel?: string | null
}) {
  const { championSkins } = useAccount()
  const champions = useChampions()
  const [skins, setSkins] = useState<{ num: number; name: string }[] | null>(null)
  const champ = value?.championId
  useEffect(() => {
    if (!champ) return
    let stop = false
    setSkins(null)
    championSkins(champ).then(
      (s) => !stop && setSkins(s),
      () => !stop && setSkins([{ num: 0, name: 'Default' }]),
    )
    return () => {
      stop = true
    }
  }, [champ, championSkins])
  const name = champ ? championName(champions, champ) : ''
  // Data Dragon names skins "High Noon Thresh"; the strip and label show "High Noon".
  const short = (n: string) => n.split(name).join(' ').replace(/\s+/g, ' ').trim() || n
  const skin = skins?.find((s) => s.num === value?.skinNum)?.name
  const strip = useRef<HTMLFieldSetElement>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: once the skins load
  useEffect(() => revealPressed(strip.current), [skins])
  return (
    <Field title={value ? `${title} · ${name}${skin ? `, ${short(skin)}` : ''}` : title}>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" aria-pressed={!value} onClick={() => onChange(null)} className={cn(chip, 'pl-2')}>
          {defaultLabel}
        </button>
      </div>
      {mostPlayed.length > 0 && (
        <>
          {quickLabel && <span className="text-12 text-fg-faint">{quickLabel}</span>}
          <div className="flex flex-wrap gap-1.5">
            {mostPlayed.slice(0, 5).map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={champ === c}
                onClick={() => onChange({ championId: c, skinNum: 0 })}
                className={chip}
              >
                <ChampionIcon championId={c} name={championName(champions, c)} size={22} />
                {championName(champions, c)}
              </button>
            ))}
          </div>
        </>
      )}
      <ChampionSearch placeholder="Search champions" onPick={(c) => onChange({ championId: c.id, skinNum: 0 })} />
      {champ && (
        <fieldset
          ref={strip}
          className="-mx-1 flex min-w-0 gap-2 overflow-x-auto px-1 pt-1 pb-2"
          aria-label={`${name} skins`}
        >
          {(skins ?? [{ num: value.skinNum, name: '…' }]).map((s) => (
            <button
              key={s.num}
              type="button"
              aria-pressed={s.num === value.skinNum}
              onClick={() => onChange({ championId: champ, skinNum: s.num })}
              className="w-28 shrink-0 cursor-pointer overflow-hidden rounded-fc border border-seam bg-raised text-left text-12 text-fg transition-colors duration-150 hover:border-seam-strong aria-pressed:border-accent aria-pressed:shadow-[inset_0_0_0_1px_var(--color-accent)]"
            >
              <img
                src={tile(champ, s.num)}
                alt=""
                loading="lazy"
                className="block h-15 w-full bg-raised-2 object-cover object-[50%_25%]"
              />
              <span
                className={cn('block truncate px-1.5 py-1', s.num === value.skinNum && 'font-semibold text-accent')}
              >
                {short(s.name)}
              </span>
            </button>
          ))}
        </fieldset>
      )}
      {value && (
        <SplashCrop
          championId={value.championId}
          skinNum={value.skinNum}
          focusY={value.focusY ?? SPLASH_FOCUS_Y}
          onChange={(y) =>
            onChange({ championId: value.championId, skinNum: value.skinNum, ...(y != null && { focusY: y }) })
          }
        />
      )}
    </Field>
  )
}

/** Decision 12 A: a sideways row of all 17 themes; separate from the app theme. Unset = visitors keep their own. */
export function ThemeField({
  value,
  onChange,
  title = 'Profile theme',
}: {
  value: string | null
  onChange: (v: string | null) => void
  title?: string
}) {
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => revealPressed(row.current), [])
  return (
    <Field title={title}>
      <div ref={row} className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pt-1 pb-2">
        {THEMES.map((t) => {
          const on = t.id === value
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={on}
              // Clicking the chosen one again unsets it (no repaint for visitors).
              onClick={() => onChange(on ? null : t.id)}
              className={cn(
                'w-[58px] shrink-0 cursor-pointer text-center text-11 leading-tight text-fg-sub',
                on && 'font-semibold text-fg',
              )}
            >
              <i
                aria-hidden="true"
                data-theme={t.id}
                className={cn(
                  'mb-[3px] block h-[34px] rounded-fc border border-seam-strong bg-[linear-gradient(135deg,var(--fc-ground)_55%,var(--fc-accent)_55%)]',
                  on && 'outline-2 outline-offset-1 outline-accent',
                )}
              />
              {t.name}
            </button>
          )
        })}
      </div>
    </Field>
  )
}

/** Up to `max` champions as removable chips, then a search to add one (profile favourites, squad signature picks). */
export function FavField({
  value,
  onChange,
  title = 'Favourite champions',
  max = FAV_CHAMPIONS_MAX,
}: {
  value: string[]
  onChange: (v: string[]) => void
  title?: string
  max?: number
}) {
  const champions = useChampions()
  return (
    <Field title={`${title} · up to ${max}`}>
      {value.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {value.map((c) => {
            const name = championName(champions, c)
            return (
              <span
                key={c}
                className="inline-flex h-9 items-center gap-1.5 rounded-fc border border-seam bg-raised pr-0.5 pl-1 text-13"
              >
                <ChampionIcon championId={c} name={name} size={26} />
                {name}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 max-md:size-11"
                  aria-label={`Remove ${name}`}
                  onClick={() => onChange(value.filter((x) => x !== c))}
                >
                  <X aria-hidden="true" />
                </Button>
              </span>
            )
          })}
        </div>
      )}
      {value.length < max && (
        <ChampionSearch placeholder="Add a champion" exclude={value} onPick={(c) => onChange([...value, c.id])} />
      )}
    </Field>
  )
}

function BioField({ value, onChange, error }: { value: string; onChange: (v: string) => void; error: string | null }) {
  const id = useId()
  return (
    <div className="mt-4 flex flex-col gap-2">
      <label htmlFor={id} className={label}>
        Bio
      </label>
      <textarea
        id={id}
        value={value}
        maxLength={BIO_MAX}
        rows={2}
        aria-invalid={!!error}
        aria-describedby={`${id}-hint`}
        onChange={(e) => onChange(e.target.value.replace(/\s*\n\s*/g, ' '))}
        className="min-h-15 resize-none rounded-fc border border-seam bg-raised px-2.5 py-2 text-14 text-fg outline-none focus-visible:border-accent aria-invalid:border-loss max-md:text-16"
      />
      <div id={`${id}-hint`} className="flex justify-between gap-3 text-12 text-fg-faint">
        {error ? (
          <span role="alert" className="text-loss">
            {error}
          </span>
        ) : (
          <span>Plain text, no links.</span>
        )}
        <span className="tabular-nums">
          {value.length}/{BIO_MAX}
        </span>
      </div>
    </div>
  )
}

/**
 * Decision 13 C: per linked account, Look + List as alt (primary: Look only) + Status (favourites presence, approved
 * mock 2026-12-15). Saves at once; same state as Settings.
 */
export function LinkSwitches({ link }: { link: LinkedAccount }) {
  const { setLinkVisibility } = useAccount()
  const [busy, setBusy] = useState(false)
  const name = `${link.riotId.gameName}#${link.riotId.tagLine}`
  const set = async (v: { showLook?: boolean; listAsAlt?: boolean; shareStatus?: boolean }) => {
    setBusy(true)
    try {
      await setLinkVisibility(link.puuid, v)
    } catch {
      showToast({ id: 'visibility', tone: 'error', title: `Couldn't change ${name}`, meta: 'Try again in a moment' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <span className="flex items-center gap-2.5">
      <span className="flex items-center gap-1.5">
        <Switch
          checked={link.showLook}
          disabled={busy}
          label={`Look on ${name}`}
          onChange={(on) => void set({ showLook: on })}
        />
        <span aria-hidden="true" className="text-12 text-fg-sub">
          Look
        </span>
      </span>
      {!link.primary && (
        <span className="flex items-center gap-1.5">
          <Switch
            checked={link.listAsAlt}
            disabled={busy}
            label={`List ${name} as alt`}
            onChange={(on) => void set({ listAsAlt: on })}
          />
          <span aria-hidden="true" className="text-12 text-fg-sub">
            List as alt
          </span>
        </span>
      )}
      <span
        className="flex items-center gap-1.5"
        title="Show people who favourited you when you're on the towerdive app"
      >
        <Switch
          checked={link.shareStatus}
          disabled={busy}
          label={`Share status of ${name} with people who favourited you`}
          onChange={(on) => void set({ shareStatus: on })}
        />
        <span aria-hidden="true" className="text-12 text-fg-sub">
          Status
        </span>
      </span>
    </span>
  )
}

function ShowOnField({ links }: { links: LinkedAccount[] }) {
  if (links.length === 0) return null
  return (
    <Field title="Show on your League accounts">
      <div>
        {links.map((l) => (
          <div key={l.puuid} className="flex flex-wrap items-center gap-2.5 py-2 not-last:seam-b">
            <span className="min-w-[140px] flex-1 truncate text-14">
              {l.riotId.gameName}
              <span className="text-fg-faint">#{l.riotId.tagLine}</span>
              {l.primary && <span className="text-12 text-fg-faint"> · primary</span>}
            </span>
            <LinkSwitches link={l} />
          </div>
        ))}
      </div>
    </Field>
  )
}

/** The fields (single column: 400px drawer, phone sheet, Settings panel). */
export function CustomiseForm({
  value,
  onChange,
  mostPlayed = [],
  bioError,
  links,
}: {
  value: ProfileCustomisation
  onChange: (patch: Partial<ProfileCustomisation>) => void
  /** The profile's most-played champions (Background "From your games"); none in Settings. */
  mostPlayed?: string[] | undefined
  bioError: string | null
  links: LinkedAccount[]
}) {
  return (
    <div>
      <BackgroundField value={value.splash} onChange={(splash) => onChange({ splash })} mostPlayed={mostPlayed} />
      <ThemeField value={value.theme} onChange={(theme) => onChange({ theme })} />
      <TextureSlider value={value.textureStrength} onChange={(textureStrength) => onChange({ textureStrength })} />
      <FavField value={value.favChampions} onChange={(favChampions) => onChange({ favChampions })} />
      <BioField value={value.bio} onChange={(bio) => onChange({ bio })} error={bioError} />
      <ShowOnField links={links} />
    </div>
  )
}

/** Hint · Cancel · Save (decision 10), or the discard confirmation in its place. */
export function FormFooter({
  dirty,
  saving,
  confirming,
  onCancel,
  onSave,
  onKeep,
  onDiscard,
  className,
  hint = 'Changes preview live. Saved for this account only.',
}: {
  hint?: string
  dirty: boolean
  saving: boolean
  confirming: boolean
  onCancel: () => void
  onSave: () => void
  onKeep: () => void
  onDiscard: () => void
  className?: string
}) {
  if (confirming)
    return (
      <div role="alert" className={cn('flex flex-wrap items-center justify-end gap-2.5', className)}>
        <span className="mr-auto text-13 text-fg">Discard your unsaved changes?</span>
        <Button type="button" variant="ghost" size="sm" onClick={onKeep}>
          Keep editing
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onDiscard}>
          Discard
        </Button>
      </div>
    )
  return (
    <div className={cn('flex flex-wrap items-center justify-end gap-2.5', className)}>
      <span className="mr-auto min-w-40 flex-1 text-12 text-fg-faint">{hint}</span>
      <Button type="button" variant="ghost" size="sm" className="max-md:h-11" onClick={onCancel} disabled={saving}>
        Cancel
      </Button>
      <Button type="button" size="sm" className="max-md:h-11" onClick={onSave} disabled={!dirty || saving}>
        {saving ? 'Saving' : 'Save'}
      </Button>
    </div>
  )
}

const same = (a: ProfileCustomisation, b: ProfileCustomisation) =>
  a.theme === b.theme &&
  a.textureStrength === b.textureStrength &&
  a.bio.trim() === b.bio.trim() &&
  a.splash?.championId === b.splash?.championId &&
  a.splash?.skinNum === b.splash?.skinNum &&
  a.splash?.focusY === b.splash?.focusY &&
  a.favChampions.join() === b.favChampions.join()

/**
 * Draft state for the form: `draft` previews live, `save()` writes it (bio errors land under the field, anything else
 * is a toast with Retry and the form stays open), `reset()` drops the changes.
 */
export function useCustomiseDraft(puuid: string | undefined, saved: ProfileCustomisation, onSaved?: () => void) {
  const { saveCustomisation } = useAccount()
  const [draft, setDraft] = useState(saved)
  const [saving, setSaving] = useState(false)
  const [bioError, setBioError] = useState<string | null>(null)
  const dirty = !same(draft, saved)
  const save = async (): Promise<void> => {
    if (!puuid) return
    setSaving(true)
    setBioError(null)
    try {
      const { splash, theme, favChampions, bio, textureStrength } = draft
      await saveCustomisation(puuid, { splash, theme, favChampions, bio: bio.trim(), textureStrength })
      showToast({ id: 'customise', title: 'Profile look saved' })
      onSaved?.()
    } catch (e) {
      const text = BIO_ERROR_TEXT[e instanceof Error ? e.message : '']
      if (text) setBioError(text)
      else
        showToast({
          id: 'customise',
          tone: 'error',
          title: "Couldn't save your look",
          meta: 'Check your connection',
          actions: [{ label: 'Retry', onClick: () => void save() }],
        })
    } finally {
      setSaving(false)
    }
  }
  return {
    draft,
    dirty,
    saving,
    bioError,
    change: (patch: Partial<ProfileCustomisation>) => {
      if ('bio' in patch) setBioError(null)
      setDraft((d) => ({ ...d, ...patch }))
    },
    reset: () => {
      setDraft(saved)
      setBioError(null)
    },
    save,
  }
}
