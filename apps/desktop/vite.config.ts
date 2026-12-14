import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import { BOOT_CSS, BOOT_HTML } from '@towerdive/ui/boot'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// Boot screen painted before the bundle loads; markHydrated (or the tray) fades it out.
const boot: Plugin = {
  name: 'towerdive-boot',
  transformIndexHtml: () => [
    { tag: 'style', children: BOOT_CSS, injectTo: 'head' },
    { tag: 'div', attrs: { id: 'td-boot' }, children: BOOT_HTML, injectTo: 'body-prepend' },
  ],
}

// Tauri serves the dev server on a fixed port and loads dist/ in production builds.
export default defineConfig({
  plugins: [boot, tailwindcss(), react(), babel({ presets: [reactCompilerPreset()] })],
  // VITE_API_URL lives in the repo-root .env.
  envDir: '../..',
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  build: { target: 'es2024' },
})
