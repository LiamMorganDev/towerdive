/**
 * Champion key (Data Dragon `key`, the LCU's championId) → its crowd control and engage, each 0–3, for the champ
 * select team comp radar (CC and Engage axes; AD / AP / Frontline come from Data Dragon). Curated by hand 2026-12-14
 * from each kit (3 = hard multi-target CC / a fight-starting dash or ult). champion-comp.test.ts fails when Data
 * Dragon adds a champion that isn't listed here: regenerate it when champions release.
 */
const COMP: Record<number, readonly [cc: number, engage: number]> = {
  1: [2, 1], // Annie
  2: [0, 1], // Olaf
  3: [3, 3], // Galio
  4: [2, 1], // Twisted Fate
  5: [2, 2], // Xin Zhao
  6: [2, 1], // Urgot
  7: [2, 1], // LeBlanc
  8: [0, 0], // Vladimir
  9: [3, 2], // Fiddlesticks
  10: [1, 0], // Kayle
  11: [0, 0], // Master Yi
  12: [3, 3], // Alistar
  13: [1, 0], // Ryze
  14: [3, 3], // Sion
  15: [0, 1], // Sivir
  16: [1, 0], // Soraka
  17: [1, 0], // Teemo
  18: [1, 0], // Tristana
  19: [2, 2], // Warwick
  20: [3, 3], // Nunu & Willump
  21: [1, 0], // Miss Fortune
  22: [2, 2], // Ashe
  23: [1, 0], // Tryndamere
  24: [2, 1], // Jax
  25: [2, 0], // Morgana
  26: [2, 1], // Zilean
  27: [2, 1], // Singed
  28: [1, 1], // Evelynn
  29: [1, 0], // Twitch
  30: [1, 0], // Karthus
  31: [3, 2], // Cho'Gath
  32: [3, 3], // Amumu
  33: [3, 3], // Rammus
  34: [3, 0], // Anivia
  35: [1, 0], // Shaco
  36: [0, 0], // Dr. Mundo
  37: [2, 1], // Sona
  38: [1, 1], // Kassadin
  39: [2, 1], // Irelia
  40: [3, 0], // Janna
  41: [1, 0], // Gangplank
  42: [0, 0], // Corki
  43: [2, 1], // Karma
  44: [2, 1], // Taric
  45: [3, 0], // Veigar
  48: [1, 1], // Trundle
  50: [2, 1], // Swain
  51: [1, 0], // Caitlyn
  53: [3, 2], // Blitzcrank
  54: [3, 3], // Malphite
  55: [0, 0], // Katarina
  56: [2, 2], // Nocturne
  57: [3, 2], // Maokai
  58: [1, 1], // Renekton
  59: [3, 3], // Jarvan IV
  60: [2, 1], // Elise
  61: [2, 1], // Orianna
  62: [2, 2], // Wukong
  63: [1, 0], // Brand
  64: [2, 2], // Lee Sin
  67: [1, 0], // Vayne
  68: [1, 0], // Rumble
  69: [3, 0], // Cassiopeia
  72: [3, 3], // Skarner
  74: [2, 0], // Heimerdinger
  75: [1, 0], // Nasus
  76: [0, 0], // Nidalee
  77: [2, 2], // Udyr
  78: [3, 2], // Poppy
  79: [3, 2], // Gragas
  80: [2, 2], // Pantheon
  81: [0, 0], // Ezreal
  82: [1, 1], // Mordekaiser
  83: [1, 0], // Yorick
  84: [0, 0], // Akali
  85: [3, 3], // Kennen
  86: [1, 0], // Garen
  89: [3, 3], // Leona
  90: [2, 0], // Malzahar
  91: [1, 0], // Talon
  92: [2, 1], // Riven
  96: [1, 0], // Kog'Maw
  98: [2, 2], // Shen
  99: [2, 0], // Lux
  101: [1, 0], // Xerath
  102: [1, 1], // Shyvana
  103: [2, 1], // Ahri
  104: [1, 0], // Graves
  105: [2, 1], // Fizz
  106: [2, 2], // Volibear
  107: [1, 1], // Rengar
  110: [2, 1], // Varus
  111: [3, 3], // Nautilus
  112: [2, 0], // Viktor
  113: [3, 3], // Sejuani
  114: [1, 0], // Fiora
  115: [1, 0], // Ziggs
  117: [2, 0], // Lulu
  119: [1, 0], // Draven
  120: [2, 3], // Hecarim
  121: [0, 0], // Kha'Zix
  122: [2, 1], // Darius
  126: [1, 0], // Jayce
  127: [3, 2], // Lissandra
  131: [2, 2], // Diana
  133: [1, 0], // Quinn
  134: [3, 1], // Syndra
  136: [2, 1], // Aurelion Sol
  141: [1, 1], // Kayn
  142: [2, 0], // Zoe
  143: [2, 0], // Zyra
  145: [0, 0], // Kai'Sa
  147: [2, 1], // Seraphine
  150: [3, 2], // Gnar
  154: [3, 3], // Zac
  157: [2, 1], // Yasuo
  161: [2, 0], // Vel'Koz
  163: [2, 1], // Taliyah
  164: [2, 2], // Camille
  166: [0, 0], // Akshan
  200: [1, 1], // Bel'Veth
  201: [2, 1], // Braum
  202: [1, 0], // Jhin
  203: [0, 0], // Kindred
  221: [1, 0], // Zeri
  222: [2, 0], // Jinx
  223: [2, 1], // Tahm Kench
  233: [1, 2], // Briar
  234: [1, 1], // Viego
  235: [1, 0], // Senna
  236: [0, 0], // Lucian
  238: [0, 0], // Zed
  240: [1, 2], // Kled
  245: [2, 1], // Ekko
  246: [2, 2], // Qiyana
  254: [3, 3], // Vi
  266: [2, 1], // Aatrox
  267: [3, 1], // Nami
  268: [2, 1], // Azir
  350: [1, 0], // Yuumi
  360: [1, 1], // Samira
  412: [3, 2], // Thresh
  420: [1, 0], // Illaoi
  421: [2, 2], // Rek'Sai
  427: [2, 1], // Ivern
  429: [1, 1], // Kalista
  432: [2, 1], // Bard
  497: [3, 3], // Rakan
  498: [2, 0], // Xayah
  516: [3, 3], // Ornn
  517: [2, 1], // Sylas
  518: [3, 2], // Neeko
  523: [1, 0], // Aphelios
  526: [3, 3], // Rell
  555: [2, 2], // Pyke
  711: [2, 1], // Vex
  777: [2, 2], // Yone
  799: [1, 2], // Ambessa
  800: [1, 0], // Mel
  804: [0, 0], // Yunara
  805: [1, 1], // Locke
  875: [2, 2], // Sett
  876: [2, 1], // Lillia
  887: [1, 1], // Gwen
  888: [2, 0], // Renata Glasc
  893: [2, 1], // Aurora
  895: [1, 1], // Nilah
  897: [2, 2], // K'Sante
  901: [1, 0], // Smolder
  902: [1, 0], // Milio
  904: [1, 1], // Zaahen
  910: [2, 0], // Hwei
  950: [1, 2], // Naafiri
}

/** CC + Engage (0–3 each) for a champion key; null when it's newer than this map. */
export function championComp(key: number): { cc: number; engage: number } | null {
  const v = COMP[key]
  return v ? { cc: v[0], engage: v[1] } : null
}
