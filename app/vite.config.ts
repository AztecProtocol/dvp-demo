import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

import { actorFrontend } from '../runner/actors/frontend.mjs'

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    {
      name: 'dvp-actor-api',
      configureServer(server) {
        if (mode === 'actors') {
          const keys = JSON.parse(process.env.DVP_PAGE_KEYS ?? '{}')
          server.middlewares.use('/api/live', actorFrontend(keys))
        }
      },
    },
  ],
  server: {
    fs: { strict: true, allow: [import.meta.dirname] },
  },
  test: {
    environment: 'jsdom',
    css: true,
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
  },
}))
