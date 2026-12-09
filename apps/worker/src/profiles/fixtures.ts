// Fixture candidates shared by the merge / refresh tests.
import type { RiotMatch } from '@towerdive/riot'
import opggGames from './fixtures/opgg-games.json' with { type: 'json' }
import opggSummary from './fixtures/opgg-summary.json' with { type: 'json' }
import riotMatch from './fixtures/riot-match.json' with { type: 'json' }
import uggMatches from './fixtures/ugg-matches.json' with { type: 'json' }
import uggProfile from './fixtures/ugg-profile.json' with { type: 'json' }
import { type OpggGames, type OpggSummary, parseOpggProfile } from './opgg.ts'
import { matchesToFetch, parseUggProfile, type UggMatches, type UggProfile } from './ugg.ts'

export const SUBJECT = { gameName: 'Hide on bush', tagLine: 'KR1' }
export const opggCandidate = () =>
  parseOpggProfile(opggSummary as unknown as OpggSummary, opggGames as unknown as OpggGames)
export const uggCandidate = () => {
  const p = uggProfile as unknown as UggProfile
  const c = parseUggProfile('KR', p, matchesToFetch(p, 'KR', new Set()), uggMatches as unknown as UggMatches, 26)
  if (!c) throw new Error('fixture')
  return c
}
export const riotMatchFixture = riotMatch as unknown as RiotMatch
/** Data Dragon stand-in: key → id/name. */
export const champion = (key: number) => ({ id: `C${key}`, name: `Champ ${key}` })
