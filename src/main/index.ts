import { join } from 'node:path'
import { query } from '@anthropic-ai/claude-agent-sdk'
import { app, BrowserWindow, ipcMain } from 'electron'
import type { AgentEvent } from '../shared/ipc'
import { emptyScene } from '../shared/scene'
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
  // The scene document outlives runs; the in-process MCP server is built per run, because an
  // MCP server instance cannot connect to a second transport while the first one is open.
  let scene = emptyScene
  const runner = createAgentRunner({
    start: (prompt) => {
      const tools = createSceneTools({
        initial: scene,
        emit: (event) => {
          if (event.type === 'scene') scene = event.scene
          broadcast(event)
        }
      })
      return query({ prompt, options: agentOptions({ sceneServer: tools.server }) })
    },
    emit: broadcast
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
