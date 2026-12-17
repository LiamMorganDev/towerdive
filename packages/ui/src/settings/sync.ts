import type { SearchRecent, UserSettings } from '@towerdive/shared'

/**
 * Synced settings (SPEC §3.1 Accounts). Signed out: each setting lives in this browser's storage as before. Signed
 * in: the account is the source; local keys mirror it, and every local write is also pushed to the account.
 */
export const LOCAL_KEYS = {
  searchRegion: 'towerdive:region',
  searchRecents: 'towerdive:recent',
  autoImport: 'towerdive.autoImport',
  autoOpenLiveGame: 'towerdive.autoOpenLiveGame',
  autoOpenGameSummary: 'towerdive.autoOpenGameSummary',
  autoOpenChampSelect: 'towerdive.autoOpenChampSelect',
  autoMatchTheme: 'towerdive.autoMatchTheme',
  flashKey: 'towerdive.flashKey',
  // LCU automations (SPEC §3.2): this device only, never pushed to or pulled from the account.
  autoAccept: 'towerdive.autoAccept',
  autoRequeue: 'towerdive.autoRequeue',
  autoHover: 'towerdive.autoHover',
  quietInGame: 'towerdive.quietInGame',
  /** In-game skill-point overlay (off by default: only '1' turns it on). */
  skillOverlay: 'towerdive.skillOverlay',
  /** Desktop address bar under the navbar (off by default: only '1' turns it on). Not synced. */
  addressBar: 'towerdive.addressBar',
  /** `HoverLists` JSON: per position up to 3 pick and 3 ban champion keys. */
  hoverLists: 'towerdive.hoverLists',
  /** Periodic 4h background update checks on this device (on by default). */
  autoCheckUpdates: 'towerdive.autoCheckUpdates',
} as const
/**
 * Default of each on/off setting (user-approved 2026-12-17): every reader treats a missing key as this value. A new
 * setting's default is the user's call: ask, then add it here.
 */
export const SETTINGS_DEFAULTS = {
  autoAccept: false,
  autoHover: false,
  autoImport: false,
  autoOpenChampSelect: true,
  autoOpenLiveGame: true,
  skillOverlay: false,
  quietInGame: true,
  autoOpenGameSummary: true,
  autoRequeue: false,
  addressBar: false,
  autoCheckUpdates: true,
  autoMatchTheme: false,
} as const satisfies Partial<Record<keyof typeof LOCAL_KEYS, boolean>>
/** Bump to put every device and account back on SETTINGS_DEFAULTS once (first launch after that update). */
export const DEFAULTS_VERSION = 1
const DEFAULTS_VERSION_KEY = 'towerdive.defaultsVersion'
/** Synced keys the account forgets on its own reset (the device's reset values then fill them). */
const SYNCED_DEFAULT_KEYS = [
  'autoImport',
  'autoOpenLiveGame',
  'autoOpenGameSummary',
  'autoOpenChampSelect',
  'autoMatchTheme',
] as const satisfies (keyof UserSettings & keyof typeof SETTINGS_DEFAULTS)[]

/** Writes SETTINGS_DEFAULTS to this device once per DEFAULTS_VERSION; later choices stick. */
export function resetToDefaultsOnce() {
  if (get(DEFAULTS_VERSION_KEY) === String(DEFAULTS_VERSION)) return
  for (const [k, v] of Object.entries(SETTINGS_DEFAULTS)) set(LOCAL_KEYS[k as keyof typeof LOCAL_KEYS], v ? '1' : '0')
  set(DEFAULTS_VERSION_KEY, String(DEFAULTS_VERSION))
}

/** An account not yet reset for DEFAULTS_VERSION drops its synced default keys, so this device's values win and get pushed. */
export function resetAccountDefaults(account: UserSettings): { account: UserSettings; reset: boolean } {
  if ((account.defaultsVersion ?? 0) >= DEFAULTS_VERSION) return { account, reset: false }
  const out = { ...account }
  for (const k of SYNCED_DEFAULT_KEYS) delete out[k]
  return { account: out, reset: true }
}

/** Fired on window after the account's values were written to local storage, so live state can re-read. */
export const SETTINGS_EVENT = 'towerdive:settings'

let sink: ((patch: UserSettings) => void) | null = null
/** The account provider sets this while signed in (null = signed out: writes stay local). */
export function setSettingsSink(next: ((patch: UserSettings) => void) | null) {
  sink = next
}
/** Called by each setting's local writer. */
export function pushSetting(patch: UserSettings) {
  sink?.(patch)
}

const get = (k: string) => {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
const set = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v)
  } catch {}
}

/** What this browser has, as account settings (theme comes from the theme backend). */
export function readLocalSettings(): UserSettings {
  const out: UserSettings = {}
  const region = get(LOCAL_KEYS.searchRegion)
  if (region) out.searchRegion = region as UserSettings['searchRegion']
  try {
    const r = JSON.parse(get(LOCAL_KEYS.searchRecents) ?? 'null')
    if (Array.isArray(r) && r.length) out.searchRecents = r as SearchRecent[]
  } catch {}
  const ai = get(LOCAL_KEYS.autoImport)
  if (ai !== null) out.autoImport = ai === '1'
  const ao = get(LOCAL_KEYS.autoOpenLiveGame)
  if (ao !== null) out.autoOpenLiveGame = ao !== '0'
  const gs = get(LOCAL_KEYS.autoOpenGameSummary)
  if (gs !== null) out.autoOpenGameSummary = gs !== '0'
  const cs = get(LOCAL_KEYS.autoOpenChampSelect)
  if (cs !== null) out.autoOpenChampSelect = cs !== '0'
  const am = get(LOCAL_KEYS.autoMatchTheme)
  if (am !== null) out.autoMatchTheme = am === '1'
  const fk = get(LOCAL_KEYS.flashKey)
  if (fk === 'D' || fk === 'F' || fk === 'current') out.flashKey = fk
  return out
}

export function writeLocalSettings(s: UserSettings) {
  if (s.searchRegion) set(LOCAL_KEYS.searchRegion, s.searchRegion)
  if (s.searchRecents) set(LOCAL_KEYS.searchRecents, JSON.stringify(s.searchRecents))
  if (s.autoImport !== undefined) set(LOCAL_KEYS.autoImport, s.autoImport ? '1' : '0')
  if (s.autoOpenLiveGame !== undefined) set(LOCAL_KEYS.autoOpenLiveGame, s.autoOpenLiveGame ? '1' : '0')
  if (s.autoOpenGameSummary !== undefined) set(LOCAL_KEYS.autoOpenGameSummary, s.autoOpenGameSummary ? '1' : '0')
  if (s.autoOpenChampSelect !== undefined) set(LOCAL_KEYS.autoOpenChampSelect, s.autoOpenChampSelect ? '1' : '0')
  if (s.autoMatchTheme !== undefined) set(LOCAL_KEYS.autoMatchTheme, s.autoMatchTheme ? '1' : '0')
  if (s.flashKey) set(LOCAL_KEYS.flashKey, s.flashKey)
  try {
    window.dispatchEvent(new CustomEvent(SETTINGS_EVENT))
  } catch {}
}

/**
 * First sign-in in a browser: the account's values win, local values fill keys the account lacks, recents merge
 * (account first, de-duplicated by key, newest 5). `patch` = what the account should gain (empty = nothing to send).
 */
export function mergeSettings(
  account: UserSettings,
  local: UserSettings,
): { merged: UserSettings; patch: UserSettings } {
  const merged: UserSettings = { ...local, ...account }
  const patch: UserSettings = {}
  for (const k of Object.keys(local) as (keyof UserSettings)[]) {
    if (k !== 'searchRecents' && account[k] === undefined) Object.assign(patch, { [k]: local[k] })
  }
  const seen = new Set<string>()
  const recents = [...(account.searchRecents ?? []), ...(local.searchRecents ?? [])]
    .filter((r) => !seen.has(r.key) && seen.add(r.key))
    .slice(0, 5)
  if (recents.length) {
    merged.searchRecents = recents
    if (JSON.stringify(recents) !== JSON.stringify(account.searchRecents ?? [])) patch.searchRecents = recents
  }
  return { merged, patch }
}
