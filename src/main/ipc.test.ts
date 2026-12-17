import type { IpcMain } from 'electron'
import { describe, expect, it, vi } from 'vitest'
import { IPC } from '../shared/ipc'
import { registerAgentIpc, sendAgentEvent } from './ipc'

type Handler = (event: unknown, payload?: unknown) => Promise<unknown>

function fakeIpcMain() {
  const handlers = new Map<string, Handler>()
  const ipcMain: Pick<IpcMain, 'handle'> = {
    handle: (channel, listener) => {
      handlers.set(channel, listener as unknown as Handler)
    }
  }
  return { handlers, ipcMain }
}

function setup() {
  const { handlers, ipcMain } = fakeIpcMain()
  const agent = { sendPrompt: vi.fn(), stop: vi.fn() }
  registerAgentIpc(ipcMain, agent)
  const call = (channel: string, payload?: unknown) => {
    const handler = handlers.get(channel)
    if (!handler) throw new Error(`No handler for ${channel}`)
    return handler({}, payload)
  }
  return { agent, call }
}

describe('registerAgentIpc', () => {
  it('passes a valid prompt to the agent', async () => {
    const { agent, call } = setup()
    await call(IPC.sendPrompt, { text: 'add a cube' })
    expect(agent.sendPrompt).toHaveBeenCalledWith('add a cube')
  })

  it('rejects an invalid prompt before it reaches the agent', async () => {
    const { agent, call } = setup()
    await expect(call(IPC.sendPrompt, { text: '' })).rejects.toThrow()
    await expect(call(IPC.sendPrompt, { prompt: 'add a cube' })).rejects.toThrow()
    expect(agent.sendPrompt).not.toHaveBeenCalled()
  })

  it('stops the agent and accepts no payload', async () => {
    const { agent, call } = setup()
    await call(IPC.stop)
    expect(agent.stop).toHaveBeenCalledOnce()
    await expect(call(IPC.stop, { force: true })).rejects.toThrow()
    expect(agent.stop).toHaveBeenCalledOnce()
  })
})

describe('sendAgentEvent', () => {
  it('sends a valid event on the agent event channel', () => {
    const target = { send: vi.fn() }
    sendAgentEvent(target, { type: 'status', status: 'done' })
    expect(target.send).toHaveBeenCalledWith(IPC.agentEvent, { type: 'status', status: 'done' })
  })

  it('rejects an invalid event and sends nothing', () => {
    const target = { send: vi.fn() }
    const invalid = { type: 'status', status: 'flying' } as never
    expect(() => sendAgentEvent(target, invalid)).toThrow()
    expect(target.send).not.toHaveBeenCalled()
  })
})
