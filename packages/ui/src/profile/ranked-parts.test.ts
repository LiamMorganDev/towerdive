import { mockProfile } from '@towerdive/shared'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { rangeStats } from './ranked-model.ts'
import { SeasonPanel } from './ranked-parts.tsx'

test.each(['solo', 'flex'] as const)('Season shows Last season only with a saved %s rank', (queue) => {
  const profile = mockProfile()
  const points = profile.lpHistory[queue]
  const render = (lastSeason: typeof profile.season.lastSeason) =>
    renderToStaticMarkup(
      createElement(SeasonPanel, {
        queue,
        rank: queue === 'solo' ? profile.rank : profile.flexRank,
        points: points.length,
        stats: rangeStats(points),
        lastSeason,
      }),
    )

  expect(render(null)).not.toContain('Last season')
  expect(render({ tier: 'GOLD', division: 'I', lp: 12 })).toMatch(/Last season.*Gold I/)
})
