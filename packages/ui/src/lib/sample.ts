/** Under this many games a stat is shown but tagged "Low sample". */
export const LOW_SAMPLE = 10

export const isLowSample = (games: number) => games < LOW_SAMPLE
