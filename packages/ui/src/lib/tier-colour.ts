import type { Rank } from '@towerdive/shared'

/**
 * Rank text colour per tier (favourites menu, approved mock 2026-12-15 decision 6 C). One fixed palette for every
 * theme, each ≥4.5:1 on every theme's `raised` (themes.test.ts). Emerald is cyan and Platinum muted so green only
 * ever means presence (`--color-live`).
 */
export const TIER_COLOUR: Record<Rank['tier'], string> = {
  IRON: '#a19d94',
  BRONZE: '#c58e5d',
  SILVER: '#b5c2cc',
  GOLD: '#e6c15c',
  PLATINUM: '#7fb3a6',
  EMERALD: '#34c6da',
  DIAMOND: '#8fb1ff',
  MASTER: '#c98cf0',
  GRANDMASTER: '#f0959b',
  CHALLENGER: '#f5d98c',
}
