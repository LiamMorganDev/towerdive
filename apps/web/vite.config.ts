import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  // tanstackStart must come before react(); nitro builds the Node server at .output/server/index.mjs.
  plugins: [
    tailwindcss(),
    tanstackStart(),
    nitro({ plugins: ['./src/server/instrument.ts'] }),
    react(),
    babel({ presets: [reactCompilerPreset()] }),
  ],
})
