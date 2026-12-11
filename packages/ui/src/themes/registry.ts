/**
 * Theme registry: the ids, names and picker groups of every `[data-theme]` block in `styles.css`.
 * The palettes live only in CSS; `themes.test.ts` keeps this list and the CSS blocks in step.
 */
export const THEMES = [
  { id: 'towerdive', name: 'towerdive', sub: 'Catppuccin Mocha · default', ground: '#11111b', group: 'default' },
  { id: 'bandle', name: 'Bandle City', sub: 'Fey twilight & firefly green', ground: '#110a15', group: 'champion' },
  { id: 'bilgewater', name: 'Bilgewater', sub: 'Harbor slate & hull copper', ground: '#0a1014', group: 'champion' },
  { id: 'demacia', name: 'Demacia', sub: 'Sapphire night & gilded petricite', ground: '#090d1b', group: 'champion' },
  { id: 'freljord', name: 'Freljord', sub: 'Glacial navy & True Ice', ground: '#09111a', group: 'champion' },
  { id: 'ionia', name: 'Ionia', sub: 'Sakura twilight & spirit pink', ground: '#180b17', group: 'champion' },
  { id: 'ixtal', name: 'Ixtal', sub: 'Rainforest canopy & jade', ground: '#07120d', group: 'champion' },
  { id: 'noxus', name: 'Noxus', sub: 'Bastion iron & blood crimson', ground: '#0f0b0a', group: 'champion' },
  { id: 'piltover', name: 'Piltover', sub: 'Hextech navy & brass', ground: '#030c16', group: 'champion' },
  { id: 'runeterra', name: 'Runeterra', sub: 'Ancient slate & World Rune', ground: '#0b0d14', group: 'champion' },
  { id: 'shadow-isles', name: 'Shadow Isles', sub: 'Black Mist & spectral teal', ground: '#080f12', group: 'champion' },
  { id: 'shurima', name: 'Shurima', sub: 'Sandstone dusk & Sun Disc gold', ground: '#120c07', group: 'champion' },
  { id: 'targon', name: 'Targon', sub: 'Lunari cosmos & Solari amber', ground: '#0b0916', group: 'champion' },
  { id: 'void', name: 'The Void', sub: 'True black & Void violet', ground: '#000000', group: 'champion' },
  { id: 'zaun', name: 'Zaun', sub: 'Undercity soot & chem-green', ground: '#0a0f0e', group: 'champion' },
  {
    id: 'blessed-isles',
    name: 'Blessed Isles',
    sub: 'Moonlit stone & healing light',
    ground: '#0b1416',
    group: 'lore',
  },
  { id: 'camavor', name: 'Camavor', sub: 'Iron dusk & royal gold', ground: '#0a0c0a', group: 'lore' },
] as const

export type ThemeId = (typeof THEMES)[number]['id']
export type ThemeGroup = (typeof THEMES)[number]['group']
export const DEFAULT_THEME: ThemeId = 'towerdive'

/** Picker groups in order. Champion regions are the ones auto-match can pick; lore regions never are. */
export const THEME_GROUPS: { id: ThemeGroup; label: string }[] = [
  { id: 'default', label: 'Default' },
  { id: 'champion', label: 'Champion regions' },
  { id: 'lore', label: 'Lore regions' },
]

const IDS = new Set<string>(THEMES.map((t) => t.id))
export const isThemeId = (v: unknown): v is ThemeId => typeof v === 'string' && IDS.has(v)
/** Any stored/cookie value → a known theme (unknown or missing → the default). */
export const parseThemeId = (v: unknown): ThemeId => (isThemeId(v) ? v : DEFAULT_THEME)
export const themeName = (id: ThemeId) => THEMES.find((t) => t.id === id)?.name ?? id
/** The theme's page ground (styles.css --fc-ground), for the browser's theme-color. */
export const themeGround = (id: ThemeId) => THEMES.find((t) => t.id === id)?.ground ?? '#11111b'
