import { type Presence, presenceSchema } from '@towerdive/shared'
import type { Redis } from 'ioredis'

/** Desktop presence lives this long after the last heartbeat (30 s cadence); expired = offline (SPEC §3.1). */
export const PRESENCE_TTL_S = 90
const key = (puuid: string) => `td:presence:${puuid}`

/** Presence per linked puuid (`td:presence:<puuid>` = JSON `{ state, since }`). Tests pass `memoryPresence()`. */
export type PresenceStore = {
  set(puuid: string, p: Presence): Promise<void>
  delete(puuids: string[]): Promise<void>
  /** Same order as `puuids`; null = offline (expired, never sent, or unreadable). */
  get(puuids: string[]): Promise<(Presence | null)[]>
}

const parse = (raw: string | null | undefined): Presence | null => {
  if (!raw) return null
  try {
    const r = presenceSchema.safeParse(JSON.parse(raw))
    return r.success ? r.data : null
  } catch {
    return null
  }
}

export function createPresence(redis: Redis): PresenceStore {
  return {
    set: async (puuid, p) => {
      await redis.set(key(puuid), JSON.stringify({ state: p.state, since: p.since }), 'EX', PRESENCE_TTL_S)
    },
    delete: async (puuids) => {
      if (puuids.length) await redis.del(...puuids.map(key))
    },
    get: async (puuids) => (puuids.length ? (await redis.mget(...puuids.map(key))).map(parse) : []),
  }
}

/** In-memory store for route tests (no TTL). */
export function memoryPresence() {
  const m = new Map<string, Presence>()
  const store: PresenceStore = {
    set: async (puuid, p) => {
      m.set(puuid, p)
    },
    delete: async (puuids) => {
      for (const p of puuids) m.delete(p)
    },
    get: async (puuids) => puuids.map((p) => m.get(p) ?? null),
  }
  return { store, map: m }
}
