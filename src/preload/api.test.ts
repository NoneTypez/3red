import { describe, expect, it, vi } from 'vitest'
import { IPC } from '../shared/ipc'
import { createThreeRedApi } from './api'

type Listener = (event: unknown, payload: unknown) => void

function fakeIpcRenderer() {
  const listeners = new Map<string, Set<Listener>>()
  const ipc = {
    invoke: vi.fn(async () => undefined),
    on: vi.fn((channel: string, listener: Listener) => {
      if (!listeners.has(channel)) listeners.set(channel, new Set())
      listeners.get(channel)?.add(listener)
      return ipc
    }),
    removeListener: vi.fn((channel: string, listener: Listener) => {
      listeners.get(channel)?.delete(listener)
      return ipc
    })
  }
  const emit = (channel: string, payload: unknown) => {
    for (const listener of listeners.get(channel) ?? []) listener({}, payload)
  }
  return { ipc, emit, listeners }
}

function setup() {
  const fake = fakeIpcRenderer()
  const onInvalid = vi.fn()
  const api = createThreeRedApi(fake.ipc as never, onInvalid)
  return { ...fake, api, onInvalid }
}

describe('createThreeRedApi', () => {
  it('sends a valid prompt over the send-prompt channel', async () => {
    const { api, ipc } = setup()
    await api.sendPrompt('add a cube')
    expect(ipc.invoke).toHaveBeenCalledWith(IPC.sendPrompt, { text: 'add a cube' })
  })

  it('rejects an empty prompt without calling main', async () => {
    const { api, ipc } = setup()
    await expect(api.sendPrompt('  ')).rejects.toThrow()
    expect(ipc.invoke).not.toHaveBeenCalled()
  })

  it('asks main to stop with no payload', async () => {
    const { api, ipc } = setup()
    await api.stop()
    expect(ipc.invoke).toHaveBeenCalledWith(IPC.stop)
  })

  it('asks main for a new chat with no payload', async () => {
    const { api, ipc } = setup()
    await api.newConversation()
    expect(ipc.invoke).toHaveBeenCalledWith(IPC.newConversation)
  })

  it('opens a conversation by a valid id and rejects any other id without calling main', async () => {
    const { api, ipc } = setup()
    await api.openConversation('0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f')
    expect(ipc.invoke).toHaveBeenCalledWith(IPC.openConversation, {
      id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f'
    })
    ipc.invoke.mockClear()
    await expect(api.openConversation('../escape')).rejects.toThrow()
    expect(ipc.invoke).not.toHaveBeenCalled()
  })

  it('delivers valid agent events and drops invalid ones', () => {
    const { api, emit, onInvalid } = setup()
    const listener = vi.fn()
    api.onAgentEvent(listener)

    emit(IPC.agentEvent, { type: 'status', status: 'running' })
    emit(IPC.agentEvent, { type: 'status', status: 'flying' })

    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener).toHaveBeenCalledWith({ type: 'status', status: 'running' })
    expect(onInvalid).toHaveBeenCalledWith({ type: 'status', status: 'flying' })
  })

  it('passes only the event, never the raw IPC event object', () => {
    const { api, emit } = setup()
    const listener = vi.fn()
    api.onAgentEvent(listener)
    emit(IPC.agentEvent, { type: 'text', text: 'hi' })
    expect(listener.mock.calls[0]).toHaveLength(1)
  })

  it('unsubscribes', () => {
    const { api, emit, listeners } = setup()
    const listener = vi.fn()
    const off = api.onAgentEvent(listener)
    off()
    emit(IPC.agentEvent, { type: 'text', text: 'hi' })
    expect(listener).not.toHaveBeenCalled()
    expect(listeners.get(IPC.agentEvent)?.size).toBe(0)
  })
})
