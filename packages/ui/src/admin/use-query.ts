import { useCallback, useEffect, useRef, useState } from 'react'

export type Query<T> = {
  data: T | undefined
  /** Set by the newest failed fetch; cleared by the next success. A failed poll keeps `data` (stale-while-error). */
  error: unknown
  /** No data to show yet: the first load, or a new key whose fetch failed or hasn't answered and left nothing. */
  loading: boolean
  /** `data` belongs to the previous key and a fetch for the current one is running (dim it, don't blank it). */
  stale: boolean
  /** ms timestamp of the newest success. */
  at: number | undefined
  refetch: () => void
  paused: boolean
  setPaused: (p: boolean) => void
}

type State<T> = { data?: T | undefined; dataKey?: string | undefined; error?: unknown; at?: number | undefined }

/**
 * Fetches on mount and whenever `key` changes, keeping the previous key's data on screen until the new answer lands
 * (`stale`). With `pollMs` it refetches on that interval, except while paused, while the tab is hidden, or while a
 * request is still running; it fetches at once when the tab comes back or when un-paused.
 */
export function useQuery<T>(key: string, fetcher: () => Promise<T>, pollMs?: number): Query<T> {
  const [state, setState] = useState<State<T>>({})
  const [paused, setPaused] = useState(false)
  const fetcherRef = useRef(fetcher)
  fetcherRef.current = fetcher
  const keyRef = useRef(key)
  keyRef.current = key
  const seq = useRef(0)
  const inflight = useRef(false)

  const run = useCallback(() => {
    const n = ++seq.current
    const k = keyRef.current
    inflight.current = true
    fetcherRef
      .current()
      .then((data) => {
        if (n === seq.current) setState({ data, dataKey: k, at: Date.now() })
      })
      .catch((error: unknown) => {
        // A failed poll keeps what's on screen; a failed new key has nothing valid to show.
        if (n === seq.current) setState((s) => (s.dataKey === k ? { ...s, error } : { error }))
      })
      .finally(() => {
        if (n === seq.current) inflight.current = false
      })
  }, [])

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new key is the trigger
  useEffect(run, [key, run])

  const wasPaused = useRef(false)
  useEffect(() => {
    if (!pollMs) return
    if (paused) {
      wasPaused.current = true
      return
    }
    if (wasPaused.current) {
      wasPaused.current = false
      run()
    }
    const tick = () => {
      if (!document.hidden && !inflight.current) run()
    }
    const id = setInterval(tick, pollMs)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [pollMs, paused, run])

  const refetch = useCallback(() => {
    setState((s) => ({ data: s.data, dataKey: s.dataKey, at: s.at }))
    run()
  }, [run])

  const fresh = state.dataKey === key
  return {
    data: state.data,
    error: state.error,
    loading: state.data === undefined && state.error === undefined,
    stale: state.data !== undefined && !fresh,
    at: state.at,
    refetch,
    paused,
    setPaused,
  }
}

/** Seconds since `at`, ticking once a second (0 when there's no `at`). */
export function useSecondsAgo(at: number | undefined, active: boolean) {
  const [now, setNow] = useState(() => Date.now())
  // biome-ignore lint/correctness/useExhaustiveDependencies: `at` restarts the tick when fresh data arrives
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [active, at])
  return at ? Math.max(0, Math.floor((now - at) / 1000)) : 0
}
