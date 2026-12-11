import { entitySlug } from '@towerdive/shared'

export { entitySlug, slugify } from '@towerdive/shared'
export const itemHref = (id: number, name?: string) => `/items/${name ? entitySlug(id, name) : id}`
export const runeHref = (id: number, name?: string) => `/runes/${name ? entitySlug(id, name) : id}`
export const shardHref = (id: number) => `/runes/shards/${id}`
