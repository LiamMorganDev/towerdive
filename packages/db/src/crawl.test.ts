import { like } from 'drizzle-orm'
import { afterAll, describe, expect, test } from 'vitest'
import { type CrawledMatch, pruneCrawled, saveCrawledMatch } from './crawl.ts'
import { createDb } from './index.ts'
import { type ProfileWrite, saveProfile } from './profiles.ts'
import { matches } from './schema.ts'

// Needs a migrated Postgres: DATABASE_URL=... pnpm --filter @towerdive/db test
const url = process.env.DATABASE_URL

// Patches are season-16 ones (saveProfile's retention is by season: anything else would delete other tests' games) and prune
// runs scoped to this file's ids, so it can never touch other rows of a shared DB.
const PATCHES = ['16.9', '16.10', '16.11']
const mine = like(matches.id, 'T5\\_%')
const OWNER = 't5-owner'

function crawled(id: string, patch: string, ownerPuuid: string | null = null): CrawledMatch {
  return {
    tier: 'EMERALD',
    row: {
      id,
      platform: 'OC1',
      queue: 'RANKED_SOLO',
      patch,
      season: 16,
      startedAt: new Date('2026-12-09T10:00:00Z'),
      durationSec: 1800,
      remake: false,
      winningTeam: 'BLUE',
      firstDragon: 'BLUE',
    },
    participants: Array.from({ length: 10 }, (_, slot) => ({
      slot,
      puuid: slot === 0 ? ownerPuuid : `${id}-p${slot}`,
      gameName: `${id}-N${slot}`,
      tagLine: 'T5',
      profileIconId: null,
      championId: `Champ${slot}`,
      championName: `Champ ${slot}`,
      team: slot < 5 ? ('BLUE' as const) : ('RED' as const),
      role: null,
      win: slot < 5,
      kills: 1,
      deaths: 1,
      assists: 1,
      cs: 100,
      damage: 1000,
      gold: 1000,
      visionScore: 10,
      items: [1, 2, 3, 4, 5, 6, 7],
      spells: null,
      keystone: null,
      subStyle: null,
      placement: slot + 1,
      primaryStyle: 8100,
      perks: [slot, 2, 3, 4, 5, 6],
      shards: [7, 8, 9],
      skillOrder: ['Q', 'W', 'E'],
      itemPurchases: [{ itemId: 1055, atSec: 5 }],
      goldAt15: 4000,
      csAt15: 120,
      xpAt15: 5000,
      laneOpponentPuuid: `${id}-p${(slot + 5) % 10}`,
      laneOpponentChampionId: `Champ${(slot + 5) % 10}`,
      source: 'riot' as const,
    })),
  }
}

const profileWrite = (c: CrawledMatch, withCrawlerFields: boolean): ProfileWrite => ({
  account: {
    puuid: OWNER,
    platform: 'OC1',
    gameName: 'T5 Owner',
    tagLine: 'T5',
    riotIdKey: 't5 owner#t5',
    level: 30,
    profileIconId: 1,
    rank: null,
    championPool: [],
    sources: ['opgg'],
    refreshedAt: new Date('2026-12-09T12:00:00Z'),
  },
  matches: [
    {
      row: c.row,
      replaces: [],
      participants: c.participants.map((p) => ({
        ...p,
        // What a scraper-only refresh writes: none of the crawler fields.
        ...(withCrawlerFields
          ? {}
          : {
              primaryStyle: undefined,
              perks: undefined,
              shards: undefined,
              skillOrder: undefined,
              itemPurchases: undefined,
              goldAt15: undefined,
              csAt15: undefined,
              xpAt15: undefined,
              laneOpponentPuuid: undefined,
              laneOpponentChampionId: undefined,
              source: undefined,
              kills: 9,
            }),
      })),
    },
  ],
})

describe.skipIf(!url)('crawler store', () => {
  const db = createDb(url ?? '')
  const wipe = async () => {
    await db.$client`delete from matches where id like 'T5\\_%' or id like 'opgg:T5%'`
    await db.$client`delete from riot_accounts where puuid = ${OWNER}`
    await db.$client`delete from rank_history where puuid = ${OWNER}`
  }
  afterAll(async () => {
    await wipe()
    await db.$client.end()
  })

  test('saveProfile keeps the crawler fields of a stored game (coalesce) while updating its own', async () => {
    await wipe()
    const m = crawled('T5_keep', '16.11', OWNER)
    expect(await saveCrawledMatch(db, m)).toBe(true)
    // Same Riot id again: ignored.
    expect(await saveCrawledMatch(db, m)).toBe(false)
    await saveProfile(db, profileWrite(m, false))
    const [row] = await db.$client`select * from match_participants where match_id = 'T5_keep' and slot = 0`
    expect(row).toMatchObject({
      kills: 9,
      primary_style: 8100,
      perks: [0, 2, 3, 4, 5, 6],
      shards: [7, 8, 9],
      skill_order: ['Q', 'W', 'E'],
      item_purchases: [{ itemId: 1055, atSec: 5 }],
      gold_at_15: 4000,
      cs_at_15: 120,
      xp_at_15: 5000,
      lane_opponent_puuid: 'T5_keep-p5',
      lane_opponent_champion_id: 'Champ5',
      source: 'riot',
    })
    // A refresh that does carry crawler fields overwrites them.
    const next = profileWrite(m, true)
    for (const p of next.matches[0]?.participants ?? []) p.goldAt15 = 1
    await saveProfile(db, next)
    const [after] = await db.$client`select gold_at_15 from match_participants where match_id = 'T5_keep' and slot = 0`
    expect(after?.gold_at_15).toBe(1)
  })

  test('prune: old patches (numerically) go, kept patches, non-crawled games and games a stored profile played stay', async () => {
    await wipe()
    for (const patch of PATCHES) await saveCrawledMatch(db, crawled(`T5_c${patch}`, patch))
    // Old patch, but the owner (a stored profile) played in it.
    await saveCrawledMatch(db, crawled('T5_mine', '16.9', OWNER))
    await saveProfile(db, { ...profileWrite(crawled('T5_x', '16.9'), true), matches: [] })
    // Old patch and not crawled (a profile refresh wrote it).
    await db.$client`insert into matches (id, platform, queue, patch, season, started_at, duration_sec, remake, winning_team, crawled)
      values ('T5_plain', 'OC1', 'RANKED_SOLO', '16.9', 16, '2026-12-09T10:00:00Z', 1800, false, 'BLUE', false)`

    const { kept, deleted } = await pruneCrawled(db, mine)
    expect(kept).toEqual(['16.11', '16.10']) // 16.9 < 16.10, not string order
    expect(deleted).toBe(1)
    const left = (await db.$client`select id from matches where id like 'T5\\_%' order by id`).map((r) => r.id)
    expect(left).toEqual(['T5_c16.10', 'T5_c16.11', 'T5_mine', 'T5_plain'])
    // Participants went with the deleted match.
    expect(await db.$client`select 1 from match_participants where match_id = 'T5_c16.9'`).toHaveLength(0)
  })

  test('saveProfile: crawler fields follow the player (champion), not the slot, when a source orders slots differently', async () => {
    await wipe()
    const m = crawled('T5_swap', '16.11', OWNER)
    await saveCrawledMatch(db, m)
    const w = profileWrite(m, false)
    // op.gg's roles put the two champions the other way round.
    for (const p of w.matches[0]?.participants ?? []) if (p.slot === 1 || p.slot === 2) p.slot = 3 - p.slot
    await saveProfile(db, w)
    const rows =
      await db.$client`select slot, champion_id, perks, lane_opponent_champion_id from match_participants where match_id = 'T5_swap' and slot in (1, 2) order by slot`
    expect(rows).toEqual([
      { slot: 1, champion_id: 'Champ2', perks: [2, 2, 3, 4, 5, 6], lane_opponent_champion_id: 'Champ7' },
      { slot: 2, champion_id: 'Champ1', perks: [1, 2, 3, 4, 5, 6], lane_opponent_champion_id: 'Champ6' },
    ])
  })

  test('saveProfile: a stored Riot puuid is kept except the profile owner own (the profile page looks the game up by it)', async () => {
    await wipe()
    const m = crawled('T5_puuid', '16.11')
    await saveCrawledMatch(db, m)
    const w = profileWrite(m, false)
    for (const p of w.matches[0]?.participants ?? []) p.puuid = p.slot === 0 ? OWNER : `opgg-${p.slot}`
    await saveProfile(db, w)
    const rows =
      await db.$client`select slot, puuid from match_participants where match_id = 'T5_puuid' and slot in (0, 1) order by slot`
    expect(rows).toEqual([
      { slot: 0, puuid: OWNER },
      { slot: 1, puuid: 'T5_puuid-p1' },
    ])
  })

  test('saveProfile: an op.gg-only game the crawler already stored lands on the Riot-id row, no duplicate', async () => {
    await wipe()
    const m = crawled('T5_rev', '16.11')
    await saveCrawledMatch(db, m)
    const o = { ...m, row: { ...m.row, id: 'opgg:T5hash', startedAt: new Date(m.row.startedAt.getTime() + 1000) } }
    // An old op.gg copy stored before the Riot one (both exist): the refresh must remove it, or the game shows twice.
    await db.$client`insert into matches (id, platform, queue, patch, season, started_at, duration_sec, remake, winning_team)
      select 'opgg:T5hash', platform, queue, patch, season, started_at, duration_sec, remake, winning_team from matches where id = 'T5_rev'`
    await db.$client`insert into match_participants (match_id, slot, game_name, tag_line, champion_id, champion_name, team, win, kills, deaths, assists, cs, damage, gold, vision_score, items, placement)
      select 'opgg:T5hash', slot, game_name, tag_line, champion_id, champion_name, team, win, kills, deaths, assists, cs, damage, gold, vision_score, items, placement from match_participants where match_id = 'T5_rev'`
    await saveProfile(db, profileWrite(o, false))
    expect(await db.$client`select id from matches where id like 'opgg:T5%' or id = 'T5_rev'`).toEqual([
      { id: 'T5_rev' },
    ])
    const [r] =
      await db.$client`select kills, perks, source from match_participants where match_id = 'T5_rev' and slot = 3`
    expect(r).toMatchObject({ kills: 9, perks: [3, 2, 3, 4, 5, 6], source: 'riot' })
  })

  test('saveCrawledMatch: two workers storing the same game: one writes, the other returns false', async () => {
    await wipe()
    const m = crawled('T5_race', '16.11')
    const r = await Promise.all([saveCrawledMatch(db, m), saveCrawledMatch(db, m)])
    expect(r.filter(Boolean)).toHaveLength(1)
  })
})
