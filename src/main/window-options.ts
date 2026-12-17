import type { BrowserWindowConstructorOptions } from 'electron'

/** Options for the main window; a pure function so tests run without Electron. */
export function mainWindowOptions(): BrowserWindowConstructorOptions {
  return {
    title: '3red',
    width: 1280,
    height: 800,
    show: false,
    // Security baseline (task 0.7): the renderer gets no Node access.
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true
    }
  }
}
