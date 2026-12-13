import { Ban, Check, Pause, Play, RefreshCw, TriangleAlert, X } from 'lucide-react'
import { createContext, type ReactNode, type RefObject, useContext, useState } from 'react'
import { InitialAvatar } from '../account/avatar.tsx'
import { Button } from '../components/button.tsx'
import { AppDialog } from '../components/dialog.tsx'
import { Skeleton } from '../components/skeleton.tsx'
import { showToast } from '../components/toast.tsx'
import { cn } from '../lib/utils.ts'
import { useSecondsAgo } from './use-query.ts'

/** Site + desktop versions for the sidebar footer and the Releases headers (the layout's overview read; null = unread). */
export type AdminVersions = {
  site: string
  deployedAt: string
  desktop: string | null
  releasedAt: string | null
} | null
export const AdminVersionsContext = createContext<AdminVersions>(null)
export const useAdminVersions = () => useContext(AdminVersionsContext)

/** The route params the admin views need from the app's router. */
export type AdminNav = { navigate: (href: string) => void }

export const inputClass =
  'h-9 w-full rounded-fc bg-ground px-2.5 text-14 text-fg seam placeholder:text-fg-faint hover:border-seam-strong focus-visible:border-accent max-md:h-11 max-md:text-16'
export const labelClass = 'text-13 font-semibold text-fg'
export const hintClass = 'text-12 text-fg-faint'

export function PageHead({ title, aside }: { title: string; aside?: ReactNode }) {
  return (
    <div className="mb-[18px] flex flex-wrap items-end justify-between gap-3">
      <h1 className="font-label text-24 leading-tight font-bold">{title}</h1>
      {aside && <div className="text-14 text-fg-sub">{aside}</div>}
    </div>
  )
}

export function Chip({ accent, children, className }: { accent?: boolean; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-[3px] px-1.5 py-1 text-11 leading-none font-semibold whitespace-nowrap',
        accent ? 'bg-accent/13 text-accent' : 'bg-seam text-fg-sub',
        className,
      )}
    >
      {children}
    </span>
  )
}

export type Tone = 'ok' | 'warn' | 'bad' | 'off'
const TONE = {
  ok: { Icon: Check, word: 'OK', cls: 'text-fg [&_svg]:text-win' },
  warn: { Icon: TriangleAlert, word: 'Needs you', cls: 'text-warn' },
  bad: { Icon: X, word: 'Failing', cls: 'text-loss' },
  off: { Icon: Ban, word: 'Off', cls: 'text-fg-faint' },
} as const

/** Icon + word (never colour alone). */
export function Status({ tone, word, wrap }: { tone: Tone; word?: string | undefined; wrap?: boolean }) {
  const { Icon, word: w, cls } = TONE[tone]
  return (
    <span
      className={cn(
        'inline-flex gap-1.5 text-13 font-semibold',
        wrap ? 'items-start [&_svg]:mt-px' : 'items-center whitespace-nowrap',
        cls,
      )}
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {word ?? w}
    </span>
  )
}

export function Switch({
  checked,
  label,
  onChange,
  disabled,
}: {
  checked: boolean
  label: string
  onChange: (on: boolean) => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-6 w-10 shrink-0 cursor-pointer rounded-full transition-colors duration-150 after:absolute after:top-[3px] after:left-[3px] after:size-[18px] after:rounded-full after:transition-transform after:duration-150 after:ease-out disabled:cursor-default disabled:opacity-50 max-md:my-[10px]',
        checked ? 'bg-accent after:translate-x-4 after:bg-accent-ink' : 'bg-seam-strong after:bg-fg-sub',
      )}
    />
  )
}

/** A radio-style card (Tone, Sign-ins). */
export function RadioCard({
  checked,
  onSelect,
  title,
  hint,
  name,
  className,
}: {
  checked: boolean
  onSelect: () => void
  title: string
  hint?: string
  name: string
  className?: string
}) {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-start gap-2.5 rounded-fc px-3 py-2.5 seam has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent',
        checked && 'border-accent bg-accent/5',
        className,
      )}
    >
      <input type="radio" name={name} checked={checked} onChange={onSelect} className="peer sr-only" />
      <i
        aria-hidden="true"
        className={cn(
          'mt-0.5 size-4 shrink-0 rounded-full',
          checked ? 'border-[5px] border-accent' : 'border-2 border-seam-strong',
        )}
      />
      <span className="min-w-0">
        <b className="block text-14 leading-snug font-semibold">{title}</b>
        {hint && <span className={cn('block', hintClass)}>{hint}</span>}
      </span>
    </label>
  )
}

// ─── States ───

/** Error panel: what failed (cheeky) and Try again. */
export function ErrorBlock({ copy, onRetry, className }: { copy: string; onRetry: () => void; className?: string }) {
  return (
    <div role="alert" className={cn('rounded-fc bg-raised px-5 py-10 text-center seam', className)}>
      <TriangleAlert aria-hidden="true" className="mx-auto size-7 text-fg-sub" />
      <h2 className="mt-2 mb-1 font-label text-20 font-bold">Well, that didn't work</h2>
      <p className="mb-4 text-14 text-fg-sub">{copy}</p>
      <Button variant="outline" onClick={onRetry}>
        <RefreshCw aria-hidden="true" />
        Try again
      </Button>
    </div>
  )
}

export function EmptyBlock({
  icon,
  title = 'Nothing here yet',
  copy,
  className,
}: {
  icon: ReactNode
  title?: string
  copy: string
  className?: string
}) {
  return (
    <div className={cn('rounded-fc bg-raised px-5 py-10 text-center seam', className)}>
      <span aria-hidden="true" className="mx-auto block w-fit text-fg-sub [&_svg]:size-7">
        {icon}
      </span>
      <h2 className="mt-2 mb-1 font-label text-20 font-bold">{title}</h2>
      <p className="text-14 text-fg-sub">{copy}</p>
    </div>
  )
}

/** Skeleton shapes, as in the mock's Loading state. */
export function PageSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      <Skeleton className="mb-3 h-[70px] w-full rounded-fc" />
      <div className="mb-3 grid gap-4 md:grid-cols-2">
        <Skeleton className="h-[220px] rounded-fc" />
        <Skeleton className="h-[220px] rounded-fc" />
      </div>
      <Skeleton className="h-40 w-full rounded-fc" />
    </div>
  )
}

/** "● Live · refreshed N s ago · every 5 s" + Pause. */
export function LiveBar({
  at,
  paused,
  onPause,
  every = 5,
}: {
  /** ms timestamp of the newest success; the seconds counter ticks in here so only this line re-renders. */
  at: number | undefined
  paused: boolean
  onPause: (p: boolean) => void
  every?: number
}) {
  const seconds = useSecondsAgo(at, !paused)
  return (
    <div className="mb-4 flex items-center gap-2.5 text-13 text-fg-sub">
      <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', paused ? 'bg-fg-faint' : 'bg-win')} />
      <span>
        {paused ? 'Paused' : 'Live'} · refreshed {seconds} s ago · every {every} s
      </span>
      <span className="flex-1" />
      <Button size="sm" variant="outline" className="max-md:h-11" onClick={() => onPause(!paused)}>
        {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
        {paused ? 'Resume' : 'Pause'}
      </Button>
    </div>
  )
}

// ─── Mutations ───

let seq = 0
export const toastOk = (title: string, meta?: string) =>
  showToast({ id: `admin-ok-${++seq}`, title, ...(meta && { meta }) })
/** An error's own words when they are short prose; a JSON/validation dump or a stack says nothing to an admin. */
const sayable = (e: unknown) =>
  e instanceof Error && e.message && e.message.length <= 120 && !/^[[{]/.test(e.message) ? e.message : undefined
export const toastFail = (title: string, e: unknown) =>
  showToast({
    id: `admin-fail-${++seq}`,
    tone: 'error',
    title,
    meta: sayable(e) ?? 'Nothing was changed. Try again in a moment.',
  })

/** Runs a mutation with a busy flag; success and failure toasts are the caller's (`ok`/`fail` titles). */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null)
  const run = async <T,>(
    key: string,
    f: () => Promise<T>,
    msg: { ok: string | ((r: T) => string); fail: string; meta?: string },
  ): Promise<{ ok: true; value: T } | { ok: false }> => {
    setBusy(key)
    try {
      const value = await f()
      toastOk(typeof msg.ok === 'function' ? msg.ok(value) : msg.ok, msg.meta)
      return { ok: true, value }
    } catch (e) {
      toastFail(msg.fail, e)
      return { ok: false }
    } finally {
      setBusy(null)
    }
  }
  return { busy, run }
}

/** A user's picture (provider avatar) or their initial. */
export function UserAvatar({ name, url, size }: { name: string; url: string | null; size: number }) {
  const [broken, setBroken] = useState(false)
  if (url && !broken)
    return (
      <img
        src={url}
        alt=""
        width={size}
        height={size}
        onError={() => setBroken(true)}
        className="shrink-0 rounded-full bg-raised-2"
        style={{ width: size, height: size }}
      />
    )
  return <InitialAvatar name={name} size={size} />
}

/** Confirm dialog (destructive ones use the danger button). The dialog stays open while busy and after a failure. */
export function ConfirmDialog({
  open,
  onClose,
  title,
  description,
  children,
  confirm,
  busyLabel,
  danger,
  solid,
  disabled,
  busy,
  onConfirm,
  initialFocus,
  returnFocus,
}: {
  /** Focused when the dialog opens instead of the first button (a field to type in). */
  initialFocus?: RefObject<HTMLElement | null>
  /** Focused when it closes (its opener, which a menu item can't be: it is gone by then). */
  returnFocus?: RefObject<HTMLElement | null>
  open: boolean
  onClose: () => void
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
  confirm: ReactNode
  busyLabel: string
  danger?: boolean
  /** Filled loss colour (the Delete confirm in the mock); else the outline danger button. */
  solid?: boolean
  disabled?: boolean
  busy: boolean
  onConfirm: () => void
}) {
  return (
    <AppDialog
      open={open}
      wide
      onOpenChange={(o) => {
        if (!o && !busy) onClose()
      }}
      title={title}
      description={description}
      onOpenAutoFocus={(e) => {
        if (!initialFocus?.current) return
        e.preventDefault()
        initialFocus.current.focus()
      }}
      onCloseAutoFocus={(e) => {
        if (!returnFocus?.current) return
        e.preventDefault()
        returnFocus.current.focus()
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!disabled && !busy) onConfirm()
        }}
      >
        {children}
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" className="max-md:h-11" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant={danger ? 'danger' : 'default'}
            size="sm"
            disabled={disabled || busy}
            className={cn(
              solid && 'border-loss bg-loss text-ground hover:bg-loss/85 hover:text-ground active:bg-loss/75',
            )}
          >
            {busy ? busyLabel : confirm}
          </Button>
        </div>
      </form>
    </AppDialog>
  )
}
