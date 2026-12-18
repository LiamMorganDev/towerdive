import { invoke, isTauri } from '@tauri-apps/api/core'
import { fetchSiteConfig } from '@towerdive/client'
import type { SiteConfig } from '@towerdive/shared'
import { SiteConfigProvider } from '@towerdive/ui'
import { createContext, type ReactNode, use, useCallback, useEffect, useState } from 'react'
import { logIpc } from './instrument.ts'

const API = import.meta.env.VITE_API_URL ?? 'http://localhost:3000'
const POLL_MS = 60_000

/** Banner links open in the system browser (the webview would block or navigate itself). */
export const openExternal = (url: string) => {
  if (isTauri()) void invoke('auth_open_browser', { url }).catch(logIpc('auth_open_browser'))
  else window.open(url, '_blank', 'noreferrer')
}

const Refresh = createContext<() => void>(() => {})
/** Re-reads the site config now (the maintenance screen's Try again). */
export const useRefreshSiteConfig = () => use(Refresh)

/** Banner + maintenance settings from `/site-config`, polled every 60 s while the window is visible. A failed read keeps the last config. */
export function DesktopSiteConfig({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<SiteConfig | null>(null)
  const load = useCallback(() => {
    fetchSiteConfig(API).then(setConfig, () => {})
  }, [])
  useEffect(() => {
    load()
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') load()
    }, POLL_MS)
    return () => clearInterval(id)
  }, [load])
  return (
    <Refresh value={load}>
      <SiteConfigProvider config={config} openExternal={openExternal}>
        {children}
      </SiteConfigProvider>
    </Refresh>
  )
}
