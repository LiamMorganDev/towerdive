import type { ThemeId } from '../themes/registry.ts'

/**
 * Champion -> home region (a champion-region theme id), keyed by lowercased Data Dragon id. Source: each champion's
 * faction on Riot's Universe site (universe.leagueoflegends.com), hand-checked 2026-12-12; unaffiliated -> Runeterra.
 * Used by the end-game share card's colours (and later by the auto-match theme). champion-region.test.ts fails when
 * Data Dragon adds a champion that isn't listed here.
 */
const REGIONS: Partial<Record<ThemeId, string>> = {
  bandle: 'corki lulu rumble teemo tristana veigar yuumi',
  bilgewater: 'gangplank graves illaoi missfortune nautilus nilah pyke twistedfate',
  demacia: 'fiora galio garen jarvaniv kayle locke lux morgana poppy quinn shyvana sona sylas vayne xinzhao',
  freljord: 'anivia ashe aurora braum gnar gragas lissandra nunu olaf ornn sejuani trundle tryndamere udyr volibear',
  ionia:
    'ahri akali hwei irelia ivern jhin karma kayn kennen leesin lillia masteryi monkeyking rakan sett shen syndra varus xayah yasuo yone yunara zed',
  ixtal: 'malphite milio neeko nidalee qiyana rengar skarner zyra',
  noxus:
    'ambessa briar cassiopeia darius draven katarina kled leblanc mel mordekaiser rell riven samira sion swain talon vladimir',
  piltover: 'caitlyn camille ezreal heimerdinger jayce orianna seraphine vi',
  runeterra:
    'aatrox alistar annie aurelionsol bard brand evelynn fiddlesticks fizz jax kindred lucian nami nocturne ryze senna shaco smolder tahmkench zaahen zilean',
  'shadow-isles': 'elise gwen hecarim kalista karthus maokai thresh vex viego yorick',
  shurima: 'akshan amumu azir ksante naafiri nasus rammus renekton sivir taliyah xerath',
  targon: 'aphelios diana leona pantheon soraka taric zoe',
  void: 'belveth chogath kaisa kassadin khazix kogmaw malzahar reksai velkoz',
  zaun: 'blitzcrank drmundo ekko janna jinx renata singed twitch urgot viktor warwick zac zeri ziggs',
}

const BY_ID = new Map<string, ThemeId>(
  (Object.entries(REGIONS) as [ThemeId, string][]).flatMap(([region, ids]) => ids.split(' ').map((id) => [id, region])),
)

/** The champion's region theme id, or null for an id Data Dragon doesn't know (yet). */
export const championRegion = (ddId: string): ThemeId | null => BY_ID.get(ddId.toLowerCase()) ?? null
