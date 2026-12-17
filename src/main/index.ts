import { join } from 'node:path'
import { query } from '@anthropic-ai/claude-agent-sdk'
import { app, BrowserWindow, ipcMain } from 'electron'
import type { AgentEvent } from '../shared/ipc'
import { createSceneTools } from './agent/add-box'
import { agentOptions } from './agent/options'
import { createAgentRunner } from './agent/run'
import { shouldOpenDevTools } from './dev-flags'
import { registerAgentIpc, sendAgentEvent } from './ipc'
import { mainWindowOptions } from './window-options'

function broadcast(event: AgentEvent): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) sendAgentEvent(window.webContents, event)
  }
}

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
  const scene = createSceneTools({ emit: broadcast })
  const runner = createAgentRunner({
    start: (prompt, options) => query({ prompt, options }),
    emit: broadcast,
    options: agentOptions({ sceneServer: scene.server })
  })
  registerAgentIpc(ipcMain, {
    // The run reports itself through events; the invoke returns as soon as it starts.
    sendPrompt(text) {
      void runner.run(text)
    },
    // Stop (interrupt) comes with task 1.8.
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
