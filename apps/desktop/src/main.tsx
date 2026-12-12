import { check } from '@tauri-apps/plugin-updater'
import { localThemeBackend, parseThemeId, ThemeProvider } from '@towerdive/ui'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { DesktopAccountProvider } from './auth.tsx'
import { LcuProvider } from './lcu.tsx'
import './styles.css'

// Fresh launch → apply any update silently (passive NSIS installer restarts the app); a failed check keeps this version.
if (!import.meta.env.DEV) {
  check()
    .then((update) => update?.downloadAndInstall())
    .catch((err: unknown) => console.warn('update check failed', err))
}

const root = document.getElementById('root')
if (!root) throw new Error('#root missing from index.html')
createRoot(root).render(
  <StrictMode>
    <ThemeProvider initial={parseThemeId(localThemeBackend.load())} backend={localThemeBackend}>
      <LcuProvider>
        <DesktopAccountProvider>
          <App />
        </DesktopAccountProvider>
      </LcuProvider>
    </ThemeProvider>
  </StrictMode>,
)
