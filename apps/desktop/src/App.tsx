import { RouterProvider } from '@tanstack/react-router'
import { router } from './routes.tsx'
import { DesktopSiteConfig } from './site-config.tsx'

/** Desktop app: the web's routes and pages on hash history, data straight from the api (`VITE_API_URL`). */
export function App() {
  return (
    <DesktopSiteConfig>
      <RouterProvider router={router} />
    </DesktopSiteConfig>
  )
}
