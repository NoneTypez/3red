import { join } from 'node:path'
import { app, BrowserWindow, ipcMain } from 'electron'
import { shouldOpenDevTools } from './dev-flags'
import { registerAgentIpc, sendAgentEvent } from './ipc'
import { mainWindowOptions } from './window-options'

function createWindow(): void {
  const window = new BrowserWindow(
    mainWindowOptions(join(import.meta.dirname, '../preload/index.cjs'))
  )

  window.once('ready-to-show', () => {
    window.show()
    if (
      shouldOpenDevTools({
        isPackaged: app.isPackaged,
        flag: import.meta.env.MAIN_VITE_OPEN_DEVTOOLS
      })
    ) {
      window.webContents.openDevTools({ mode: 'detach' })
    }
  })

  // electron-vite sets ELECTRON_RENDERER_URL to the dev server in `npm run dev`.
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (!app.isPackaged && devUrl) {
    void window.loadURL(devUrl)
  } else {
    void window.loadFile(join(import.meta.dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  registerAgentIpc(ipcMain, {
    // Placeholder until task 1.7 connects the real agent.
    sendPrompt() {
      for (const window of BrowserWindow.getAllWindows()) {
        sendAgentEvent(window.webContents, {
          type: 'error',
          message: 'The agent is not connected yet.'
        })
      }
    },
    stop() {}
  })
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
