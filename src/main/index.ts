import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { query } from '@anthropic-ai/claude-agent-sdk'
import { app, BrowserWindow, dialog, ipcMain, Notification } from 'electron'
import { type AgentEvent, busy } from '../shared/ipc'
import { claudeExecutable } from './agent/executable'
import { agentOptions } from './agent/options'
import { createQuestions } from './agent/questions'
import { createAgentRunner } from './agent/run'
import { createSceneTools } from './agent/scene-tools'
import { streamingRun } from './agent/stream'
import { createConversationControls } from './conversations/controls'
import { createConversationSession } from './conversations/session'
import { createConversationStore } from './conversations/store'
import {
  exportPathOverride,
  shouldOpenDevTools,
  shouldShowWindow,
  userDataOverride
} from './dev-flags'
import { exportToChat, saveExport } from './export'
import { broadcastAgentEvent, registerAgentIpc, sendViewRequest, syncAgentState } from './ipc'
import { createLimitStore } from './limit'
import { guardNavigation } from './navigation'
import { createNotifier } from './notify'
import { formatPrompt, hasPromptSkill } from './prompt/format'
import { createPromptGate } from './prompt/gate'
import { createViewRequests } from './view-requests'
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

app.whenReady().then(async () => {
  // The open conversation owns the scene: it outlives runs and is saved with the conversation.
  const store = createConversationStore(app.getPath('userData'))
  const session = createConversationSession({
    store,
    newId: randomUUID,
    now: () => new Date(),
    onConversation: (conversation) => {
      broadcast({
        type: 'conversation',
        id: conversation.id,
        messages: conversation.messages,
        log: session.log()
      })
      broadcast({ type: 'scene', scene: conversation.scene })
    },
    onList: (list) => broadcast({ type: 'conversations', list }),
    onSaveError: (error) => {
      console.error('3red: could not save the conversation', error)
      broadcast({
        type: 'error',
        message: `Could not save the conversation: ${error instanceof Error ? error.message : String(error)}`
      })
    }
  })
  // The window opens even when the saved conversations cannot be read; it shows why once loaded.
  let startError: string | null = null
  try {
    await session.start()
  } catch (error) {
    console.error('3red: could not read the saved conversations', error)
    startError = `Could not read the saved conversations: ${error instanceof Error ? error.message : String(error)}`
  }

  // The limit meter (5.5) shows the last known limit from the start, before any run sends a new one.
  const limits = createLimitStore(app.getPath('userData'))
  let lastLimit = await limits.load()

  // render_view (4.6): the window renders snapshots on request; one broker for all runs.
  const views = createViewRequests({
    send: (request) => sendViewRequest(BrowserWindow.getAllWindows(), appUrl, request)
  })

  const executable = claudeExecutable(app.isPackaged)

  // The in-process MCP server is built per run, because an MCP server instance cannot connect to
  // a second transport while the first one is open.
  const runner = createAgentRunner({
    start: (prompt, image) => {
      const tools = createSceneTools({
        initial: session.current().scene,
        reference: image !== undefined,
        snapshot: (angle, document) => views.render(angle, document),
        emit: (event) => {
          controls.record(event)
          broadcast(event)
        }
      })
      const options = agentOptions({ sceneServer: tools.server, ask: questions.ask, executable })
      return streamingRun(prompt, (input) => query({ prompt: input, options }), image)
    },
    emit: (event) => {
      controls.record(event)
      broadcast(event)
      if (event.type === 'limit') {
        lastLimit = event
        limits.save(event).catch((error) => console.error('3red: could not save the limit', error))
      }
    }
  })
  // The agent's questions (5.4) report through the runner, so its status() knows about `waiting`.
  const questions = createQuestions({ emit: (event) => runner.emit(event) })
  // The prompt card (6.2) also reports through the runner: `formatting` and `confirm` are statuses.
  const prompts = createPromptGate({
    // byte-prompt's questions (6.3) use the agent's question card and go back to `formatting`.
    format: (raw, signal) =>
      formatPrompt(raw, {
        root: app.getPath('userData'),
        executable,
        signal,
        ask: (asked, askSignal) => questions.ask(asked, askSignal, 'formatting')
      }),
    // The run reports itself through events; the confirm returns as soon as it starts.
    run: (text, image) => {
      controls.promptConfirmed(text)
      void runner.run(text, image)
    },
    emit: (event) => runner.emit(event)
  })
  const controls = createConversationControls({
    session,
    isRunning: () => busy(runner.status()),
    // Without the byte-prompt skill (not bundled) a request runs as typed, with no prompt card (ADR-013).
    run: (raw, image) =>
      hasPromptSkill() ? prompts.submit(raw, image) : void runner.run(raw, image),
    now: Date.now
  })
  registerAgentIpc(
    ipcMain,
    {
      sendPrompt: controls.sendPrompt,
      stop: () => {
        // First: a question may belong to the formatting (6.3) as well as to the run.
        questions.cancel()
        if (prompts.cancel()) return
        return runner.stop()
      },
      newConversation: controls.newConversation,
      openConversation: controls.openConversation,
      deleteConversation: controls.deleteConversation,
      answer: questions.answer,
      confirmPrompt: prompts.confirm,
      loadImage: (file) => store.loadImage(session.current().id, file),
      notify: createNotifier({
        window: () => BrowserWindow.getAllWindows()[0],
        shown: shouldShowWindow({
          isPackaged: app.isPackaged,
          hideFlag: process.env.THREERED_HIDE_WINDOW
        }),
        create: (options) => new Notification(options),
        activate: () => app.focus({ steal: true })
      }),
      rollback: (toolUseId) => {
        const scene = controls.rollback(toolUseId)
        broadcast({ type: 'rollback', toolUseId })
        broadcast({ type: 'scene', scene })
      },
      exportScene: (format, bytes) =>
        exportToChat(format, bytes, {
          current: session.current,
          addLog: session.addLog,
          broadcast,
          save: (title) =>
            saveExport(bytes, title, format, async (defaultName) => {
              const override = exportPathOverride({
                isPackaged: app.isPackaged,
                path: process.env.THREERED_EXPORT_PATH
              })
              if (override) return override
              const options = {
                defaultPath: defaultName,
                filters: [
                  { name: { glb: 'glTF', obj: 'OBJ', stl: 'STL' }[format], extensions: [format] }
                ]
              }
              const window = BrowserWindow.getFocusedWindow()
              const result = await (window
                ? dialog.showSaveDialog(window, options)
                : dialog.showSaveDialog(options))
              return result.canceled ? undefined : result.filePath
            })
        })
    },
    appUrl,
    views.reply
  )
  const syncWindow = (window: BrowserWindow) => {
    const conversation = session.current()
    // byte-prompt's question (6.3): `formatting` before `waiting`, so the window starts no run on it.
    if (questions.resume() === 'formatting')
      broadcastAgentEvent([window], appUrl, { type: 'status', status: 'formatting' })
    syncAgentState(window, appUrl, { scene: conversation.scene, status: runner.status() })
    if (lastLimit) broadcastAgentEvent([window], appUrl, lastLimit)
    const question = questions.pending()
    if (question) broadcastAgentEvent([window], appUrl, question)
    const card = prompts.pending()
    if (card) broadcastAgentEvent([window], appUrl, card)
    broadcastAgentEvent([window], appUrl, {
      type: 'conversation',
      id: conversation.id,
      messages: conversation.messages,
      log: controls.log()
    })
    broadcastAgentEvent([window], appUrl, { type: 'conversations', list: session.list() })
    if (startError !== null) {
      broadcastAgentEvent([window], appUrl, { type: 'error', message: startError })
      startError = null
    }
  }
  createWindow(syncWindow)
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow(syncWindow)
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
