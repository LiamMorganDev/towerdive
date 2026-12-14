import { useNavigate, useRouterState } from '@tanstack/react-router'
import { type Client, ddStatic } from '@towerdive/client'
import { DEFAULT_BRACKET, DEFAULT_REGION, platformBySlug, type YouChampion, type YouMatchup } from '@towerdive/shared'
import {
  type ChampSelectApi,
  ChampSelectPage,
  type CsChampion,
  DesktopNavContext,
  liveHref,
  showToast,
} from '@towerdive/ui'
import { use, useEffect, useMemo, useRef, useState } from 'react'
import { isFakeCompanion } from './automate.tsx'

/** Arena queues: the companion has nothing to say there (no lanes, no towerdive builds). */
const ARENA = new Set([1700, 1710])
const slugOf = (p: string) => Object.entries(platformBySlug).find(([, x]) => x === p)?.[0] ?? null
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

let champLoad: Promise<CsChampion[]> | null = null
const loadChampions = () =>
  (champLoad ??= ddStatic()
    .then((d) => d.champions.map((c) => ({ key: Number(c.key), id: c.id, name: c.name, tags: c.tags, info: c.info })))
    .catch((e) => {
      champLoad = null
      throw e
    }))

/**
 * Real api: tiers / matchups / build from the stats server, your record from your stored profile. `refreshMe` queues a
 * profile refresh and resolves once it lands (or isn't needed, or ~60 s pass) so the page can re-read your games.
 */
function liveApi(api: Client, player: { platform: string; riotId: string }): ChampSelectApi {
  const me = `${player.platform}/${player.riotId}`
  return {
    tiers: () =>
      api
        .getTierList({ bracket: DEFAULT_BRACKET, region: DEFAULT_REGION, me })
        .then((r) => ({ rows: r.res.rows, you: r.res.you })),
    matchups: (championKey, role) =>
      api.getMatchups({ championKey, role, me }).then((r) => ({ rows: r.res.rows, you: r.res.you })),
    vsChampions: (role) => api.getVsChampions({ ...player, role }).then((r) => r.rows),
    championPage: (id) => api.getChampionPage(id).then((p) => p && { data: p.data, builds: p.builds }),
    refreshMe: async () => {
      const before = await api.getProfile(player).then(
        (r) => r.profile?.refreshedAt ?? null,
        () => null,
      )
      if (!(await api.refreshProfile(player).catch(() => false))) return // cooldown: what's stored is fresh
      for (let i = 0; i < 12; i++) {
        await sleep(5000)
        const r = await api.getProfile(player).catch(() => null)
        if (!r || r.refresh !== 'queued' || (r.profile?.refreshedAt ?? null) !== before) return
      }
    },
  }
}

/* Dev: `?lcu=cs-*` reads tiers, matchups and builds from the api and fakes your record; `&data=` holds a state. */
const FAKE_YOU: YouChampion[] = [
  { championId: 'Ahri', role: 'MIDDLE', games: 61, wins: 34 },
  { championId: 'Orianna', role: 'MIDDLE', games: 20, wins: 11 },
  { championId: 'Syndra', role: 'MIDDLE', games: 12, wins: 6 },
  { championId: 'Viktor', role: 'MIDDLE', games: 8, wins: 3 },
]
const FAKE_VS = [
  { opponentId: 'Syndra', games: 8, wins: 3, laneGames: 8, laneWins: 3 },
  { opponentId: 'Fizz', games: 7, wins: 1, laneGames: 7, laneWins: 1 },
  { opponentId: 'Zed', games: 5, wins: 1, laneGames: 5, laneWins: 1 },
  { opponentId: 'Yone', games: 4, wins: 1, laneGames: 4, laneWins: 1 },
  { opponentId: 'Darius', games: 4, wins: 2, laneGames: 0, laneWins: 0 },
  { opponentId: 'LeeSin', games: 9, wins: 5, laneGames: 0, laneWins: 0 },
  { opponentId: 'Kaisa', games: 6, wins: 2, laneGames: 0, laneWins: 0 },
  { opponentId: 'Nautilus', games: 3, wins: 1, laneGames: 0, laneWins: 0 },
]
const FAKE_MU: YouMatchup[] = FAKE_VS.filter((v) => v.laneGames).map((v) => ({
  opponentId: v.opponentId,
  games: v.laneGames,
  wins: v.laneWins,
}))

function fakeApi(real: ChampSelectApi, data: string | null): ChampSelectApi {
  const none = data === 'none'
  const fail = () => Promise.reject(new Error('fake: stats down'))
  if (data === 'down') return { tiers: fail, matchups: fail, vsChampions: fail, championPage: fail, refreshMe: fail }
  return {
    tiers: () => real.tiers().then((r) => ({ rows: r.rows, you: none ? null : FAKE_YOU })),
    matchups: (k, role) => real.matchups(k, role).then((r) => ({ rows: r.rows, you: none ? null : FAKE_MU })),
    vsChampions: async () => (none ? [] : FAKE_VS),
    championPage: (id) => (data === 'nobuild' ? Promise.resolve(null) : real.championPage(id)),
    refreshMe: () => (data === 'loading' ? new Promise<void>(() => {}) : sleep(600).then(() => {})),
  }
}

/** `/champ-select`: the companion (SPEC §3.2), bound to the League client's account. */
export function ChampSelectRoute({ api }: { api: Client }) {
  const nav = use(DesktopNavContext)
  const navigate = useNavigate()
  const lcu = nav?.lcu
  const account = lcu?.state === 'connected' ? lcu.account : null
  const slug = account?.platform ? slugOf(account.platform) : null
  const riotId = account ? `${account.gameName}-${account.tagLine}` : null
  const search = new URLSearchParams(window.location.search)
  const fake = isFakeCompanion(search.get('lcu')) ? search.get('data') : undefined
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed on the identity
  const csApi = useMemo(() => {
    if (!slug || !riotId) return null
    const real = liveApi(api, { platform: slug, riotId })
    return fake === undefined ? real : fakeApi(real, fake)
  }, [api, slug, riotId])
  const [champions, setChampions] = useState<CsChampion[] | null>(null)
  useEffect(() => {
    loadChampions().then(setChampions, () => {})
  }, [])
  return (
    <ChampSelectPage
      api={csApi}
      champions={champions}
      onNavigate={(href) => navigate({ href })}
      onBack={() => navigate({ href: lastPage.current ?? '/' })}
    />
  )
}

/** The last page you were on outside the companion (where a dodge sends you back to). */
const lastPage: { current: string | null } = { current: null }

/**
 * Champ select starts with auto-open on: open the companion (not in Arena or custom games; dev builds still open in
 * customs). It ends: the game loading → your live game; a dodge → back where you were, with a toast.
 */
export function useAutoOpenChampSelect() {
  const nav = use(DesktopNavContext)
  const navigate = useNavigate()
  const href = useRouterState({ select: (s) => s.location.href })
  const path = useRouterState({ select: (s) => s.location.pathname })
  const lcu = nav?.lcu
  const phase = (lcu?.state === 'connected' ? lcu.phase : null) ?? null
  const account = lcu?.state === 'connected' ? lcu.account : null
  const detail = nav?.champSelect?.detail
  const on = path === '/champ-select'
  if (!on) lastPage.current = href
  const opened = useRef(false) // once per champ select: closing the page keeps it closed
  const prev = useRef<string | null>(null)
  useEffect(() => {
    const was = prev.current
    prev.current = phase
    if (phase === 'ChampSelect') {
      if (opened.current || !detail || !nav?.autoOpenChampSelect) return
      opened.current = true
      const skip = ARENA.has(detail.queueId ?? 0) || (detail.isCustomGame && !import.meta.env.DEV)
      if (!skip && !on) navigate({ href: '/champ-select' })
      return
    }
    opened.current = false
    if (was !== 'ChampSelect' || !on) return
    if ((phase === 'GameStart' || phase === 'InProgress') && account?.platform)
      navigate({ href: liveHref(account.platform, account) })
    else {
      navigate({ href: lastPage.current ?? '/' })
      showToast({ id: 'champ-select-ended', title: 'Champ select ended', meta: 'Back where you were' })
    }
  }, [phase, detail, nav?.autoOpenChampSelect, on, account, navigate])
}
