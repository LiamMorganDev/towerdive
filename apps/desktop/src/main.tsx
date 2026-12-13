import { isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { localThemeBackend, parseThemeId, ThemeProvider } from '@towerdive/ui'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { DesktopAccountProvider } from './auth.tsx'
import { LcuProvider } from './lcu.tsx'
import './styles.css'
import { TrayApp } from './tray.tsx'
import { clearStaleLaunchUpdate, runLaunchUpdateCheck } from './updater.ts'

// The tray menu's window (src-tauri/src/tray.rs) loads this same page.
const isTray = isTauri() && getCurrentWindow().label === 'tray'

// Clear any leftover downloading/checking snapshot from before a restart (e.g. right after an update installs).
if (isTauri() && !isTray) {
  clearStaleLaunchUpdate()
}

// Fresh launch → apply any update silently (passive NSIS installer restarts the app); a failed check keeps this version.
if (!import.meta.env.DEV && !isTray) {
  runLaunchUpdateCheck()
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
