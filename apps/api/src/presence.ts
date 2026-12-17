import { type ChampSelectSync, champSelectSyncSchema, type Presence, presenceSchema } from '@towerdive/shared'
import type { Redis } from 'ioredis'

/** Desktop presence lives this long after the last heartbeat (30 s cadence); expired = offline (SPEC §3.1). */
export const PRESENCE_TTL_S = 90
const key = (puuid: string) => `td:presence:${puuid}`
/** Owner-only champ select sync: the desktop re-sends on every change and every heartbeat, so a short TTL is enough. */
export const CHAMP_SELECT_TTL_S = 90
const csKey = (puuid: string) => `td:cs:${puuid}`

/** Presence per linked puuid (`td:presence:<puuid>` = JSON `{ state, since }`). Tests pass `memoryPresence()`. */
export type PresenceStore = {
  set(puuid: string, p: Presence): Promise<void>
  delete(puuids: string[]): Promise<void>
  /** Same order as `puuids`; null = offline (expired, never sent, or unreadable). */
  get(puuids: string[]): Promise<(Presence | null)[]>
  /** Your champ select for your web view (`td:cs:<puuid>`); null clears it. Never read for anyone but the owner. */
  setChampSelect(puuid: string, cs: ChampSelectSync | null): Promise<void>
  /** Same order as `puuids`; null = not in champ select. */
  getChampSelect(puuids: string[]): Promise<(ChampSelectSync | null)[]>
}

const parseWith =
  <T>(schema: { safeParse: (x: unknown) => { success: true; data: T } | { success: false } }) =>
  (raw: string | null | undefined): T | null => {
    if (!raw) return null
    try {
      const r = schema.safeParse(JSON.parse(raw))
      return r.success ? r.data : null
    } catch {
      return null
    }
  }
const parse = parseWith<Presence>(presenceSchema)
const parseCs = parseWith<ChampSelectSync>(champSelectSyncSchema)

export function createPresence(redis: Redis): PresenceStore {
  return {
    set: async (puuid, p) => {
      await redis.set(key(puuid), JSON.stringify({ state: p.state, since: p.since }), 'EX', PRESENCE_TTL_S)
    },
    delete: async (puuids) => {
      if (puuids.length) await redis.del(...puuids.map(key))
    },
    get: async (puuids) => (puuids.length ? (await redis.mget(...puuids.map(key))).map(parse) : []),
    setChampSelect: async (puuid, cs) => {
      if (cs) await redis.set(csKey(puuid), JSON.stringify(cs), 'EX', CHAMP_SELECT_TTL_S)
      else await redis.del(csKey(puuid))
    },
    getChampSelect: async (puuids) => (puuids.length ? (await redis.mget(...puuids.map(csKey))).map(parseCs) : []),
  }
}

/** In-memory store for route tests (no TTL). */
export function memoryPresence() {
  const m = new Map<string, Presence>()
  const cs = new Map<string, ChampSelectSync>()
  const store: PresenceStore = {
    set: async (puuid, p) => {
      m.set(puuid, p)
    },
    delete: async (puuids) => {
      for (const p of puuids) m.delete(p)
    },
    get: async (puuids) => puuids.map((p) => m.get(p) ?? null),
    setChampSelect: async (puuid, v) => {
      if (v) cs.set(puuid, v)
      else cs.delete(puuid)
    },
    getChampSelect: async (puuids) => puuids.map((p) => cs.get(p) ?? null),
  }
  return { store, map: m, champSelect: cs }
}
