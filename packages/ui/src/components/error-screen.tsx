import { ArrowLeft, House, RotateCcw, Search } from 'lucide-react'
import { Component, type ReactNode, useEffect, useRef, useState } from 'react'
import { TopNav } from '../profile/nav.tsx'
import { SearchOverlay } from '../search/search-overlay.tsx'
import { StatsFooter } from '../stats/page-shell.tsx'
import type { Navigate } from '../tiers/parts.tsx'
import { TowerMark } from './brand.tsx'
import { Button } from './button.tsx'
import { CenteredMessage } from './centered-message.tsx'

// ─── Classification + retry schedule (pure, tested) ───

const NETWORK = /failed to fetch|networkerror|load failed|fetch failed/i
const DOWN = /(?:^|\D)50[234](?:\D|$)|econnrefused|connection refused/i

/** Offline = no connection, a fetch that never reached a server, or the api answering 502/503/504. Else a real error. */
export function classifyError(
  error: unknown,
  online = typeof navigator === 'undefined' || navigator.onLine !== false,
): 'offline' | 'error' {
  if (!online) return 'offline'
  if (error == null) return 'error'
  const status = (error as { status?: unknown }).status
  if (status === 502 || status === 503 || status === 504) return 'offline'
  // By message, not `instanceof TypeError`: web SSR hands the client a plain Error with the same message.
  const msg = error instanceof Error ? error.message : ''
  return NETWORK.test(msg) || DOWN.test(msg) ? 'offline' : 'error'
}

const RETRY_S = [8, 15, 30]
/** Seconds before the next automatic retry after `failures` failed ones in a row. */
export const retryDelay = (failures: number) => RETRY_S[Math.min(failures, RETRY_S.length - 1)] ?? 30

// ─── Shared bits ───

export type ErrorEnv = { surface: 'web' | 'desktop'; version?: string | undefined; dev?: boolean | undefined }
type Kind = 'error' | 'notFound' | 'offline'

const COPY: Record<Kind | 'root', [string, string]> = {
  error: [
    'You facechecked a bug',
    'This page hit an error on our side. Nothing you saved is affected. Try again, or head home.',
  ],
  notFound: [
    'Nothing in this brush',
    "That link doesn't go anywhere on towerdive. Search for a player or champion instead.",
  ],
  offline: ['Lost connection', 'Your connection or our server dropped. Check your internet, then try again.'],
  root: [
    'Stuck on the loading screen',
    "towerdive couldn't start. Reload the page; if it keeps happening, try again in a minute.",
  ],
}

const actions = 'flex flex-wrap justify-center gap-2 max-sm:flex-col max-sm:items-stretch'
const tall = 'max-sm:h-11'

// Logged once per error object (StrictMode and re-renders would repeat it).
const logged = new WeakSet<object>()
function useLogOnce(error: unknown) {
  useEffect(() => {
    if (error === null || typeof error !== 'object' || logged.has(error)) return
    logged.add(error)
    console.error(error)
  }, [error])
}

/** Message, route, surface + version and time; the stack in dev builds only. Built after mount (no SSR mismatch). */
function useDetails(error: unknown, env: ErrorEnv) {
  const [text, setText] = useState(() => errorMessage(error))
  useEffect(() => {
    const where = window.location.pathname + window.location.search + window.location.hash
    const lines = [
      errorMessage(error),
      `at ${where} · ${env.surface}${env.version ? ` ${env.version}` : ''} · ${new Date().toISOString()}`,
    ]
    // V8 stacks start with the message line already shown above.
    if (env.dev && error instanceof Error && error.stack) lines.push('', error.stack.replace(`${lines[0]}\n`, ''))
    setText(lines.join('\n'))
  }, [error, env.surface, env.version, env.dev])
  return text
}

function errorMessage(error: unknown) {
  if (error instanceof Error) return `${error.name}: ${error.message}`
  try {
    return String(error ?? 'Unknown error')
  } catch {
    return 'Unknown error'
  }
}

/** Collapsed "Show details": the error in a mono box and Copy details (clipboard, else the text is selected). */
function Details({ error, env }: { error: unknown; env: ErrorEnv }) {
  const text = useDetails(error, env)
  const box = useRef<HTMLPreElement>(null)
  const [copied, setCopied] = useState<'copied' | 'select' | null>(null)
  useEffect(() => {
    if (copied !== 'copied') return
    const t = setTimeout(() => setCopied(null), 1500)
    return () => clearTimeout(t)
  }, [copied])
  const copy = () => {
    const select = () => {
      const sel = window.getSelection()
      if (box.current && sel) sel.selectAllChildren(box.current)
      setCopied('select')
    }
    if (!navigator.clipboard?.writeText) return select()
    navigator.clipboard.writeText(text).then(() => setCopied('copied'), select)
  }
  return (
    <details className="mx-auto mt-6 max-w-[560px] text-left">
      <summary className="w-fit cursor-pointer rounded-[4px] text-13 text-fg-faint hover:text-fg-sub max-sm:py-3">
        Show details
      </summary>
      <pre
        ref={box}
        className="mt-2 max-h-[320px] overflow-auto rounded-fc bg-raised-2 p-3 font-mono text-12 leading-normal whitespace-pre-wrap text-fg-sub seam [overflow-wrap:anywhere]"
      >
        {text}
      </pre>
      <Button variant="ghost" size="sm" onClick={copy} className="mt-2 h-7 px-2 max-sm:h-11">
        {copied === 'copied' ? 'Copied' : 'Copy details'}
      </Button>
      {/* Announced through the screen's non-atomic alert. */}
      <span className="sr-only">
        {copied === 'copied' ? 'Details copied' : copied === 'select' ? 'Details selected, press Ctrl C to copy' : ''}
      </span>
    </details>
  )
}

// Retries fired in a row. Module-level so the back-off survives the screen remounting after a failed retry.
const streak = { n: 0, last: 0 }

/** Counts down and calls `retry` (8 → 15 → 30 s); paused while offline, retries at once when the connection is back. */
function useAutoRetry(retry: () => void, enabled: boolean) {
  const latest = useRef(retry)
  useEffect(() => {
    latest.current = retry
  })
  const [left, setLeft] = useState(RETRY_S[0] ?? 8)
  const [paused, setPaused] = useState(false)
  const fire = useRef(() => {})
  useEffect(() => {
    if (!enabled) return
    // shortcut: a gap longer than the longest wait means the last streak ended (recovered); counts restart at 8 s.
    if (Date.now() - streak.last > 45_000) streak.n = 0
    let n = retryDelay(streak.n)
    setLeft(n)
    fire.current = () => {
      streak.n += 1
      streak.last = Date.now()
      n = retryDelay(streak.n)
      setLeft(n)
      latest.current()
    }
    const tick = () => {
      if (navigator.onLine === false) return setPaused(true)
      setPaused(false)
      n -= 1
      if (n <= 0) fire.current()
      else setLeft(n)
    }
    // A flapping connection fires `online` repeatedly; one immediate retry per 2 s is enough.
    const online = () => {
      setPaused(false)
      if (Date.now() - streak.last > 2000) fire.current()
    }
    const offline = () => setPaused(true)
    setPaused(navigator.onLine === false)
    const id = setInterval(tick, 1000)
    window.addEventListener('online', online)
    window.addEventListener('offline', offline)
    return () => {
      clearInterval(id)
      window.removeEventListener('online', online)
      window.removeEventListener('offline', offline)
    }
  }, [enabled])
  return { left, paused, now: () => fire.current() }
}

/** 404 helper: looks like the search box; focusing or clicking it opens the universal search palette. */
function SearchField({ next }: { next: () => HTMLElement | null }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <label className="mx-auto mb-4 flex h-11 max-w-[420px] cursor-text items-center gap-2 rounded-fc bg-raised px-3 text-fg-faint seam hover:border-seam-strong has-focus-visible:border-accent">
        <Search aria-hidden="true" className="size-4 shrink-0" />
        <span className="sr-only">Search</span>
        <input
          readOnly
          aria-haspopup="dialog"
          placeholder="Search a player, champion, item…"
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          className="h-full min-w-0 flex-1 cursor-text bg-transparent text-16 text-fg outline-none placeholder:text-fg-faint"
        />
      </label>
      {open && (
        <SearchOverlay
          onClose={() => setOpen(false)}
          // Back on the field it would reopen at once, so focus moves on to the first action.
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            next()?.focus()
          }}
        />
      )}
    </>
  )
}

/** The tower mark drops in with a tilt, overshoots and settles once (static under reduced motion). */
function DivingMark({ size }: { size: 'lg' | 'md' }) {
  return (
    <TowerMark
      className={
        size === 'lg'
          ? 'mx-auto block h-11 w-[31px] animate-[fc-dive_700ms_cubic-bezier(.3,1.4,.5,1)_both]'
          : 'h-9 w-[25.5px]'
      }
    />
  )
}

// ─── In-shell screen ───

export type ErrorScreenProps = {
  kind: Kind
  error?: unknown
  /** Re-runs the route (router.invalidate()). */
  onRetry: () => void
  onNavigate?: Navigate | undefined
  /** Read after mount; Go back is hidden when it's false. */
  canGoBack?: (() => boolean) | undefined
  onBack?: (() => void) | undefined
  env: ErrorEnv
}

/** Full-page error, 404 or offline screen inside the normal frame (navbar + disclaimer footer). */
export function ErrorScreen(props: ErrorScreenProps) {
  useLogOnce(props.error)
  return (
    <Guard fallback={<RootErrorScreen error={props.error} env={props.env} />}>
      <div className="min-h-dvh">
        <TopNav onNavigate={props.onNavigate} />
        <main className="mx-auto max-w-[1440px] px-4 pt-10 pb-6 md:px-10 md:pt-[72px] md:pb-10">
          <ErrorBody {...props} />
        </main>
        <div className="mt-10">
          <StatsFooter />
        </div>
      </div>
    </Guard>
  )
}

function ErrorBody({ kind, error, onRetry, onNavigate, canGoBack, onBack, env }: ErrorScreenProps) {
  const [back, setBack] = useState(false)
  useEffect(() => {
    try {
      setBack(!!onBack && !!canGoBack?.())
    } catch {
      setBack(false)
    }
  }, [canGoBack, onBack])
  const retry = useAutoRetry(onRetry, kind === 'offline')
  const acts = useRef<HTMLDivElement>(null)
  const [title, body] = COPY[kind]
  const home = () => (onNavigate ? onNavigate('/') : window.location.assign('/'))
  return (
    // Not atomic: the countdown and "Copied" must not re-read the whole alert each time they change.
    <CenteredMessage
      role={kind === 'notFound' ? 'status' : 'alert'}
      aria-atomic="false"
      className="fc-stagger mx-auto max-w-[480px]"
      size="lg"
      heading="h1"
      title={title}
      body={body}
      mark={
        <div className="mb-4">
          <DivingMark size="lg" />
        </div>
      }
    >
      {kind === 'offline' && (
        // Hidden from screen readers so a tick doesn't speak every second; the sr-only line says it once.
        <p className="-mt-2 mb-4 text-13 text-fg-faint">
          <span className="sr-only">towerdive retries automatically.</span>
          <span aria-hidden="true">
            {retry.paused ? 'Waiting for your connection…' : `Retrying in ${retry.left} s…`}
          </span>
        </p>
      )}
      {kind === 'notFound' && <SearchField next={() => acts.current?.querySelector('button') ?? null} />}
      <div ref={acts} className={actions}>
        {kind !== 'notFound' && (
          <Button onClick={kind === 'offline' ? retry.now : onRetry} className={tall}>
            <RotateCcw aria-hidden="true" />
            {kind === 'offline' ? 'Try now' : 'Try again'}
          </Button>
        )}
        <Button variant={kind === 'notFound' ? 'default' : 'outline'} onClick={home} className={tall}>
          <House aria-hidden="true" />
          Go home
        </Button>
        {back && (
          <Button variant="outline" onClick={onBack} className={tall}>
            <ArrowLeft aria-hidden="true" />
            Go back
          </Button>
        )}
      </div>
      {kind === 'error' && <Details error={error} env={env} />}
    </CenteredMessage>
  )
}

// ─── Standalone root screen ───

/**
 * When the app shell itself failed: no navbar, no providers or context hooks, only the CSS and fonts.
 * Reload is a full page load.
 */
export function RootErrorScreen({ error, env }: { error?: unknown; env: ErrorEnv }) {
  useLogOnce(error)
  const [title, body] = COPY.root
  return (
    <main className="grid min-h-dvh place-items-center bg-ground p-6 text-fg">
      <CenteredMessage
        role="alert"
        aria-atomic="false"
        className="fc-stagger w-full max-w-[440px]"
        size="lg"
        heading="h1"
        title={title}
        body={body}
        mark={
          <div className="mb-6 flex items-center justify-center gap-2.5">
            <DivingMark size="md" />
            <span className="font-label text-30 leading-none font-bold tracking-[-0.01em]">
              tower<span className="text-accent">dive</span>
            </span>
          </div>
        }
      >
        <div className={actions}>
          <Button onClick={() => window.location.reload()} className={tall}>
            <RotateCcw aria-hidden="true" />
            Reload
          </Button>
        </div>
        <Details error={error} env={env} />
      </CenteredMessage>
    </main>
  )
}

/** If the in-shell frame itself throws (e.g. the navbar without its providers), show the standalone screen. */
class Guard extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}
