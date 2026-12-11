import { createRootRoute, HeadContent, Outlet, Scripts, useRouterState } from '@tanstack/react-router'
import styles from '../styles.css?url'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      // PoC: private/unlisted while scraper adapters are active (docs/DEPLOY.md).
      { name: 'robots', content: 'noindex, nofollow' },
      { title: 'towerdive' },
    ],
    links: [{ rel: 'stylesheet', href: styles }],
  }),
  component: RootDocument,
})

function RootDocument() {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <RouteProgress />
        <Outlet />
        <Scripts />
      </body>
    </html>
  )
}

/** Thin accent bar at the top while any route loader runs (page switches, role/filter changes). */
function RouteProgress() {
  const loading = useRouterState({ select: (s) => s.status === 'pending' })
  if (!loading) return null
  return (
    <div
      role="progressbar"
      aria-label="Loading page"
      className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden animate-[fc-appear_200ms_150ms_both]"
    >
      <div className="h-full w-1/3 bg-accent animate-[fc-route-bar_1.1s_ease-in-out_infinite] motion-reduce:w-full motion-reduce:animate-none" />
    </div>
  )
}
