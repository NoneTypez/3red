import { describe, expect, it, vi } from 'vitest'
import { IPC } from '../shared/ipc'
import { createThreeRedApi } from './api'

type Listener = (event: unknown, payload: unknown) => void

function fakeIpcRenderer() {
  const listeners = new Map<string, Set<Listener>>()
  const ipc = {
    invoke: vi.fn(async (): Promise<unknown> => undefined),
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

  it('sends an attached image with the prompt and loads a stored one (8.1)', async () => {
    const { api, ipc } = setup()
    const image = {
      mediaType: 'image/png' as const,
      bytes: Uint8Array.from([0x89, 0x50, 0x4e, 0x47])
    }
    await api.sendPrompt('like this', image)
    expect(ipc.invoke).toHaveBeenCalledWith(IPC.sendPrompt, { text: 'like this', image })
    ipc.invoke.mockResolvedValueOnce(Uint8Array.from([7]))
    const file = '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f.7d9e2f10-3b4c-4a5d-8e6f-7a8b9c0d1e2f.png'
    expect(await api.loadImage(file)).toEqual(Uint8Array.from([7]))
    expect(ipc.invoke).toHaveBeenLastCalledWith(IPC.loadImage, { file })
    await expect(api.loadImage('x.png')).rejects.toThrow()
  })

  it('asks main to delete a conversation by a valid id (12.1)', async () => {
    const { api, ipc } = setup()
    await api.deleteConversation('0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f')
    expect(ipc.invoke).toHaveBeenLastCalledWith(IPC.deleteConversation, {
      id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f'
    })
    await expect(api.deleteConversation('../escape')).rejects.toThrow()
    expect(ipc.invoke).toHaveBeenCalledOnce()
  })

  it('asks main for a notification (12.2)', async () => {
    const { api, ipc } = setup()
    await api.notify('The agent asks', 'What kind of lock?')
    expect(ipc.invoke).toHaveBeenLastCalledWith(IPC.notify, {
      title: 'The agent asks',
      body: 'What kind of lock?'
    })
    await expect(api.notify('', 'x')).rejects.toThrow()
    expect(ipc.invoke).toHaveBeenCalledOnce()
  })

  it('asks main to roll back to a step by its tool_use id (10.2)', async () => {
    const { api, ipc } = setup()
    await api.rollback('toolu_a')
    expect(ipc.invoke).toHaveBeenLastCalledWith(IPC.rollback, { toolUseId: 'toolu_a' })
    await expect(api.rollback('')).rejects.toThrow()
    expect(ipc.invoke).toHaveBeenCalledOnce()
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

  it('sends an answer to the agent question and rejects an empty one without calling main (5.4)', async () => {
    const { api, ipc } = setup()
    const id = '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f'
    await api.answer(id, ['Padlock'])
    expect(ipc.invoke).toHaveBeenCalledWith(IPC.answer, { id, answers: ['Padlock'] })
    ipc.invoke.mockClear()
    await expect(api.answer(id, [''])).rejects.toThrow()
    expect(ipc.invoke).not.toHaveBeenCalled()
  })

  it('sends the confirmed prompt and rejects an empty one without calling main (6.2)', async () => {
    const { api, ipc } = setup()
    const id = '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f'
    await api.confirmPrompt(id, '## Goal')
    expect(ipc.invoke).toHaveBeenCalledWith(IPC.confirmPrompt, { id, text: '## Goal' })
    ipc.invoke.mockClear()
    await expect(api.confirmPrompt(id, ' ')).rejects.toThrow()
    expect(ipc.invoke).not.toHaveBeenCalled()
  })

  it('sends export bytes and returns the saved name; rejects other bytes without calling main (7.1, 9.1)', async () => {
    const { api, ipc } = setup()
    const bytes = new TextEncoder().encode('glTF....')
    ipc.invoke.mockResolvedValueOnce('Chest.glb')
    await expect(api.exportScene('glb', bytes)).resolves.toBe('Chest.glb')
    expect(ipc.invoke).toHaveBeenCalledWith(IPC.exportScene, { format: 'glb', bytes })
    ipc.invoke.mockClear()
    await expect(api.exportScene('glb', new Uint8Array(8))).rejects.toThrow()
    await expect(api.exportScene('obj', bytes)).rejects.toThrow()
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

  describe('onRenderRequest', () => {
    const request = {
      requestId: '9d0c2b1a-4e5f-4a6b-8c7d-0e1f2a3b4c5d',
      angle: 'front',
      document: { objects: [] }
    }
    const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

    it('renders a valid request and sends the png back', async () => {
      const fake = setup()
      const { api } = fake
      const render = vi.fn(async () => 'iVBORw0KGgo=')
      api.onRenderRequest(render)
      fake.emit(IPC.viewRender, request)
      await flush()
      expect(render).toHaveBeenCalledWith(request)
      expect(fake.ipc.invoke).toHaveBeenCalledWith(IPC.viewRendered, {
        requestId: request.requestId,
        png: 'iVBORw0KGgo='
      })
    })

    it('sends a failed render back as a short error', async () => {
      const fake = setup()
      const { api } = fake
      api.onRenderRequest(async () => {
        throw new Error('x'.repeat(600))
      })
      fake.emit(IPC.viewRender, request)
      await flush()
      expect(fake.ipc.invoke).toHaveBeenCalledWith(IPC.viewRendered, {
        requestId: request.requestId,
        error: 'x'.repeat(500)
      })
    })

    it('drops an invalid request: no render, no reply', async () => {
      const fake = setup()
      const { api } = fake
      const render = vi.fn(async () => 'png')
      api.onRenderRequest(render)
      fake.emit(IPC.viewRender, { ...request, angle: 'isometric' })
      await flush()
      expect(render).not.toHaveBeenCalled()
      expect(fake.ipc.invoke).not.toHaveBeenCalled()
    })

    it('stops answering after unsubscribe', async () => {
      const fake = setup()
      const { api } = fake
      const render = vi.fn(async () => 'png')
      api.onRenderRequest(render)()
      fake.emit(IPC.viewRender, request)
      await flush()
      expect(render).not.toHaveBeenCalled()
    })
  })
})
