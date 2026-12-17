import type { AdminCrawlerOverview } from '@towerdive/shared'
import { describe, expect, it } from 'vitest'
import {
  age,
  ago,
  compact,
  crawlerFailText,
  crawlerHint,
  errorTone,
  isBusy,
  keptHint,
  pickHost,
  ringArcs,
  syncStamp,
  trendRows,
  utcTime,
} from './crawler-logic.ts'

const now = new Date(2026, 11, 12, 15, 0, 0).getTime()
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).toISOString()
const ov = (o: Partial<AdminCrawlerOverview>): AdminCrawlerOverview => ({
  today: 100,
  platforms: 11,
  ok: 11,
  needsYou: 0,
  needsYouCode: null,
  paused: 0,
  perDay: [],
  ...o,
})

describe('crawler Overview hint', () => {
  it('says the worst state first, then paused', () => {
    expect(crawlerHint(ov({}))).toEqual({ main: '11 platforms OK', warn: false, tail: '' })
    expect(crawlerHint(ov({ ok: 10, needsYou: 1, needsYouCode: 'RU' }))).toEqual({
      main: 'RU needs you',
      warn: true,
      tail: '',
    })
    expect(crawlerHint(ov({ ok: 7, needsYou: 3, needsYouCode: 'RU', paused: 1 }))).toEqual({
      main: 'RU needs you +2 more',
      warn: true,
      tail: ' · 1 paused',
    })
    expect(crawlerHint(ov({ ok: 10, paused: 1 })).main).toBe('10 platforms OK')
    expect(crawlerHint(ov({ ok: 0, paused: 11 }))).toEqual({
      main: '0 platforms OK',
      warn: false,
      tail: ' · 11 paused',
    })
    expect(crawlerHint(ov({ ok: 1, platforms: 1 })).main).toBe('1 platform OK')
  })
})

describe('crawler host tab', () => {
  const hosts = ['americas', 'asia', 'europe', 'sea'].map((id) => ({ id })) as never
  const plat = (host: string, status: string) => ({ host, status })
  it('opens on the first host with a problem, else the first, and honours a valid ?host=', () => {
    const calm = { hosts, platforms: [plat('europe', 'ok')] as never }
    const sick = {
      hosts,
      platforms: [plat('asia', 'paused'), plat('europe', 'needs-you'), plat('sea', 'needs-you')] as never,
    }
    expect(pickHost(undefined, calm)).toBe('americas')
    expect(pickHost(undefined, sick)).toBe('europe')
    expect(pickHost('sea', sick)).toBe('sea')
    expect(pickHost('mars', sick)).toBe('europe')
    expect(pickHost(undefined, { hosts: [], platforms: [] })).toBeUndefined()
  })
})

describe('crawler figures', () => {
  it('compact numbers', () => {
    expect([999, 1000, 1500, 9990, 12_400, 250_300, 1_204_000].map(compact)).toEqual([
      '999',
      '1k',
      '1.5k',
      '10k',
      '12k',
      '250k',
      '1.2M',
    ])
  })
  it('sync stamp and ages', () => {
    expect(syncStamp(at(12, 3, 40), now)).toBe('03:40')
    expect(syncStamp(at(11, 6, 40), now)).toBe('Yday 06:40')
    expect(syncStamp(at(11, 6, 40), now, false)).toBe('Yesterday 06:40')
    expect(syncStamp(at(7, 6, 40), now)).toBe('7 Dec 06:40')
    expect([at(12, 14, 20), at(12, 10), at(9, 15)].map((i) => age(i, now))).toEqual(['40 min', '5 h', '3 d'])
    expect(age(null, now)).toBe('–')
    expect([new Date(now - 20_000).toISOString(), at(12, 14, 20), at(11, 8), at(9, 9)].map((i) => ago(i, now))).toEqual(
      ['now', '40 min ago', '31 h ago', '3 days ago'],
    )
  })
  it('error tone: none, 1-5 warn, 6+ bad', () => {
    expect([0, 1, 5, 6, 12].map(errorTone)).toEqual(['none', 'warn', 'warn', 'bad', 'bad'])
  })
  it('kept patches read oldest first', () => {
    expect(keptHint(['16.24', '16.23'])).toBe('2 patches · 16.23 and 16.24')
    expect(keptHint(['16.24'])).toBe('1 patch · 16.24')
    expect(keptHint([])).toBe('No patches yet')
  })
  it('UTC time', () => expect(utcTime('2026-12-17T03:20:00.000Z')).toBe('03:20 UTC'))
})

describe('riot budget', () => {
  it('arcs never pass the ring, free is what is left', () => {
    expect(ringArcs({ crawler: 57, onDemand: 18 })).toEqual({ crawler: 57, onDemand: 18, used: 75, free: 25 })
    expect(ringArcs({ crawler: 70, onDemand: 60 })).toEqual({ crawler: 70, onDemand: 30, used: 100, free: 0 })
    expect(ringArcs({ crawler: 130, onDemand: 5 })).toEqual({ crawler: 100, onDemand: 0, used: 100, free: 0 })
  })
  it('busy over 80 of 100', () => {
    expect(isBusy({ crawler: 52, onDemand: 31 })).toBe(true)
    expect(isBusy({ crawler: 50, onDemand: 30 })).toBe(false)
    expect(isBusy(null)).toBe(false)
  })
  it('trend ticks: first hour, middle, now', () => {
    const series = Array.from({ length: 24 }, (_, i) => ({
      hour: new Date(2026, 11, 11, 15 + i).toISOString(),
      crawler: i + 0.4,
      onDemand: 2,
    }))
    const { rows, ticks } = trendRows(series)
    expect(rows).toHaveLength(24)
    expect(ticks).toEqual(['15:00', '02:00', 'now'])
    expect(rows[0]).toMatchObject({ at: '15:00', crawler: 0, onDemand: 2 })
    expect(rows[23]).toMatchObject({ tick: 'now', at: '14:00' })
    expect(new Set(rows.map((r) => r.tick)).size).toBe(24)
  })
})

describe('crawler action errors', () => {
  it('maps the api statuses to a sentence', () => {
    const ru = { code: 'RU', status: 'paused' }
    expect(crawlerFailText(new Error('POST /admin/crawler/RU/sync (paused) → 409'), ru)).toBe(
      'RU is paused. Resume it first.',
    )
    expect(crawlerFailText(new Error('POST /x → 409'), { code: 'RU', status: 'ok' })).toMatch(/already queued/)
    expect(crawlerFailText(new Error('POST /admin/crawler/RU/sync → 503'), ru)).toMatch(/Redis is down/)
    expect(crawlerFailText(new Error('boom'), ru)).toBeUndefined()
  })
})
