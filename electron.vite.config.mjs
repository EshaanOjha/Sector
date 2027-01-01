import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

// Everything is bundled, so the packaged app ships without node_modules.
// The dev server needs inline scripts and a websocket; the built page does not.
const strictPolicy = {
  name: 'strict-csp',
  apply: 'build',
  transformIndexHtml: (html) =>
    html.replace("script-src 'self' 'unsafe-inline'", "script-src 'self'").replace("connect-src 'self' ws:", "connect-src 'none'")
}

export default defineConfig({
  main: { build: { externalizeDeps: false } },
  preload: { build: { externalizeDeps: false } },
  renderer: { plugins: [react(), strictPolicy] }
})
