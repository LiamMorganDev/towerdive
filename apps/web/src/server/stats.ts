import { createServerFn } from '@tanstack/react-start'
import { client, int } from './api.ts'

export const getItemsPage = createServerFn({ method: 'GET' }).handler(() => client().getItemsPage())
export const getRunesPage = createServerFn({ method: 'GET' }).handler(() => client().getRunesPage())
/** Ships to the browser once; the client caches it per process. */
export const getSearchIndex = createServerFn({ method: 'GET' }).handler(() => client().getSearchIndex())
export const getHomeSplash = createServerFn({ method: 'GET' }).handler(() => client().getHomeSplash())

/** The profile Background picker's skin strip. */
export const getChampionSkins = createServerFn({ method: 'GET' })
  .validator((d: unknown) => {
    const id = (d as { id?: unknown } | null)?.id
    if (typeof id !== 'string' || !/^[A-Za-z0-9]{1,40}$/.test(id)) throw new Error('bad champion')
    return { id }
  })
  .handler(({ data }) => client().getChampionSkins(data.id))

export const searchProfiles = createServerFn({ method: 'GET' })
  .validator((d: { platform: string; q: string }) => ({ platform: String(d.platform), q: String(d.q) }))
  .handler(({ data }) => client().searchProfiles(data.platform, data.q))

export const getMeSuggestion = createServerFn({ method: 'GET' })
  .validator((d: { platform: string; gameName: string; tagLine: string }) => ({
    platform: String(d.platform),
    gameName: String(d.gameName),
    tagLine: String(d.tagLine),
  }))
  .handler(({ data }) => client().getMeSuggestion(data.platform, data.gameName, data.tagLine))

export const getDdVersion = createServerFn({ method: 'GET' }).handler(() => client().getDdVersion())
export const getEntityNames = createServerFn({ method: 'GET' }).handler(() => client().getEntityNames())

export const getItemPage = createServerFn({ method: 'GET' })
  .validator((d: { id: number }) => ({ id: int(d.id) }))
  .handler(({ data }) => client().getItemPage(data.id))

export const getRunePage = createServerFn({ method: 'GET' })
  .validator((d: { id: number }) => ({ id: int(d.id) }))
  .handler(({ data }) => client().getRunePage(data.id))

export const getShardPage = createServerFn({ method: 'GET' })
  .validator((d: { id: number }) => ({ id: int(d.id) }))
  .handler(({ data }) => client().getShardPage(data.id))
