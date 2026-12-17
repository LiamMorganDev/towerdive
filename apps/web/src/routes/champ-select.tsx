import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { DEFAULT_BRACKET, DEFAULT_REGION, type Platform, platformBySlug } from '@towerdive/shared'
import { type ChampSelectApi, ChampSelectPage, type CsChampion, liveHref, useWebChampSelect } from '@towerdive/ui'
import { useEffect, useMemo, useRef, useState } from 'react'
import { getCsChampions, getVsChampions } from '../server/champ-select.ts'
import { getChampionPage } from '../server/champion.ts'
import { getProfile, refreshProfile } from '../server/profile.ts'
import { getMatchups, getTierList } from '../server/tiers.ts'

export const Route = createFileRoute('/champ-select')({
  head: () => ({ meta: [{ title: 'Champ select · towerdive' }] }),
  component: ChampSelectRoute,
})

const slugOf = (p: Platform) => Object.entries(platformBySlug).find(([, x]) => x === p)?.[0] ?? null
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** The desktop companion's api over the web's server functions, bound to the synced account. */
function webApi(player: { platform: string; riotId: string }): ChampSelectApi {
  const me = `${player.platform}/${player.riotId}`
  return {
    tiers: () =>
      getTierList({ data: { bracket: DEFAULT_BRACKET, region: DEFAULT_REGION, me } }).then((r) => ({
        rows: r.res.rows,
        you: r.res.you,
      })),
    matchups: (championKey, role) =>
      getMatchups({ data: { championKey, role, me } }).then((r) => ({ rows: r.res.rows, you: r.res.you })),
    vsChampions: (role) => getVsChampions({ data: { ...player, role } }).then((r) => r.rows),
    championPage: (id) =>
      getChampionPage({ data: { champion: id } }).then((p) => p && { data: p.data, builds: p.builds }),
    // Same as the desktop: queue a refresh, resolve once it lands (or isn't needed, or ~60 s pass).
    refreshMe: async () => {
      const before = await getProfile({ data: player }).then(
        (r) => r.profile?.refreshedAt ?? null,
        () => null,
      )
      if (!(await refreshProfile({ data: player }).catch(() => false))) return
      for (let i = 0; i < 12; i++) {
        await sleep(5000)
        const r = await getProfile({ data: player }).catch(() => null)
        if (!r || r.refresh !== 'queued' || (r.profile?.refreshedAt ?? null) !== before) return
      }
    },
  }
}

/** `/champ-select` on the web: your champ select, read-only, as your desktop app syncs it (SPEC §3.1). */
function ChampSelectRoute() {
  const navigate = useNavigate()
  const cs = useWebChampSelect(2000)
  const [champions, setChampions] = useState<CsChampion[] | null>(null)
  useEffect(() => {
    getCsChampions().then(setChampions, () => {})
  }, [])
  const slug = cs ? slugOf(cs.platform) : null
  const riotId = cs ? `${cs.riotId.gameName}-${cs.riotId.tagLine}` : null
  const api = useMemo(() => (slug && riotId ? webApi({ platform: slug, riotId }) : null), [slug, riotId])

  // Champ select ended while watching: on to your live page (game loading, or "not in a game" after a dodge).
  const last = useRef(cs)
  useEffect(() => {
    const was = last.current
    last.current = cs
    if (was && cs === null) navigate({ href: liveHref(was.platform, was.riotId) })
  }, [cs, navigate])

  return (
    <ChampSelectPage
      api={api}
      champions={champions}
      onNavigate={(href) => navigate({ href })}
      onBack={() => window.history.back()}
      web={{ live: cs }}
    />
  )
}
