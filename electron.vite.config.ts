import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'
import type { Plugin } from 'vite'

// The dev server injects an inline React Fast Refresh preamble, which the strict CSP in
// index.html blocks; its reconnect poller runs in a blob: worker. Allow both on the dev server
// only; the build keeps the strict CSP.
const devServerCsp: Plugin = {
  name: '3red:dev-csp',
  apply: 'serve',
  transformIndexHtml: (html) =>
    html.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'; worker-src 'self' blob:")
}

export default defineConfig({
  main: {},
  // A sandboxed preload cannot load ES modules or node_modules: build one self-contained CJS file.
  preload: {
    build: {
      externalizeDeps: false,
      rolldownOptions: { output: { format: 'cjs', entryFileNames: '[name].cjs' } }
    }
  },
  renderer: {
    plugins: [react(), tailwindcss(), devServerCsp]
  }
})
