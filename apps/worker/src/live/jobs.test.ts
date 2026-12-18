import type { LiveGame, LiveParticipant } from '@towerdive/shared'
import { expect, test } from 'vitest'
import { refreshGamePlayers } from './jobs.ts'

const player = (gameName: string | null) =>
  ({ hidden: !gameName, riotId: gameName ? { gameName, tagLine: 'EUW' } : null }) as LiveParticipant
const game = { gameId: 7, platform: 'EUW1', participants: [player('A'), player(null), player('B')] } as LiveGame

test('queues a light renew refresh for every visible player, once per game', async () => {
  const added: {
    data: { riotId: { gameName: string }; renew: boolean; light?: boolean }
    opts: { jobId: string; lifo?: boolean }
  }[][] = []
  const keys = new Set<string>()
  const refresh = refreshGamePlayers(
    { addBulk: async (jobs) => void added.push(jobs as never) },
    { set: async (k) => (keys.has(k) ? null : (keys.add(k), 'OK')) },
  )
  await refresh(game)
  await refresh(game)
  expect(added).toHaveLength(1)
  expect(added[0]?.map((j) => [j.data.riotId.gameName, j.data.renew, j.data.light, j.opts.lifo, j.opts.jobId])).toEqual(
    [
      ['A', true, true, true, 'profile_EUW1_a%23euw'],
      ['B', true, true, true, 'profile_EUW1_b%23euw'],
    ],
  )
})
