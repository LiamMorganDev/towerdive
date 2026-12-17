import {
  type BuildCandidate,
  type BuildVariant,
  CRAWLER_MIN_GAMES,
  type MergedBuild,
  mergedBuildSchema,
} from '@towerdive/shared'

/** Data from an older patch than the newest source still counts, at this fraction. */
const STALE_PATCH_WEIGHT = 0.5
/** Options kept per block; the champion page shows up to 6 item options. */
const TOP_N = 6
/** Max standard and OTP build variants kept per role. */
const MAX_VARIANTS = 5

type Block =
  | 'runes'
  | 'spells'
  | 'starterItems'
  | 'coreItems'
  | 'boots'
  | 'situationalItems'
  | 'skillOrder'
  | 'itemSlots'
  | 'items'
  | 'runeStats'
/** Blocks that keep every option instead of the top N (per-slot, per-rune and all-champion stats read them whole). */
const KEEP_ALL: Block[] = ['itemSlots', 'items', 'runeStats']

/** True when a candidate carries any option list (deeplol only has champion totals). */
export const hasOptions = (c: BuildCandidate) =>
  c.runes.length +
    c.spells.length +
    c.starterItems.length +
    c.coreItems.length +
    c.boots.length +
    c.situationalItems.length +
    c.skillOrder.length >
  0

const sortedIds = (ids: number[]) => [...ids].sort((a, b) => a - b).join(',')
/** Identity of an option across sources; order-free where sources disagree on order. */
const KEYS: { [B in Block]: (v: BuildCandidate[B][number]['value']) => string } = {
  runes: (r) => `${r.primaryStyle}/${r.subStyle}/${sortedIds(r.perks)}/${r.shards.join(',')}`, // u.gg sorts perks
  spells: sortedIds,
  starterItems: sortedIds,
  coreItems: (ids) => ids.join(','), // build path: order matters
  boots: String,
  situationalItems: String,
  skillOrder: (s) => s.maxOrder.join(''),
  itemSlots: (v) => `${v.slot}/${v.item}`,
  items: String,
  runeStats: (v) => `${v.id}/${v.shard ?? ''}`,
}

const patchNum = (p: string) => p.split('.').map(Number) as [number, number]
const newer = (a: string, b: string) => patchNum(a)[0] - patchNum(b)[0] || patchNum(a)[1] - patchNum(b)[1]

/**
 * Merge every source's candidate for one champion + role.
 * Source weight = sqrt(games) (more data counts more, without one big source drowning the rest),
 * halved for a source still on an older patch. Option score = weighted mean of its pick share in each source.
 */
export function mergeBuilds(candidates: BuildCandidate[], now = new Date()): MergedBuild {
  const [first] = candidates
  if (!first) throw new Error('mergeBuilds: no candidates')
  if (candidates.some((c) => c.championKey !== first.championKey || c.role !== first.role)) {
    throw new Error('mergeBuilds: candidates must share champion and role')
  }
  // The label follows sources that carry options: deeplol (KR) can be a patch ahead of the rest.
  const labelled = candidates.some(hasOptions) ? candidates.filter(hasOptions) : candidates
  const patch = labelled.map((c) => c.patch).reduce((a, b) => (newer(a, b) >= 0 ? a : b))
  const weighted = candidates
    .filter((c) => c.games > 0)
    // op.gg first: its rune perks keep keystone-first order, so its value wins when sources agree.
    .sort((a, b) => (a.source === 'opgg' ? -1 : b.source === 'opgg' ? 1 : 0))
    .map((c) => ({ c, weight: Math.sqrt(c.games) * (c.patch === patch ? 1 : STALE_PATCH_WEIGHT) }))

  const mergeBlock = <B extends Block>(block: B) => {
    const key = KEYS[block] as (v: unknown) => string
    const out = new Map<string, { games: number; wins: number; score: number; value: unknown }>()
    // itemSlots only: buy minute weighted by each source's games (sources without one don't count)
    const minutes = new Map<string, { sum: number; games: number }>()
    // Only sources that have this block share the weight: one with no options (deeplol, u.gg boots) must not dilute the rest.
    let withBlock = weighted.filter(({ c }) => c[block].length > 0)
    // The Riot crawler on the newest patch is the block's only source once enough of its games carry that block's data.
    const riot = withBlock.find(
      ({ c }) => c.source === 'riot' && c.patch === patch && (c.blockGames?.[block] ?? 0) >= CRAWLER_MIN_GAMES,
    )
    if (riot) withBlock = [riot]
    const totalWeight = withBlock.reduce((s, w) => s + w.weight, 0)
    for (const { c, weight } of withBlock) {
      for (const o of c[block]) {
        const k = key(o.value)
        const m = out.get(k) ?? { games: 0, wins: 0, score: 0, value: o.value }
        m.games += o.games
        m.wins += o.wins
        m.score += (weight / totalWeight) * Math.min(1, o.games / (c.blockGames?.[block] ?? c.games))
        out.set(k, m)
        const minute = (o.value as { minute?: number | null }).minute
        if (block === 'itemSlots' && minute != null) {
          const a = minutes.get(k) ?? { sum: 0, games: 0 }
          minutes.set(k, { sum: a.sum + minute * o.games, games: a.games + o.games })
        }
      }
    }
    for (const [k, a] of minutes) {
      const m = out.get(k)
      if (m && a.games > 0) m.value = { ...(m.value as object), minute: a.sum / a.games }
    }
    return [...out.values()].sort((a, b) => b.score - a.score).slice(0, KEEP_ALL.includes(block) ? undefined : TOP_N)
  }

  const mergedBoots = mergeBlock('boots') as MergedBuild['boots']
  const fallbackBoots = mergedBoots.slice(0, 3).map((o) => o.value)
  // Carry cohesive build variants from the first weighted source that provides them (Blitz today; the crawler has none).
  const variantSource = weighted.find(({ c }) => (c.variants?.length ?? 0) > 0)?.c
  const pickVariants = (kind: BuildVariant['kind']) =>
    (variantSource?.variants ?? [])
      .filter((v) => v.kind === kind)
      .sort((a, b) => b.games - a.games)
      .slice(0, MAX_VARIANTS)
      .map((v) => (v.boots.length ? v : { ...v, boots: fallbackBoots }))

  return mergedBuildSchema.parse({
    championKey: first.championKey,
    role: first.role,
    patch,
    games: candidates.reduce((s, c) => s + c.games, 0),
    wins: candidates.reduce((s, c) => s + c.wins, 0),
    // Per-patch win rate must not mix patches on patch day, when older-patch sources still feed the totals above.
    patchGames: candidates.filter((c) => c.patch === patch).reduce((s, c) => s + c.games, 0),
    patchWins: candidates.filter((c) => c.patch === patch).reduce((s, c) => s + c.wins, 0),
    sources: weighted.map(({ c, weight }) => ({ source: c.source, patch: c.patch, games: c.games, weight })),
    runes: mergeBlock('runes'),
    spells: mergeBlock('spells'),
    starterItems: mergeBlock('starterItems'),
    coreItems: mergeBlock('coreItems'),
    boots: mergedBoots,
    situationalItems: mergeBlock('situationalItems'),
    skillOrder: mergeBlock('skillOrder'),
    itemSlots: mergeBlock('itemSlots'),
    items: mergeBlock('items'),
    runeStats: mergeBlock('runeStats'),
    // One source (lolalytics) has it: take the first candidate that does.
    history: candidates.find((c) => c.history.all.length > 0)?.history,
    variants: [...pickVariants('standard'), ...pickVariants('otp')],
    updatedAt: now.toISOString(),
  })
}
