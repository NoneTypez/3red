import type { IpcMain, IpcMainInvokeEvent, WebContents } from 'electron'
import { z } from 'zod'
import { type AgentEvent, agentEventSchema, IPC, promptSchema } from '../shared/ipc'

/** What the IPC layer asks of the agent; the real agent is wired in task 1.7. */
export interface AgentControls {
  sendPrompt(text: string): Promise<void> | void
  stop(): Promise<void> | void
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

/**
 * True when the frame is the top-level app page loaded from `appUrl`: same protocol, host and
 * page path (`/` and `/index.html` are the same page). Query and hash are ignored.
 */
export function isAppFrame(frame: SenderFrame | null, appUrl: string): boolean {
  if (!frame || frame.parent !== null) return false
  if (!URL.canParse(frame.url)) return false
  const actual = new URL(frame.url)
  const expected = new URL(appUrl)
  return (
    actual.protocol === expected.protocol &&
    actual.host === expected.host &&
    pagePath(actual) === pagePath(expected)
  )
}

/**
 * Registers the renderer → main channels. Invokes from any frame but the top-level app page
 * at `appUrl`, and invalid payloads, are rejected and never reach the agent.
 */
export function registerAgentIpc(
  ipcMain: Pick<IpcMain, 'handle'>,
  agent: AgentControls,
  appUrl: string
): void {
  const checkSender = (event: Pick<IpcMainInvokeEvent, 'senderFrame'>) => {
    if (!isAppFrame(event.senderFrame, appUrl)) throw new Error('Untrusted IPC sender')
  }
  ipcMain.handle(IPC.sendPrompt, async (event, payload: unknown) => {
    checkSender(event)
    const { text } = promptSchema.parse(payload)
    await agent.sendPrompt(text)
  })
  ipcMain.handle(IPC.stop, async (event, payload: unknown) => {
    checkSender(event)
    z.undefined().parse(payload)
    await agent.stop()
  })
}

/** Sends one agent event to the renderer; an invalid event throws and is not sent. */
export function sendAgentEvent(target: Pick<WebContents, 'send'>, event: AgentEvent): void {
  target.send(IPC.agentEvent, agentEventSchema.parse(event))
}
