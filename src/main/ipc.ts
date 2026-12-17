import type { IpcMain, WebContents } from 'electron'
import { z } from 'zod'
import { type AgentEvent, agentEventSchema, IPC, promptSchema } from '../shared/ipc'

/** What the IPC layer asks of the agent; the real agent is wired in task 1.7. */
export interface AgentControls {
  sendPrompt(text: string): Promise<void> | void
  stop(): Promise<void> | void
}

/** Registers the renderer → main channels. Invalid payloads reject the invoke and never reach the agent. */
export function registerAgentIpc(ipcMain: Pick<IpcMain, 'handle'>, agent: AgentControls): void {
  ipcMain.handle(IPC.sendPrompt, async (_event, payload: unknown) => {
    const { text } = promptSchema.parse(payload)
    await agent.sendPrompt(text)
  })
  ipcMain.handle(IPC.stop, async (_event, payload: unknown) => {
    z.undefined().parse(payload)
    await agent.stop()
  })
}

/** Sends one agent event to the renderer; an invalid event throws and is not sent. */
export function sendAgentEvent(target: Pick<WebContents, 'send'>, event: AgentEvent): void {
  target.send(IPC.agentEvent, agentEventSchema.parse(event))
}
