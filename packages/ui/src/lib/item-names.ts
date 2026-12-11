import { useEffect, useState } from 'react'

export type EntityNames = { items: Record<number, string> }
let loader: (() => Promise<EntityNames>) | undefined
let cache: Promise<EntityNames> | undefined

/** The web app registers how to fetch item names (a server fn); the UI package can't call it itself. */
export function setEntityNamesLoader(fn: () => Promise<EntityNames>) {
  loader = fn
}

const none: EntityNames = { items: {} }

function load(): Promise<EntityNames> {
  if (!loader) return Promise.resolve(none)
  cache ??= loader().catch(() => {
    cache = undefined // a failed fetch isn't cached: the next mount retries
    return none
  })
  return cache
}

/** Names for icons that only know an id (match rows). Empty until loaded; callers fall back to "Item 3031". */
export function useItemNames(): Record<number, string> {
  const [names, setNames] = useState<Record<number, string>>({})
  useEffect(() => {
    let stop = false
    load().then((n) => !stop && setNames(n.items))
    return () => {
      stop = true
    }
  }, [])
  return names
}
