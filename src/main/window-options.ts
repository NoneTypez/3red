import type { BrowserWindowConstructorOptions } from 'electron'

/** Options for the main window; a pure function so tests run without Electron. */
export function mainWindowOptions(preloadPath: string): BrowserWindowConstructorOptions {
  return {
    title: '3red',
    // DESIGN.md layout: the visible screen of the target Mac, 232 + 520 + 760 px wide.
    width: 1512,
    height: 868,
    show: false,
    // Security baseline (task 0.7): the renderer gets no Node access.
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true
    }
  }
}
