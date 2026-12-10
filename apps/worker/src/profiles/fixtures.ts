// Fixture candidates shared by the merge / refresh tests.
import type { RiotMatch } from '@towerdive/riot'
import { type BlitzAccount, type BlitzChampions, parseBlitz } from './blitz.ts'
import { type DeeplolMatches, type DeeplolRank, type DeeplolSummoner, parseDeeplol } from './deeplol.ts'
import blitzAccount from './fixtures/blitz-account.json' with { type: 'json' }
import blitzChampions from './fixtures/blitz-champions.json' with { type: 'json' }
import deeplolMatches from './fixtures/deeplol-matches.json' with { type: 'json' }
import deeplolRank from './fixtures/deeplol-rank.json' with { type: 'json' }
import deeplolSummoner from './fixtures/deeplol-summoner.json' with { type: 'json' }
import opggGames from './fixtures/opgg-games.json' with { type: 'json' }
import opggSummary from './fixtures/opgg-summary.json' with { type: 'json' }
import riotMatch from './fixtures/riot-match.json' with { type: 'json' }
import uggMatches from './fixtures/ugg-matches.json' with { type: 'json' }
import uggProfile from './fixtures/ugg-profile.json' with { type: 'json' }
import xdxProfile from './fixtures/xdx-profile.json' with { type: 'json' }
import { type OpggGames, type OpggSummary, parseOpggProfile } from './opgg.ts'
import { matchesToFetch, parseUggProfile, type UggMatches, type UggProfile } from './ugg.ts'
import { parseXdx, type XdxProfile } from './xdx.ts'

export const SUBJECT = { gameName: 'Hide on bush', tagLine: 'KR1' }
export const opggCandidate = () =>
  parseOpggProfile(opggSummary as unknown as OpggSummary, opggGames as unknown as OpggGames)
export const uggCandidate = () => {
  const p = uggProfile as unknown as UggProfile
  const c = parseUggProfile('KR', p, matchesToFetch(p, 'KR', new Set()), uggMatches as unknown as UggMatches, 26)
  if (!c) throw new Error('fixture')
  return c
}
export const blitzCandidate = () =>
  parseBlitz(blitzAccount as unknown as BlitzAccount, blitzChampions as unknown as BlitzChampions)
export const deeplolCandidate = () =>
  parseDeeplol(
    deeplolSummoner as unknown as DeeplolSummoner,
    deeplolRank as unknown as DeeplolRank,
    deeplolMatches as unknown as DeeplolMatches,
    new Set(),
  )
export const xdxCandidate = () => {
  const c = parseXdx('KR', SUBJECT, xdxProfile as unknown as XdxProfile)
  if (!c) throw new Error('fixture')
  return c
}
export const riotMatchFixture = riotMatch as unknown as RiotMatch
/** Data Dragon stand-in: key → id/name. */
export const champion = (key: number) => ({ id: `C${key}`, name: `Champ ${key}` })
