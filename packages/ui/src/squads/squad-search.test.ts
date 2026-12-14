import { expect, test } from 'vitest'
import { parseSquadSearch, squadDefaults, toSquadFilters, toSquadSearch } from './squad-search.ts'

const flexThis = squadDefaults({ defaultQueue: 'RANKED_FLEX', defaultSeason: 'this' })

test('no params: the squad defaults apply; no defaults = every queue, both seasons', () => {
  expect(toSquadFilters({}, flexThis)).toMatchObject({ q: 'RANKED_FLEX', season: 'this' })
  expect(toSquadFilters({}, squadDefaults(null))).toMatchObject({ q: 'ALL', season: 'all' })
})

test('explicit params override the defaults, including ALL / all', () => {
  const s = parseSquadSearch({ q: 'ALL', season: 'all' })
  expect(toSquadFilters(s, flexThis)).toMatchObject({ q: 'ALL', season: 'all' })
})

test('writing the URL: the default is omitted, anything else is kept', () => {
  const base = { with: [], exact: false, min: undefined }
  expect(toSquadSearch({ ...base, q: 'RANKED_FLEX', season: 'this' }, flexThis)).toMatchObject({
    q: undefined,
    season: undefined,
  })
  expect(toSquadSearch({ ...base, q: 'ALL', season: 'all' }, flexThis)).toMatchObject({ q: 'ALL', season: 'all' })
  expect(toSquadSearch({ ...base, q: 'ALL', season: 'all' })).toMatchObject({ q: undefined, season: undefined })
})

test('bad params are dropped', () => {
  expect(parseSquadSearch({ q: 'NOPE', season: 'later', min: 1, exact: '0' })).toEqual({})
})
