/** Under this many games a stat is shown but tagged "Low sample". */
export const LOW_SAMPLE = 10
/** Item, rune and slot stats: summed source samples run into the tens of thousands, so the cut is higher. */
export const STATS_LOW_SAMPLE = 100

export const isLowSample = (games: number) => games < LOW_SAMPLE
export const isStatsLow = (games: number) => games < STATS_LOW_SAMPLE
