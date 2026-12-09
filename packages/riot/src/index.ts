// Typed Riot API client stub. Region routing + per-region rate limiting land here (docs/ARCHITECTURE.md).
// All calls run server-side through BullMQ; the desktop never holds a Riot key.

export type Platform =
  | 'br1'
  | 'eun1'
  | 'euw1'
  | 'jp1'
  | 'kr'
  | 'la1'
  | 'la2'
  | 'me1'
  | 'na1'
  | 'oc1'
  | 'ru'
  | 'sg2'
  | 'tr1'
  | 'tw2'
  | 'vn2'
export type RegionalRoute = 'americas' | 'asia' | 'europe' | 'sea'

export interface RiotClientOptions {
  apiKey: string
}

export interface RiotClient {
  readonly apiKey: string
}

export function createRiotClient(options: RiotClientOptions): RiotClient {
  return { apiKey: options.apiKey }
}
