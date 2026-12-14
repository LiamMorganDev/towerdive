import { expect, test } from 'vitest'
import { type BuildCandidate, buildCandidateSchema, type MergedBuild, mostPlayedBuild } from './builds.ts'

const candidate: BuildCandidate = {
  source: 'ugg',
  championKey: 266,
  role: 'TOP',
  patch: '16.23',
  games: 219,
  wins: 117,
  runes: [
    {
      games: 110,
      wins: 68,
      value: {
        primaryStyle: 8000,
        subStyle: 8300,
        perks: [8010, 9111, 9104, 8299, 8304, 8347],
        shards: [5008, 5008, 5013],
      },
    },
  ],
  spells: [{ games: 219, wins: 117, value: [4, 11] }],
  starterItems: [{ games: 87, wins: 49, value: [1101, 2003] }],
  coreItems: [{ games: 36, wins: 25, value: [6697, 3047, 6610] }],
  boots: [],
  situationalItems: [{ games: 82, wins: 54, value: 6333 }],
  skillOrder: [{ games: 113, wins: 63, value: { levels: ['Q', 'E', 'Q', 'W'], maxOrder: ['Q', 'E', 'W'] } }],
  itemSlots: [],
  items: [],
  runeStats: [],
  history: { all: [], emerald_plus: [] },
  variants: [],
}

test('a decoded u.gg candidate matches the schema', () => {
  expect(() => buildCandidateSchema.parse(candidate)).not.toThrow()
})

test('rejects an option with more wins than games (flipped column order)', () => {
  const flipped = { ...candidate, situationalItems: [{ games: 54, wins: 82, value: 6333 }] }
  expect(buildCandidateSchema.safeParse(flipped).success).toBe(false)
})

const mergedStub = (role: MergedBuild['role'], patch: string, games: number) => ({ role, patch, games }) as MergedBuild

test('mostPlayedBuild prefers newest patch numerically, then most games', () => {
  expect(mostPlayedBuild([])).toBeUndefined()
  expect(mostPlayedBuild([mergedStub('TOP', '16.24', 500), mergedStub('MIDDLE', '16.24', 12_000)])?.role).toBe('MIDDLE')
  expect(mostPlayedBuild([mergedStub('UTILITY', '16.23', 50_000), mergedStub('MIDDLE', '16.24', 400)])?.role).toBe(
    'MIDDLE',
  )
  expect(mostPlayedBuild([mergedStub('TOP', '16.9', 50_000), mergedStub('JUNGLE', '16.10', 200)])?.role).toBe('JUNGLE')
})
