import { isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { KitArtSource, localThemeBackend, parseThemeId, resetToDefaultsOnce, ThemeProvider } from '@towerdive/ui'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { DesktopAccountProvider } from './auth.tsx'
import { reportError } from './instrument.ts'
import { LcuProvider } from './lcu.tsx'
import { OverlayApp } from './overlay.tsx'
import { loadKitArt } from './routes.tsx'
import './styles.css'
import { TrayApp } from './tray.tsx'
import { clearStaleLaunchUpdate, runLaunchUpdateCheck } from './updater.ts'

// The tray menu's window (src-tauri/src/tray.rs) and the in-game overlay (src-tauri/src/live.rs) load this same page.
const label = isTauri() ? getCurrentWindow().label : null
// Outside Tauri, `?tray` previews the tray menu.
const isTray = label === 'tray' || (!isTauri() && new URLSearchParams(window.location.search).has('tray'))
// Outside Tauri, `?overlay=up|ult|lvl3|off` previews the badge (overlay.tsx).
const isOverlay = label === 'overlay' || (!isTauri() && new URLSearchParams(window.location.search).has('overlay'))

// Before any setting is read: first launch (install or the update that bumps DEFAULTS_VERSION) writes the defaults.
resetToDefaultsOnce()

// Clear any leftover downloading/checking snapshot from before a restart (e.g. right after an update installs).
if (isTauri() && !isTray && !isOverlay) {
  clearStaleLaunchUpdate()
}

// Fresh launch → apply any update silently (passive NSIS installer restarts the app); a failed check keeps this version.
if (!import.meta.env.DEV && !isTray && !isOverlay) {
  runLaunchUpdateCheck()
}

const root = document.getElementById('root')
if (!root) throw new Error('#root missing from index.html')
createRoot(root, { onUncaughtError: reportError, onCaughtError: reportError, onRecoverableError: reportError }).render(
  <StrictMode>
    <ThemeProvider initial={parseThemeId(localThemeBackend.load())} backend={localThemeBackend}>
      {isOverlay ? (
        <OverlayApp />
      ) : isTray ? (
        <TrayApp />
      ) : (
        <LcuProvider>
          <DesktopAccountProvider>
            <KitArtSource value={loadKitArt}>
              <App />
            </KitArtSource>
          </DesktopAccountProvider>
        </LcuProvider>
      )}
    </ThemeProvider>
  </StrictMode>,
)
