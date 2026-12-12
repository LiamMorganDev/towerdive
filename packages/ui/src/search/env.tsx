import type { PlatformSlug, ProfileSuggestion, SearchIndexEntry } from '@towerdive/shared'
import { createContext, use, useEffect, useMemo, useState } from 'react'
import { type Prepared, prepare } from './search-index.ts'

/** What the universal search needs from its host app: routing, the static index and the stored-profile lookup. */
export type SearchEnv = {
  navigate: (href: string) => void
  loadIndex: () => Promise<SearchIndexEntry[]>
  lookup: (platform: PlatformSlug, q: string) => Promise<ProfileSuggestion[]>
  /** "Me" (`useMyAccount`): its stored row (rank and season record), or null when it isn't stored. */
  lookupMe: (platform: PlatformSlug, gameName: string, tagLine: string) => Promise<ProfileSuggestion | null>
}

// Without a host the search still opens pages (full load) and finds nothing to suggest.
const fallback: SearchEnv = {
  navigate: (href) => window.location.assign(href),
  loadIndex: async () => [],
  lookup: async () => [],
  lookupMe: async () => null,
}
export const SearchEnvContext = createContext<SearchEnv>(fallback)
export const useSearchEnv = () => use(SearchEnvContext)

/**
 * The folded static index. `initial` (home loads it server-side) is ready on first render; otherwise `load()` fetches it
 * (first focus) and `failed` is set when that fails.
 */
export function useSearchIndex(initial?: SearchIndexEntry[] | undefined) {
  const env = useSearchEnv()
  const [fetched, setFetched] = useState<SearchIndexEntry[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [wanted, setWanted] = useState(0)
  const entries = initial && initial.length > 0 ? initial : fetched
  const index: Prepared[] | null = useMemo(() => (entries ? prepare(entries) : null), [entries])
  useEffect(() => {
    if (wanted === 0 || entries) return
    let stop = false
    setFailed(false)
    env.loadIndex().then(
      (r) => !stop && setFetched(r),
      () => !stop && setFailed(true),
    )
    return () => {
      stop = true
    }
  }, [wanted, entries, env])
  return { index, failed, load: () => setWanted((n) => n + 1) }
}
