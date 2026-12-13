import type { AdminSettings, ScraperSourceId, SignInsMode, SiteSettings } from '@towerdive/shared'
import { Check } from 'lucide-react'
import { cloneElement, type ReactElement, useEffect, useId, useState } from 'react'
import { Button } from '../components/button.tsx'
import { Panel } from '../components/panel.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { dismissToast, showToast } from '../components/toast.tsx'
import { cn } from '../lib/utils.ts'
import { useAdminApi } from './api.ts'
import { sourceName } from './audit-text.tsx'
import { COPY } from './copy.ts'
import { relative } from './format.ts'
import { SourceBars } from './lazy-charts.tsx'
import {
  ErrorBlock,
  hintClass,
  inputClass,
  labelClass,
  PageHead,
  RadioCard,
  Status,
  Switch,
  toastFail,
  toastOk,
} from './parts.tsx'
import { useQuery } from './use-query.ts'

type Key = keyof SiteSettings
const LABEL: Record<Key, string> = {
  banner: 'Banner',
  maintenance: 'Maintenance',
  signIns: 'Sign-ins',
  sources: 'Sources',
}
const UNDO_MS = 10_000
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

const SIGN_INS: { id: SignInsMode; title: string; hint: string }[] = [
  { id: 'open', title: 'Open', hint: 'Anyone can sign in and new accounts are created.' },
  {
    id: 'existing',
    title: 'Existing accounts only',
    hint: 'No new accounts. People who already have one still sign in.',
  },
  { id: 'closed', title: 'Closed', hint: 'Only admins can sign in. Everyone else sees "Sign-ins are paused".' },
]

/** One panel's Unsaved changes / Discard / Save row (decision 10). */
function SaveRow({
  dirty,
  busy,
  tick,
  valid = true,
  onSave,
  onDiscard,
}: {
  dirty: boolean
  busy: boolean
  tick: boolean
  valid?: boolean
  onSave: () => void
  onDiscard: () => void
}) {
  return (
    <div className="mt-1 flex items-center justify-end gap-2">
      {dirty && <span className="flex-1 text-12 text-fg-faint">Unsaved changes</span>}
      <Button variant="ghost" disabled={!dirty || busy} onClick={onDiscard} className="max-md:h-11">
        Discard
      </Button>
      <Button disabled={!dirty || busy || !valid} onClick={onSave} className="max-md:h-11">
        {busy ? (
          'Saving…'
        ) : tick ? (
          <>
            <Check aria-hidden="true" className="motion-safe:animate-[fc-stamp_300ms_ease-out]" />
            Saved
          </>
        ) : (
          'Save'
        )}
      </Button>
    </div>
  )
}

function Field({
  label,
  error,
  children,
}: {
  label: string
  error?: string | undefined
  children: ReactElement<{ 'aria-invalid'?: boolean; 'aria-describedby'?: string }>
}) {
  const errId = useId()
  return (
    <div className="mb-3.5 flex flex-col gap-1.5">
      {/* biome-ignore lint/a11y/noLabelWithoutControl: the input is passed as `children` */}
      <label className="flex flex-col gap-1.5">
        <span className={labelClass}>{label}</span>
        {error ? cloneElement(children, { 'aria-invalid': true, 'aria-describedby': errId }) : children}
      </label>
      {error && (
        <span id={errId} role="alert" className="text-12 text-loss">
          {error}
        </span>
      )}
    </div>
  )
}

function validLink(s: string) {
  if (!s.trim()) return true
  try {
    return /^https?:$/.test(new URL(s.trim()).protocol)
  } catch {
    return false
  }
}

function SettingsForm({ initial }: { initial: AdminSettings }) {
  const api = useAdminApi()
  const [saved, setSaved] = useState<SiteSettings>(initial.settings)
  const [draft, setDraft] = useState<SiteSettings>(initial.settings)
  const [busy, setBusy] = useState<Key | null>(null)
  const [tick, setTick] = useState<Key | null>(null)
  useEffect(() => {
    if (!tick) return
    const t = setTimeout(() => setTick(null), 1600)
    return () => clearTimeout(t)
  }, [tick])
  const dirty = (k: Key) => !same(draft[k], saved[k])
  const discard = (k: Key) => setDraft((d) => ({ ...d, [k]: saved[k] }))

  /** Saves one panel, then offers Undo for 10 s: a toast with a draining bar that re-saves the old values. */
  async function save(k: Key) {
    const prev = saved[k]
    setBusy(k)
    try {
      const next = await api.patchSettings({ [k]: draft[k] })
      setSaved(next)
      setDraft((d) => ({ ...d, [k]: next[k] }))
      setTick(k)
      const id = `settings-undo-${k}`
      showToast({
        id,
        title: `${LABEL[k]} saved`,
        leading: <Check aria-hidden="true" className="size-4 text-fg-sub" />,
        persistent: true,
        drain: UNDO_MS,
        startedAt: Date.now(),
        actions: [
          {
            label: 'Undo',
            onClick: async () => {
              dismissToast(id)
              try {
                const back = await api.patchSettings({ [k]: prev }, { undo: true })
                setSaved(back)
                setDraft((d) => ({ ...d, [k]: back[k] }))
                toastOk(`Undid ${LABEL[k].toLowerCase()} change · logged`)
              } catch (e) {
                toastFail(`Couldn't undo the ${LABEL[k].toLowerCase()} change`, e)
              }
            },
          },
        ],
      })
      setTimeout(() => dismissToast(id), UNDO_MS)
    } catch (e) {
      toastFail(`Couldn't save ${LABEL[k].toLowerCase()}`, e)
    } finally {
      setBusy(null)
    }
  }

  const b = draft.banner
  const linkOk = validLink(b.link ?? '')
  const textMissing = b.on && !b.text.trim()
  const setBanner = (p: Partial<SiteSettings['banner']>) => setDraft((d) => ({ ...d, banner: { ...d.banner, ...p } }))
  const row = (k: Key) => ({
    dirty: dirty(k),
    busy: busy === k,
    tick: tick === k,
    onSave: () => save(k),
    onDiscard: () => discard(k),
  })

  return (
    <div className="grid gap-4">
      <Panel title="Announcement banner">
        <div className="p-4">
          <div className="mb-3 flex items-center gap-2.5">
            <Switch checked={b.on} label="Show a banner on the website and app" onChange={(on) => setBanner({ on })} />
            <span className="flex-1">Show a banner on the website and app</span>
          </div>
          <Field label="Message" error={textMissing ? 'Add the banner text before turning it on.' : undefined}>
            <input
              className={inputClass}
              maxLength={200}
              value={b.text}
              onChange={(e) => setBanner({ text: e.target.value })}
            />
          </Field>
          <div className="grid gap-x-4 md:grid-cols-2">
            <Field label="Link (optional)" error={linkOk ? undefined : 'Use a full link starting with https://'}>
              <input
                className={inputClass}
                type="url"
                inputMode="url"
                maxLength={500}
                value={b.link ?? ''}
                onChange={(e) => {
                  const { link: _drop, ...rest } = b
                  const v = e.target.value
                  setDraft((d) => ({ ...d, banner: v ? { ...rest, link: v } : rest }))
                }}
              />
            </Field>
            <Field label="Link label (optional)">
              <input
                className={inputClass}
                maxLength={40}
                placeholder="Status"
                value={b.linkLabel ?? ''}
                onChange={(e) => {
                  const { linkLabel: _drop, ...rest } = b
                  const v = e.target.value
                  setDraft((d) => ({ ...d, banner: v ? { ...rest, linkLabel: v } : rest }))
                }}
              />
            </Field>
          </div>
          <fieldset className="mb-3.5 flex flex-col gap-1.5">
            <legend className={cn(labelClass, 'mb-1.5')}>Tone</legend>
            <div className="flex gap-2">
              {(['info', 'warn'] as const).map((t) => (
                <RadioCard
                  key={t}
                  name="banner-tone"
                  className="flex-1"
                  checked={b.tone === t}
                  onSelect={() => setBanner({ tone: t })}
                  title={t === 'info' ? 'Info' : 'Warning'}
                />
              ))}
            </div>
          </fieldset>
          <p className={cn('mb-2.5', hintClass)}>People who dismiss it see it again when the text changes.</p>
          <SaveRow {...row('banner')} valid={linkOk && !textMissing} />
        </div>
      </Panel>

      <Panel title="Maintenance mode">
        <div className="p-4">
          <div className="mb-3 flex items-center gap-2.5">
            <Switch
              checked={draft.maintenance.on}
              label="Show the maintenance screen to everyone but admins"
              onChange={(on) => setDraft((d) => ({ ...d, maintenance: { ...d.maintenance, on } }))}
            />
            <span className="flex-1">Show the maintenance screen to everyone but admins</span>
          </div>
          {draft.maintenance.on && (
            <p className="mb-3 flex items-center gap-1.5 text-13 font-semibold text-warn">
              <Status tone="warn" wrap word="On now: visitors see the maintenance screen." />
            </p>
          )}
          <Field label="Message">
            <textarea
              rows={2}
              maxLength={300}
              className={cn(inputClass, 'h-auto resize-y py-2')}
              value={draft.maintenance.message}
              onChange={(e) => setDraft((d) => ({ ...d, maintenance: { ...d.maintenance, message: e.target.value } }))}
            />
          </Field>
          <SaveRow {...row('maintenance')} />
        </div>
      </Panel>

      <Panel title="Sign-ins">
        <div className="p-4">
          <div className="mb-2 grid gap-2" role="radiogroup" aria-label="Who can sign in">
            {SIGN_INS.map((s) => (
              <RadioCard
                key={s.id}
                name="sign-ins"
                checked={draft.signIns === s.id}
                onSelect={() => setDraft((d) => ({ ...d, signIns: s.id }))}
                title={s.title}
                hint={s.hint}
              />
            ))}
          </div>
          <SaveRow {...row('signIns')} />
        </div>
      </Panel>

      <Panel title="Data sources">
        <div className="p-4">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
            {initial.sources.map((s) => {
              const on = draft.sources[s.id as ScraperSourceId] ?? true
              const tone = !on ? 'off' : s.status === 'failing' ? 'bad' : 'ok'
              return (
                <div key={s.id} className="min-w-0 rounded-fc bg-ground p-3">
                  <div className="flex items-center gap-2">
                    <b className="min-w-0 flex-1 truncate">{sourceName(s.id)}</b>
                    <Switch
                      checked={on}
                      label={`${sourceName(s.id)} source`}
                      onChange={(v) => setDraft((d) => ({ ...d, sources: { ...d.sources, [s.id]: v } }))}
                    />
                  </div>
                  <div className="my-1.5">
                    <Status tone={tone} />
                  </div>
                  <SourceBars days={s.days} />
                  <div className="mt-1 text-12 text-fg-faint">
                    7 days · {s.lastOkAt ? `last ${relative(s.lastOkAt)}` : 'no successful run yet'}
                  </div>
                </div>
              )
            })}
          </div>
          <p className={cn('my-2.5', hintClass)}>
            A source turned off is skipped on the next worker run; its stored data stays until it ages out.
          </p>
          <SaveRow {...row('sources')} />
        </div>
      </Panel>
    </div>
  )
}

/** Settings (decisions 10-11): a panel each for banner, maintenance, sign-ins and sources; save per panel + 10 s Undo. */
export function SettingsView() {
  const api = useAdminApi()
  const q = useQuery('settings', () => api.settings())
  return (
    <>
      <PageHead title="Settings" />
      {q.data ? (
        <SettingsForm initial={q.data} />
      ) : q.loading ? (
        <div role="status" aria-busy="true" className="grid gap-4">
          <span className="sr-only">Loading settings</span>
          <Skeleton className="h-[220px] w-full rounded-fc" />
          <Skeleton className="h-[180px] w-full rounded-fc" />
          <Skeleton className="h-[260px] w-full rounded-fc" />
          <Skeleton className="h-80 w-full rounded-fc" />
        </div>
      ) : (
        <ErrorBlock copy={COPY.settings.error} onRetry={q.refetch} />
      )}
    </>
  )
}
