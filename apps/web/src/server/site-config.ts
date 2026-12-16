import { createServerFn } from '@tanstack/react-start'
import { fetchSiteConfig } from '@towerdive/client'

/** Public site settings (banner, maintenance, sign-ins) + the Umami script, for the root loader. Never throws: null = fail open. */
export const getSiteConfig = createServerFn({ method: 'GET' }).handler(async () => {
  const config = await fetchSiteConfig(process.env.API_URL ?? 'http://localhost:3000').catch(() => null)
  const { UMAMI_SCRIPT_URL: src, UMAMI_WEBSITE_ID: id } = process.env
  return {
    sentryDsn: process.env.SENTRY_DSN || null,
    commit: process.env.COMMIT_HASH || null,
    config,
    umami: src && id ? { src, id } : null,
  }
})
