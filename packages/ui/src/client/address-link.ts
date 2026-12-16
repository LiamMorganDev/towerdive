/** Desktop routes with no page on the website: the address bar shows a lock and this name instead of a link. */
export const APP_ONLY: Readonly<Record<string, string>> = {
  '/game/summary': 'Game summary',
  '/champ-select': 'Champ select',
}

const pathOf = (href: string) => href.split(/[?#]/)[0] ?? href

/** The app-only page's name for this router href, or null when the website has the page too. */
export const appPage = (href: string) => APP_ONLY[pathOf(href)] ?? null

/** The website link for a router href (path + search, kept as encoded), or null on an app-only page. */
export function webLink(webUrl: string, href: string): string | null {
  return appPage(href) ? null : webUrl.replace(/\/+$/, '') + href
}

/** The link as the bar and the copied toast show it: without `https://`. */
export const displayLink = (url: string) => url.replace(/^https?:\/\//, '')

/** [host, path, query] of a link, for origin-faint / path-bright typography. */
export function linkParts(url: string): [string, string, string] {
  const shown = displayLink(url)
  const slash = shown.indexOf('/')
  const host = slash < 0 ? shown : shown.slice(0, slash)
  const rest = slash < 0 ? '/' : shown.slice(slash)
  const q = rest.indexOf('?')
  return q < 0 ? [host, rest, ''] : [host, rest.slice(0, q), rest.slice(q)]
}
