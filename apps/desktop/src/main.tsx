import { isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { check } from '@tauri-apps/plugin-updater'
import { localThemeBackend, parseThemeId, ThemeProvider } from '@towerdive/ui'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { DesktopAccountProvider } from './auth.tsx'
import { LcuProvider } from './lcu.tsx'
import './styles.css'
import { TrayApp } from './tray.tsx'

// The tray menu's window (src-tauri/src/tray.rs) loads this same page.
const isTray = isTauri() && getCurrentWindow().label === 'tray'

// Fresh launch → apply any update silently (passive NSIS installer restarts the app); a failed check keeps this version.
if (!import.meta.env.DEV && !isTray) {
  check()
    .then((update) => update?.downloadAndInstall())
    .catch((err: unknown) => console.warn('update check failed', err))
}

const root = document.getElementById('root')
if (!root) throw new Error('#root missing from index.html')
createRoot(root).render(
  <StrictMode>
    <ThemeProvider initial={parseThemeId(localThemeBackend.load())} backend={localThemeBackend}>
      {isTray ? (
        <TrayApp />
      ) : (
        <LcuProvider>
          <DesktopAccountProvider>
            <App />
          </DesktopAccountProvider>
        </LcuProvider>
      )}
    </ThemeProvider>
  </StrictMode>,
)
