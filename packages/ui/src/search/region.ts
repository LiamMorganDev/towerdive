import { type PlatformSlug, platformBySlug, platformSlugSchema } from '@towerdive/shared'
import { LOCAL_KEYS, pushSetting } from '../settings/sync.ts'

const KEY = LOCAL_KEYS.searchRegion
export const DEFAULT_SEARCH_REGION: PlatformSlug = 'euw'
/** Every platform, in the order the shared map lists them. */
export const SEARCH_REGIONS = Object.keys(platformBySlug) as PlatformSlug[]

export function readRegion(): PlatformSlug {
  try {
    const r = platformSlugSchema.safeParse(localStorage.getItem(KEY))
    return r.success ? r.data : DEFAULT_SEARCH_REGION
  } catch {
    return DEFAULT_SEARCH_REGION
  }
}

export function writeRegion(region: PlatformSlug) {
  try {
    localStorage.setItem(KEY, region)
  } catch {}
  pushSetting({ searchRegion: region })
}
