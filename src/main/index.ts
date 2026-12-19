import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { query } from '@anthropic-ai/claude-agent-sdk'
import { app, BrowserWindow, ipcMain } from 'electron'
import type { AgentEvent } from '../shared/ipc'
import { emptyScene } from '../shared/scene'
import { createSceneTools } from './agent/add-box'
import { agentOptions } from './agent/options'
import { createAgentRunner } from './agent/run'
import { streamingRun } from './agent/stream'
import { shouldOpenDevTools, shouldShowWindow, userDataOverride } from './dev-flags'
import { broadcastAgentEvent, registerAgentIpc, syncAgentState } from './ipc'
import { guardNavigation } from './navigation'
import { mainWindowOptions } from './window-options'

// Must run before the app is ready, while Chromium has not opened its storage yet.
const userData = userDataOverride({
  isPackaged: app.isPackaged,
  dir: process.env.THREERED_USER_DATA
})
if (userData) app.setPath('userData', userData)

// electron-vite sets ELECTRON_RENDERER_URL to the dev server in `npm run dev`. The same URL is
// loaded into the window and trusted as the only IPC sender.
const devUrl = process.env.ELECTRON_RENDERER_URL
const appUrl =
  !app.isPackaged && devUrl
    ? devUrl
    : pathToFileURL(join(import.meta.dirname, '../renderer/index.html')).href

function broadcast(event: AgentEvent): void {
  broadcastAgentEvent(BrowserWindow.getAllWindows(), appUrl, event)
}

/** `onLoad` runs after every page load, including reloads, to bring the window up to date. */
function createWindow(onLoad: (window: BrowserWindow) => void): void {
  const window = new BrowserWindow(
    mainWindowOptions(join(import.meta.dirname, '../preload/index.cjs'))
  )

  window.once('ready-to-show', () => {
    if (
      shouldShowWindow({ isPackaged: app.isPackaged, hideFlag: process.env.THREERED_HIDE_WINDOW })
    ) {
      window.show()
    }
    if (
      shouldOpenDevTools({
        isPackaged: app.isPackaged,
        flag: import.meta.env.MAIN_VITE_OPEN_DEVTOOLS
      })
    ) {
      window.webContents.openDevTools({ mode: 'detach' })
    }
  })

  guardNavigation(window.webContents, appUrl)
  window.webContents.on('did-finish-load', () => onLoad(window))
  void window.loadURL(appUrl)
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
      const options = agentOptions({ sceneServer: tools.server })
      return streamingRun(prompt, (input) => query({ prompt: input, options }))
    },
    emit: broadcast
  })
  registerAgentIpc(
    ipcMain,
    {
      // The run reports itself through events; the invoke returns as soon as it starts.
      sendPrompt(text) {
        void runner.run(text)
      },
      stop() {
        return runner.stop()
      }
    },
    appUrl
  )
  const syncWindow = (window: BrowserWindow) =>
    syncAgentState(window, appUrl, { scene, status: runner.status() })
  createWindow(syncWindow)
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow(syncWindow)
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
