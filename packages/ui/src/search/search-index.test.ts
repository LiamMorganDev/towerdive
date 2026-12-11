import type { ProfileSuggestion, SearchIndexEntry } from '@towerdive/shared'
import { expect, test } from 'vitest'
import { fold, matchScore, parseRiotId, prepare, rankRows, searchEntries } from './search-index.ts'

const e = (type: SearchIndexEntry['type'], id: string, name: string, slug?: string): SearchIndexEntry => ({
  type,
  id,
  name,
  meta: '',
  icon: id,
  ...(slug ? { slug } : {}),
})
const INDEX = prepare([
  e('shard', '5008', 'Adaptive Force'),
  e('rune', '8010', 'Conqueror', 'conqueror'),
  e('item', '4403', 'Cosmic Drive', 'cosmic-drive'),
  e('champion', 'Corki', 'Corki'),
  e('rune', '8347', 'Cosmic Insight', 'cosmic-insight'),
  e('item', '3031', 'Infinity Edge', 'infinity-edge'),
  e('champion', 'Ahri', 'Ahri'),
  e('champion', 'Kaisa', "Kai'Sa"),
  e('item', '3089', "Rabadon's Deathcap", 'rabadons-deathcap'),
  e('champion', 'Velkoz', "Vel'Koz"),
  e('champion', 'Leona', 'Léona'),
])
const names = (text: string) => searchEntries(INDEX, text).map((r) => r.name)
const player = (gameName: string, tagLine: string): ProfileSuggestion => ({
  platform: 'EUW1',
  gameName,
  tagLine,
  profileIconId: 1,
  summonerLevel: 233,
  rank: { tier: 'PLATINUM', division: 'II', lp: 12, wins: 20, losses: 18 },
  refreshedAt: '2026-12-01T00:00:00.000Z',
})

test('name start beats word start beats contains', () => {
  expect(names('inf')).toEqual(['Infinity Edge'])
  expect(names('edge')).toEqual(['Infinity Edge']) // word start
  expect(names('ahr')).toEqual(['Ahri'])
  expect(matchScore('infinity edge', 'inf')).toBe(0)
  expect(matchScore('infinity edge', 'edge')).toBe(1)
  expect(matchScore('infinity edge', 'nity')).toBe(2)
  expect(matchScore('infinity edge', 'zz')).toBeNull()
})

test('ties on match quality go champions > items > runes > shards', () => {
  // "co": Conqueror, Cosmic Drive, Corki, Cosmic Insight all start with it.
  expect(names('co')).toEqual(['Corki', 'Cosmic Drive', 'Conqueror', 'Cosmic Insight'])
})

test('case, accents and apostrophes are ignored', () => {
  expect(fold('Léona')).toBe('leona')
  expect(names('LEONA')).toEqual(['Léona'])
  expect(names('leóna')).toEqual(['Léona'])
  expect(names('kaisa')).toEqual(["Kai'Sa"])
  expect(names("kai'sa")).toEqual(["Kai'Sa"])
  expect(names('rabadons')).toEqual(["Rabadon's Deathcap"])
  expect(names('velk')).toEqual(["Vel'Koz"])
})

test('text with # is never an entity search', () => {
  expect(names('ahri#EUW')).toEqual([])
})

test('# puts the typed Riot ID first, stored profiles after it', () => {
  const { rows, idError } = rankRows(
    'Nightlane#EUW',
    INDEX,
    [player('Nightlane', 'EUW'), player('Nightlane', 'EUW2')],
    'euw',
  )
  expect(idError).toBeNull()
  expect(rows[0]).toMatchObject({
    typed: true,
    name: 'Nightlane#EUW',
    meta: 'Open this Riot ID on EUW',
    href: '/profile/euw/Nightlane-EUW',
  })
  expect(rows.map((r) => r.name)).toEqual(['Nightlane#EUW', 'Nightlane#EUW2']) // the duplicate stored row is dropped
})

test('# with a missing tag says what is missing and lists only stored profiles', () => {
  const r = rankRows('Nightlane#', INDEX, [player('Nightlane', 'EUW')], 'euw')
  expect(r.idError).toBe('Add the tag, like Name#EUW')
  expect(r.rows.map((x) => x.typed)).toEqual([undefined])
  expect(parseRiotId('#EUW')).toEqual({ error: 'Type a Riot ID, like Name#EUW' })
  expect(parseRiotId('ab#EUW')).toEqual({ error: 'Add the tag, like Name#EUW' })
  expect(parseRiotId('Name#EUW')).toEqual({ id: { gameName: 'Name', tagLine: 'EUW' } })
})

test('stored profiles share the list: a better entity match wins, an equal one sorts after it', () => {
  const rows = rankRows('co', INDEX, [player('Cozy', 'EUW')], 'euw').rows.map((r) => r.name)
  expect(rows.at(-1)).toBe('Cozy#EUW')
  expect(rows[0]).toBe('Corki')
})

test('late lookup results the text no longer prefixes, or from another region, are dropped', () => {
  const na: ProfileSuggestion = { ...player('Cozy', 'NA1'), platform: 'NA1' }
  expect(
    rankRows('coz', INDEX, [player('Cozy', 'EUW'), na, player('Corvid', '0451')], 'euw').rows.map((r) => r.name),
  ).toEqual(['Cozy#EUW'])
})

test('a profile page url keeps spaces encoded', () => {
  expect(rankRows('Hide on bush#KR1', INDEX, [], 'kr').rows[0]?.href).toBe('/profile/kr/Hide%20on%20bush-KR1')
})
