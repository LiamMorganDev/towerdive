import type { ThemeId } from '../themes/registry.ts'

/**
 * Champion key (Data Dragon `key`, the LCU's championId) → its region theme. Generated 2026-12-12 from Riot Universe
 * faction data (champion-browse `associated-faction-slug`), unaffiliated → Runeterra. Lore regions never appear.
 * Used by the end-game share card's colours and the desktop auto-match theme. champion-region.test.ts fails when
 * Data Dragon adds a champion that isn't listed here.
 */
const REGION: Record<number, ThemeId> = {
  1: 'runeterra', // Annie
  2: 'freljord', // Olaf
  3: 'demacia', // Galio
  4: 'bilgewater', // Twisted Fate
  5: 'demacia', // Xin Zhao
  6: 'zaun', // Urgot
  7: 'noxus', // LeBlanc
  8: 'noxus', // Vladimir
  9: 'runeterra', // Fiddlesticks
  10: 'demacia', // Kayle
  11: 'ionia', // Master Yi
  12: 'runeterra', // Alistar
  13: 'runeterra', // Ryze
  14: 'noxus', // Sion
  15: 'shurima', // Sivir
  16: 'targon', // Soraka
  17: 'bandle', // Teemo
  18: 'bandle', // Tristana
  19: 'zaun', // Warwick
  20: 'freljord', // Nunu & Willump
  21: 'bilgewater', // Miss Fortune
  22: 'freljord', // Ashe
  23: 'freljord', // Tryndamere
  24: 'runeterra', // Jax
  25: 'demacia', // Morgana
  26: 'runeterra', // Zilean
  27: 'zaun', // Singed
  28: 'runeterra', // Evelynn
  29: 'zaun', // Twitch
  30: 'shadow-isles', // Karthus
  31: 'void', // Cho'Gath
  32: 'shurima', // Amumu
  33: 'shurima', // Rammus
  34: 'freljord', // Anivia
  35: 'runeterra', // Shaco
  36: 'zaun', // Dr. Mundo
  37: 'demacia', // Sona
  38: 'void', // Kassadin
  39: 'ionia', // Irelia
  40: 'zaun', // Janna
  41: 'bilgewater', // Gangplank
  42: 'bandle', // Corki
  43: 'ionia', // Karma
  44: 'targon', // Taric
  45: 'bandle', // Veigar
  48: 'freljord', // Trundle
  50: 'noxus', // Swain
  51: 'piltover', // Caitlyn
  53: 'zaun', // Blitzcrank
  54: 'ixtal', // Malphite
  55: 'noxus', // Katarina
  56: 'runeterra', // Nocturne
  57: 'shadow-isles', // Maokai
  58: 'shurima', // Renekton
  59: 'demacia', // Jarvan IV
  60: 'shadow-isles', // Elise
  61: 'piltover', // Orianna
  62: 'ionia', // Wukong
  63: 'runeterra', // Brand
  64: 'ionia', // Lee Sin
  67: 'demacia', // Vayne
  68: 'bandle', // Rumble
  69: 'noxus', // Cassiopeia
  72: 'ixtal', // Skarner
  74: 'piltover', // Heimerdinger
  75: 'shurima', // Nasus
  76: 'ixtal', // Nidalee
  77: 'freljord', // Udyr
  78: 'demacia', // Poppy
  79: 'freljord', // Gragas
  80: 'targon', // Pantheon
  81: 'piltover', // Ezreal
  82: 'noxus', // Mordekaiser
  83: 'shadow-isles', // Yorick
  84: 'ionia', // Akali
  85: 'ionia', // Kennen
  86: 'demacia', // Garen
  89: 'targon', // Leona
  90: 'void', // Malzahar
  91: 'noxus', // Talon
  92: 'noxus', // Riven
  96: 'void', // Kog'Maw
  98: 'ionia', // Shen
  99: 'demacia', // Lux
  101: 'shurima', // Xerath
  102: 'demacia', // Shyvana
  103: 'ionia', // Ahri
  104: 'bilgewater', // Graves
  105: 'runeterra', // Fizz
  106: 'freljord', // Volibear
  107: 'ixtal', // Rengar
  110: 'ionia', // Varus
  111: 'bilgewater', // Nautilus
  112: 'zaun', // Viktor
  113: 'freljord', // Sejuani
  114: 'demacia', // Fiora
  115: 'zaun', // Ziggs
  117: 'bandle', // Lulu
  119: 'noxus', // Draven
  120: 'shadow-isles', // Hecarim
  121: 'void', // Kha'Zix
  122: 'noxus', // Darius
  126: 'piltover', // Jayce
  127: 'freljord', // Lissandra
  131: 'targon', // Diana
  133: 'demacia', // Quinn
  134: 'ionia', // Syndra
  136: 'runeterra', // Aurelion Sol
  141: 'ionia', // Kayn
  142: 'targon', // Zoe
  143: 'ixtal', // Zyra
  145: 'void', // Kai'Sa
  147: 'piltover', // Seraphine
  150: 'freljord', // Gnar
  154: 'zaun', // Zac
  157: 'ionia', // Yasuo
  161: 'void', // Vel'Koz
  163: 'shurima', // Taliyah
  164: 'piltover', // Camille
  166: 'shurima', // Akshan
  200: 'void', // Bel'Veth
  201: 'freljord', // Braum
  202: 'ionia', // Jhin
  203: 'runeterra', // Kindred
  221: 'zaun', // Zeri
  222: 'zaun', // Jinx
  223: 'runeterra', // Tahm Kench
  233: 'noxus', // Briar
  234: 'shadow-isles', // Viego
  235: 'runeterra', // Senna
  236: 'runeterra', // Lucian
  238: 'ionia', // Zed
  240: 'noxus', // Kled
  245: 'zaun', // Ekko
  246: 'ixtal', // Qiyana
  254: 'piltover', // Vi
  266: 'runeterra', // Aatrox
  267: 'runeterra', // Nami
  268: 'shurima', // Azir
  350: 'bandle', // Yuumi
  360: 'noxus', // Samira
  412: 'shadow-isles', // Thresh
  420: 'bilgewater', // Illaoi
  421: 'void', // Rek'Sai
  427: 'ionia', // Ivern
  429: 'shadow-isles', // Kalista
  432: 'runeterra', // Bard
  497: 'ionia', // Rakan
  498: 'ionia', // Xayah
  516: 'freljord', // Ornn
  517: 'demacia', // Sylas
  518: 'ixtal', // Neeko
  523: 'targon', // Aphelios
  526: 'noxus', // Rell
  555: 'bilgewater', // Pyke
  711: 'shadow-isles', // Vex
  777: 'ionia', // Yone
  799: 'noxus', // Ambessa
  800: 'noxus', // Mel
  804: 'ionia', // Yunara
  805: 'demacia', // Locke
  875: 'ionia', // Sett
  876: 'ionia', // Lillia
  887: 'shadow-isles', // Gwen
  888: 'zaun', // Renata Glasc
  893: 'freljord', // Aurora
  895: 'bilgewater', // Nilah
  897: 'shurima', // K'Sante
  901: 'runeterra', // Smolder
  902: 'ixtal', // Milio
  904: 'runeterra', // Zaahen
  910: 'ionia', // Hwei
  950: 'shurima', // Naafiri
}

/** The champion's region theme id, or null for a champion Data Dragon added after this map. */
export const championRegion = (championId: number): ThemeId | null => REGION[championId] ?? null

/** Gameflow phases that keep the champion's region painted (champ select through the end of the game). */
const HOLD = new Set(['ChampSelect', 'GameStart', 'InProgress', 'Reconnect'])

/**
 * The auto-matched theme for this client state, given the one painted now (`null` = your own theme). Champ select
 * follows your hover/lock-in; loading and game hold it; anything else (post-game, lobby, a dodge, client closed) clears it.
 */
export function nextAutoTheme(
  current: ThemeId | null,
  phase: string | null | undefined,
  championId: number | null | undefined,
): ThemeId | null {
  if (!phase || !HOLD.has(phase)) return null
  if (phase === 'ChampSelect' && championId) return championRegion(championId) ?? 'runeterra'
  return current
}
