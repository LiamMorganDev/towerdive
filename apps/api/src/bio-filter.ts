// Profile bio check (SPEC §3.1): no links, no words on a small blocklist. Server-side only.
import type { BioError } from '@towerdive/shared'

const LINK = /https?:|www\.|discord\.gg|\.(com|net|org|gg|io|tv|co|me|ly|xyz|ru|de|uk|app|dev|link)\b/i

// Slurs and the worst insults only: a friendly-bio filter, not a moderation system. Matched after normalising.
/** Blocked as a whole word only (short or part of innocent words: "spice", "grape"). */
const WORDS = ['fag', 'kike', 'spic', 'chink', 'cunt', 'whore', 'slut', 'rape', 'nazi', 'kys'].map((w) => squash(w))
/** Blocked as a word or a word's start ("retarded"). */
const ROOTS = ['nigger', 'nigga', 'faggot', 'retard', 'tranny', 'rapist', 'hitler'].map((w) => squash(w))

const LEET: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  $: 's',
  '!': 'i',
}

/** "aa" → "a": catches stretched words ("niiice" → "nice") once both sides are squashed. */
function squash(s: string) {
  return s.replace(/(.)\1+/g, '$1')
}

/** Lower-case, leet digits to letters, repeats squashed. */
export function normaliseWord(w: string) {
  return squash(
    w
      .toLowerCase()
      .split('')
      .map((c) => LEET[c] ?? c)
      .join(''),
  )
}

/** null = fine; otherwise the reason to show under the field. */
export function checkBio(bio: string): BioError | null {
  if (LINK.test(bio)) return 'bio_link'
  for (const raw of bio.split(/[^\p{L}\p{N}@$!]+/u)) {
    const w = normaliseWord(raw).replace(/[^a-z]/g, '')
    if (!w) continue
    if (WORDS.includes(w) || ROOTS.some((r) => w.startsWith(r))) return 'bio_blocked'
  }
  return null
}
