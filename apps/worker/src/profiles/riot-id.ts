import type { RiotId } from '@towerdive/shared'

/** Blitz and deeplol fuzzy-match names ("Caps" → "Cäps"): only accept the exact Riot ID, case aside. */
export const sameRiotId = (a: RiotId, b: RiotId) =>
  a.gameName.toLowerCase() === b.gameName.toLowerCase() && a.tagLine.toLowerCase() === b.tagLine.toLowerCase()
