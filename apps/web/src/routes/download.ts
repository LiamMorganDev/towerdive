import { createFileRoute } from '@tanstack/react-router'
import { APP_URL } from '@towerdive/ui'

// The updater manifest on the latest release (docs/DEPLOY.md); a release download, so no GitHub API rate limit.
const MANIFEST = 'https://github.com/LiamMorganDev/towerdive/releases/latest/download/latest.json'
const TTL_MS = 10 * 60_000

let cached: { url: string; at: number } | null = null

/** The latest desktop installer's URL: the NSIS setup .exe the updater manifest points at. */
async function installerUrl(): Promise<string> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.url
  const res = await fetch(MANIFEST, { signal: AbortSignal.timeout(5000) })
  if (!res.ok) throw new Error(`latest.json ${res.status}`)
  const manifest = (await res.json()) as { platforms?: Record<string, { url?: string }> }
  const url = manifest.platforms?.['windows-x86_64']?.url
  if (!url?.startsWith('https://github.com/')) throw new Error('No installer in latest.json')
  cached = { url, at: Date.now() }
  return url
}

/** `/download`: 302 to the latest Windows installer; manifest unreachable → the releases page. */
export const Route = createFileRoute('/download')({
  server: {
    handlers: {
      GET: async () => Response.redirect(await installerUrl().catch(() => APP_URL), 302),
    },
  },
})
