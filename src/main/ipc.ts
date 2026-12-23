import type { IpcMain, IpcMainInvokeEvent, WebContents } from 'electron'
import { z } from 'zod'
import type { PromptImage } from '../shared/image'
import {
  type AgentEvent,
  type AgentStatus,
  agentEventSchema,
  type ExportFormat,
  exportSceneSchema,
  IPC,
  loadImageSchema,
  notifySchema,
  openConversationSchema,
  promptSchema,
  rollbackSchema,
  type ViewRenderRequest,
  viewRenderRequestSchema
} from '../shared/ipc'
import type { SceneDocument } from '../shared/scene'

/** What the IPC layer asks of the agent and the open conversation (tasks 1.7, 3.5). */
export interface AgentControls {
  sendPrompt(text: string, image?: PromptImage): Promise<void> | void
  stop(): Promise<void> | void
  newConversation(): Promise<void> | void
  openConversation(id: string): Promise<void> | void
  deleteConversation(id: string): Promise<void> | void
  /** The owner's answer to the agent's question (5.4), checked by the question broker. */
  answer(payload: unknown): void
  /** The prompt card's confirm (6.2), checked by the prompt gate. */
  confirmPrompt(payload: unknown): void
  /** Saves the scene's GLB bytes where the owner picks (7.1): the file's name, or null when cancelled. */
  exportScene(format: ExportFormat, bytes: Uint8Array): Promise<string | null>
  /** The bytes of a reference image stored in the open conversation (8.1). */
  loadImage(file: string): Promise<Uint8Array>
  /** Sets the open conversation's scene back to the one after the step of this call (10.2). */
  rollback(toolUseId: string): void
  /** A system notification that the agent waits (12.2). */
  notify(title: string, body: string): void
}

/** The parts of an Electron WebFrameMain the sender check reads. */
export interface SenderFrame {
  url: string
  parent: SenderFrame | null
}

/** The page path with a trailing `index.html` dropped, so `/` and `/index.html` match. */
function pagePath(url: URL): string {
  return url.pathname.replace(/\/index\.html$/, '/')
}

/** True when `url` is the app page loaded from `appUrl`: same protocol, host and page path. */
export function isAppUrl(url: string, appUrl: string): boolean {
  if (!URL.canParse(url)) return false
  const actual = new URL(url)
  const expected = new URL(appUrl)
  return (
    actual.protocol === expected.protocol &&
    actual.host === expected.host &&
    pagePath(actual) === pagePath(expected)
  )
}

/** True when the frame is the top-level frame showing the app page (see `isAppUrl`). */
export function isAppFrame(frame: SenderFrame | null, appUrl: string): boolean {
  return frame !== null && frame.parent === null && isAppUrl(frame.url, appUrl)
}

/**
 * Registers the renderer → main channels. Invokes from any frame but the top-level app page
 * at `appUrl`, and invalid payloads, are rejected and never reach the agent. A snapshot reply
 * (4.6) goes to `onViewRendered` unparsed: the request broker checks it against its own request.
 */
export function registerAgentIpc(
  ipcMain: Pick<IpcMain, 'handle'>,
  agent: AgentControls,
  appUrl: string,
  onViewRendered: (payload: unknown) => void = () => {}
): void {
  const checkSender = (event: Pick<IpcMainInvokeEvent, 'senderFrame'>) => {
    if (!isAppFrame(event.senderFrame, appUrl)) throw new Error('Untrusted IPC sender')
  }
  ipcMain.handle(IPC.sendPrompt, async (event, payload: unknown) => {
    checkSender(event)
    const { text, image } = promptSchema.parse(payload)
    await agent.sendPrompt(text, image)
  })
  ipcMain.handle(IPC.stop, async (event, payload: unknown) => {
    checkSender(event)
    z.undefined().parse(payload)
    await agent.stop()
  })
  ipcMain.handle(IPC.newConversation, async (event, payload: unknown) => {
    checkSender(event)
    z.undefined().parse(payload)
    await agent.newConversation()
  })
  ipcMain.handle(IPC.openConversation, async (event, payload: unknown) => {
    checkSender(event)
    const { id } = openConversationSchema.parse(payload)
    await agent.openConversation(id)
  })
  ipcMain.handle(IPC.deleteConversation, async (event, payload: unknown) => {
    checkSender(event)
    const { id } = openConversationSchema.parse(payload)
    await agent.deleteConversation(id)
  })
  ipcMain.handle(IPC.answer, async (event, payload: unknown) => {
    checkSender(event)
    agent.answer(payload)
  })
  ipcMain.handle(IPC.confirmPrompt, async (event, payload: unknown) => {
    checkSender(event)
    agent.confirmPrompt(payload)
  })
  ipcMain.handle(IPC.exportScene, async (event, payload: unknown) => {
    checkSender(event)
    const { format, bytes } = exportSceneSchema.parse(payload)
    return agent.exportScene(format, bytes)
  })
  ipcMain.handle(IPC.loadImage, async (event, payload: unknown) => {
    checkSender(event)
    const { file } = loadImageSchema.parse(payload)
    return agent.loadImage(file)
  })
  ipcMain.handle(IPC.rollback, async (event, payload: unknown) => {
    checkSender(event)
    const { toolUseId } = rollbackSchema.parse(payload)
    agent.rollback(toolUseId)
  })
  ipcMain.handle(IPC.notify, async (event, payload: unknown) => {
    checkSender(event)
    const { title, body } = notifySchema.parse(payload)
    agent.notify(title, body)
  })
  ipcMain.handle(IPC.viewRendered, async (event, payload: unknown) => {
    checkSender(event)
    onViewRendered(payload)
  })
}

/** Sends one agent event to the renderer; an invalid event throws and is not sent. */
export function sendAgentEvent(target: Pick<WebContents, 'send'>, event: AgentEvent): void {
  target.send(IPC.agentEvent, agentEventSchema.parse(event))
}

/** The parts of a BrowserWindow that `broadcastAgentEvent` uses. */
export interface AgentEventTarget {
  isDestroyed(): boolean
  webContents: Pick<WebContents, 'send'> & { mainFrame: SenderFrame }
}

/** Sends one agent event to every live window that shows the app page, and to no other page. */
export function broadcastAgentEvent(
  windows: readonly AgentEventTarget[],
  appUrl: string,
  event: AgentEvent
): void {
  for (const window of windows) {
    if (window.isDestroyed() || !showsAppPage(window, appUrl)) continue
    sendAgentEvent(window.webContents, event)
  }
}

/**
 * Sends a snapshot request to the first live window showing the app page (one snapshot, one
 * renderer); false when there is none. An invalid request throws and is not sent.
 */
export function sendViewRequest(
  windows: readonly AgentEventTarget[],
  appUrl: string,
  request: ViewRenderRequest
): boolean {
  const window = windows.find((w) => !w.isDestroyed() && showsAppPage(w, appUrl))
  if (!window) return false
  window.webContents.send(IPC.viewRender, viewRenderRequestSchema.parse(request))
  return true
}

/** Reading `mainFrame` throws once a crashed renderer's frame is disposed; such a window is skipped. */
function showsAppPage(window: AgentEventTarget, appUrl: string): boolean {
  try {
    return isAppFrame(window.webContents.mainFrame, appUrl)
  } catch {
    return false
  }
}

/**
 * Brings one window up to date with main (task 1.7d): a reloaded or new window starts from an
 * empty scene and `idle`, so it gets the current scene and run status.
 */
export function syncAgentState(
  window: AgentEventTarget,
  appUrl: string,
  state: { scene: SceneDocument; status: AgentStatus }
): void {
  broadcastAgentEvent([window], appUrl, { type: 'scene', scene: state.scene })
  broadcastAgentEvent([window], appUrl, { type: 'status', status: state.status })
}
