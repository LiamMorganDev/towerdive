import { describe, expect, it } from 'vitest'
import { appPage, displayLink, linkParts, webLink } from './address-link.ts'

const WEB = 'https://towerdive.mayzr.online'

describe('address-link', () => {
  it('joins the site with the path and keeps the query', () => {
    expect(webLink(WEB, '/profile/euw/Nyxwing-EUW?tab=overview')).toBe(
      'https://towerdive.mayzr.online/profile/euw/Nyxwing-EUW?tab=overview',
    )
  })

  it('drops a trailing slash on the site url', () => {
    expect(webLink(`${WEB}/`, '/tier-list')).toBe(`${WEB}/tier-list`)
    expect(webLink(`${WEB}//`, '/')).toBe(`${WEB}/`)
  })

  it('keeps encoded Riot IDs encoded', () => {
    expect(webLink(WEB, '/profile/euw/Nyx%20wing-EUW')).toBe(`${WEB}/profile/euw/Nyx%20wing-EUW`)
  })

  it('has no web link for app-only pages, with or without a query', () => {
    expect(webLink(WEB, '/game/summary')).toBeNull()
    expect(webLink(WEB, '/champ-select?x=1')).toBeNull()
    expect(appPage('/game/summary')).toBe('Game summary')
    expect(appPage('/champ-select')).toBe('Champ select')
    expect(appPage('/tier-list')).toBeNull()
    expect(appPage('/game/summary/extra')).toBeNull()
  })

  it('shows the link without the scheme, split into host, path and query', () => {
    const url = `${WEB}/tier-list?role=MID&rank=EMERALD_PLUS`
    expect(displayLink(url)).toBe('towerdive.mayzr.online/tier-list?role=MID&rank=EMERALD_PLUS')
    expect(linkParts(url)).toEqual(['towerdive.mayzr.online', '/tier-list', '?role=MID&rank=EMERALD_PLUS'])
    expect(linkParts('http://localhost:3001/')).toEqual(['localhost:3001', '/', ''])
  })
})
