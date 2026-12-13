import type { ChampionPoolEntry } from '@towerdive/shared'
import { useState } from 'react'
import { LowSampleTag } from '../components/low-sample.tsx'
import { Panel } from '../components/panel.tsx'
import { ChampionIcon } from '../components/riot-art.tsx'
import { games, pct, roleLabel } from '../lib/format.ts'
import { isLowSample } from '../lib/sample.ts'
import { cn } from '../lib/utils.ts'
import { AppLink, champHref } from '../tiers/parts.tsx'

const PREVIEW = 7

export function ChampionPool({ pool }: { pool: ChampionPoolEntry[] }) {
  const [all, setAll] = useState(false)
  const sorted = [...pool].sort((a, b) => b.games - a.games)
  const shown = all ? sorted : sorted.slice(0, PREVIEW)
  return (
    <Panel id="pool-h" title="Champions" aside="This season">
      {sorted.length === 0 ? (
        <p className="p-4 text-fg-sub">No champions played yet. Your season pool builds up here game by game.</p>
      ) : (
        <>
          <ul>
            {shown.map((c) => {
              const low = isLowSample(c.games)
              return (
                <li
                  key={`${c.role}-${c.championId}`}
                  className="grid grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 seam-b last:border-b-0"
                >
                  <ChampionIcon
                    championId={c.championId}
                    name={c.championName}
                    size={32}
                    link={{ href: champHref(c.championId, c.role), tabIndex: -1 }}
                  />
                  <span className="min-w-0 leading-tight">
                    <AppLink
                      href={champHref(c.championId, c.role)}
                      className="block truncate font-medium hover:underline"
                    >
                      {c.championName}
                    </AppLink>
                    <span className="block text-12 text-fg-faint">{roleLabel[c.role]}</span>
                  </span>
                  <span className="text-right leading-tight">
                    <span className={cn('block font-semibold', low && 'text-fg-sub')}>{pct(c.wins, c.games)}</span>
                    <span className="flex items-center justify-end gap-1.5 text-12 text-fg-faint">
                      {low && <LowSampleTag />}
                      {games(c.games)}
                    </span>
                  </span>
                </li>
              )
            })}
          </ul>
          {sorted.length > PREVIEW && (
            <button
              type="button"
              onClick={() => setAll(!all)}
              className="w-full py-2.5 label-caps text-12 text-accent seam-t hover:bg-raised-2 hover:text-fg"
            >
              {all ? 'Show fewer' : `Show all ${sorted.length}`}
            </button>
          )}
        </>
      )}
    </Panel>
  )
}
