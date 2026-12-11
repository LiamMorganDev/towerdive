import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Tauri serves the dev server on a fixed port and loads dist/ in production builds.
export default defineConfig({
  plugins: [tailwindcss(), react(), babel({ presets: [reactCompilerPreset()] })],
  // VITE_API_URL lives in the repo-root .env.
  envDir: '../..',
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  build: { target: 'es2024' },
})
