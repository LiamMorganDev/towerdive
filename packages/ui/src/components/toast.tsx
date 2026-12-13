import { X } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { cn } from '../lib/utils.ts'
import { Button } from './button.tsx'

/** One toast. `leading` is the avatar/icon/spinner; `persistent` toasts stay until dismissed or replaced. */
export type ToastSpec = {
  id: string
  title: ReactNode
  meta?: ReactNode
  leading?: ReactNode
  actions?: { label: string; onClick: () => void }[]
  persistent?: boolean | undefined
  tone?: 'default' | 'error' | undefined
  /** Actions in a row under the text (and ✕ kept), e.g. the game-over toast's See summary + Copy card. */
  actionsBelow?: boolean | undefined
  /** Countdown toasts: a 2px bar empties over this many ms (the import toast's bar)… */
  drain?: number | undefined
  /** …counted from this time (ms), so the bar and the countdown text share one clock. */
  startedAt?: number | undefined
}

const AUTO_CLOSE_MS = 6000
let toasts: ToastSpec[] = []
const listeners = new Set<() => void>()
const emit = () => {
  for (const l of listeners) l()
}

/**
 * Shows a toast in the bottom-right stack, or replaces the one with its id in place (moving it would re-insert its DOM
 * node, replaying the entrance and restarting a countdown's drain bar).
 */
export function showToast(t: ToastSpec) {
  toasts = toasts.some((x) => x.id === t.id) ? toasts.map((x) => (x.id === t.id ? t : x)) : [...toasts, t]
  emit()
}
export function dismissToast(id: string) {
  if (!toasts.some((t) => t.id === id)) return
  toasts = toasts.filter((t) => t.id !== id)
  emit()
}

function useToasts() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => toasts,
    () => toasts,
  )
}

function ToastCard({ t }: { t: ToastSpec }) {
  const [paused, setPaused] = useState(false)
  const left = useRef(AUTO_CLOSE_MS)
  useEffect(() => {
    if (t.persistent || paused) return
    const start = Date.now()
    const timer = setTimeout(() => dismissToast(t.id), left.current)
    return () => {
      clearTimeout(timer)
      left.current -= Date.now() - start
    }
  }, [t.id, t.persistent, paused])
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: hover/focus only pause the auto-close timer
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={cn(
        'relative flex min-w-0 gap-2.5 overflow-hidden rounded-fc bg-raised py-2.5 pr-2 pl-3 seam animate-[fc-rise_200ms_var(--ease-out-expo)]',
        t.actionsBelow ? 'items-start' : 'items-center',
        t.tone === 'error' && 'border-[color-mix(in_oklab,var(--color-loss)_55%,var(--color-seam))]',
      )}
    >
      {t.leading && <span className="flex shrink-0 items-center">{t.leading}</span>}
      <span className="min-w-0 flex-1">
        <b className="block text-14 font-semibold text-fg">{t.title}</b>
        {t.meta && <span className="block text-12 text-fg-faint">{t.meta}</span>}
        {t.actionsBelow && (
          <span className="mt-1.5 -ml-2 flex flex-wrap gap-1">
            {t.actions?.map((a) => (
              <Button key={a.label} variant="ghost" size="sm" className="h-7 px-2 max-md:h-11" onClick={a.onClick}>
                {a.label}
              </Button>
            ))}
          </span>
        )}
      </span>
      {!t.actionsBelow &&
        t.actions?.map((a) => (
          <Button
            key={a.label}
            variant="ghost"
            size="sm"
            className="shrink-0 px-2 max-md:h-11"
            onClick={() => {
              a.onClick()
            }}
          >
            {a.label}
          </Button>
        ))}
      {/* Toasts with actions close through them (Undo, Cancel) or time out; the rest get ✕ (mock decision 17). */}
      {(t.actionsBelow || !t.actions?.length) && (
        <button
          type="button"
          aria-label="Dismiss"
          onClick={() => dismissToast(t.id)}
          className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-[4px] text-fg-faint hover:bg-raised-2 hover:text-fg max-md:size-11"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      )}
      {!!t.drain && <DrainBar key={t.startedAt} ms={t.drain} startedAt={t.startedAt} />}
    </div>
  )
}

/** Countdown bar. The offset into the countdown is fixed at mount: re-applying it each render would double the speed. */
function DrainBar({ ms, startedAt }: { ms: number; startedAt?: number | undefined }) {
  const [delay] = useState(() => (startedAt ? startedAt - Date.now() : 0))
  return (
    <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-seam">
      <i
        className="block h-full origin-left bg-fg-sub animate-[fc-drain_2s_linear_forwards] motion-reduce:animate-none"
        style={{ animationDuration: `${ms}ms`, animationDelay: `${delay}ms` }}
      />
    </span>
  )
}

/**
 * Bottom-right toast stack (where the desktop import toast always was), polite live region. Mount once per app;
 * `children` (the desktop import toast, its own live region) sit at the top of the stack. `held` (quiet in game) keeps
 * the stack and its live region mounted but empty: toasts stay in the store and show again on release (auto-close
 * timers restart then), so the live region announces them as they come back.
 */
export function ToastStack({ children, held }: { children?: ReactNode; held?: boolean | undefined }) {
  const list = useToasts()
  return (
    <div className="fixed right-[calc(1rem+env(safe-area-inset-right))] bottom-[calc(1rem+env(safe-area-inset-bottom))] z-45 grid w-[360px] max-w-[calc(100%-32px)] gap-2">
      {!held && children}
      <div role="status" aria-live="polite" className="grid gap-2 empty:hidden">
        {!held && list.map((t) => <ToastCard key={t.id} t={t} />)}
      </div>
    </div>
  )
}

/** The small spinner used in waiting toasts. */
export function Spinner({ className }: { className?: string | undefined }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block size-3.5 shrink-0 animate-spin rounded-full border-2 border-seam-strong border-t-accent motion-reduce:animate-none',
        className,
      )}
    />
  )
}
