import { expect, test } from 'vitest'
import { parseSquadSearch, squadDefaults, toSquadFilters, toSquadSearch, usesSquadDefaults } from './squad-search.ts'

const five = [1, 2, 3, 4, 5]
const flexThis = squadDefaults({ defaultQueue: 'RANKED_FLEX', defaultSeason: 'this', defaultMin: null, members: five })
const threePlus = squadDefaults({ defaultQueue: null, defaultSeason: null, defaultMin: 3, members: five })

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

test('default lineup size: applies without min/with, min=2 overrides it, with replaces it', () => {
  expect(toSquadFilters({}, threePlus).min).toBe(3)
  expect(usesSquadDefaults({}, threePlus)).toBe(true)
  expect(toSquadFilters(parseSquadSearch({ min: '2' }), threePlus).min).toBeUndefined()
  expect(toSquadFilters({ with: 'a,b' }, threePlus).min).toBeUndefined()
  expect(usesSquadDefaults({ with: 'a,b' }, threePlus)).toBe(false)
  const base = { with: [], exact: false, q: 'ALL' as const, season: 'all' as const }
  expect(toSquadSearch({ ...base, min: 3 }, threePlus).min).toBeUndefined()
  expect(toSquadSearch({ ...base, min: undefined }, threePlus).min).toBe(2)
  expect(toSquadSearch({ ...base, min: undefined }).min).toBeUndefined()
  expect(toSquadSearch({ ...base, min: 4 }).min).toBe(4)
})

test('default size is capped at the member count', () => {
  expect(squadDefaults({ defaultQueue: null, defaultSeason: null, defaultMin: 8, members: five }).min).toBe(5)
})
