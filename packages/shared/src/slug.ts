/** "Rabadon's Deathcap" → "rabadons-deathcap". */
export const slugify = (name: string) =>
  name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

/** Item / rune page segment: "3031-infinity-edge". */
export const entitySlug = (id: number, name: string) => `${id}-${slugify(name)}`
