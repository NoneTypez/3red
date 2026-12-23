import type { IpcMain } from 'electron'
import { describe, expect, it, vi } from 'vitest'
import { IPC } from '../shared/ipc'
import {
  broadcastAgentEvent,
  isAppFrame,
  isAppUrl,
  registerAgentIpc,
  sendAgentEvent,
  sendViewRequest,
  syncAgentState
} from './ipc'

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

const APP_URL = 'file:///app/out/renderer/index.html'
const appFrame = { url: APP_URL, parent: null }

function setup(senderFrame: unknown = appFrame) {
  const { handlers, ipcMain } = fakeIpcMain()
  const agent = {
    sendPrompt: vi.fn(),
    stop: vi.fn(),
    newConversation: vi.fn(),
    openConversation: vi.fn(),
    deleteConversation: vi.fn(),
    answer: vi.fn(),
    confirmPrompt: vi.fn(),
    exportScene: vi.fn(async () => 'Chest.glb'),
    loadImage: vi.fn(async () => Uint8Array.from([1])),
    rollback: vi.fn(),
    notify: vi.fn()
  }
  const onViewRendered = vi.fn()
  registerAgentIpc(ipcMain, agent, APP_URL, onViewRendered)
  const call = (channel: string, payload?: unknown) => {
    const handler = handlers.get(channel)
    if (!handler) throw new Error(`No handler for ${channel}`)
    return handler({ senderFrame }, payload)
  }
  return { agent, call, onViewRendered }
}

describe('registerAgentIpc', () => {
  it('passes a valid prompt to the agent', async () => {
    const { agent, call } = setup()
    await call(IPC.sendPrompt, { text: 'add a cube' })
    expect(agent.sendPrompt).toHaveBeenCalledWith('add a cube', undefined)
  })

  it('rejects an invalid prompt before it reaches the agent', async () => {
    const { agent, call } = setup()
    await expect(call(IPC.sendPrompt, { text: '' })).rejects.toThrow()
    await expect(call(IPC.sendPrompt, { prompt: 'add a cube' })).rejects.toThrow()
    expect(agent.sendPrompt).not.toHaveBeenCalled()
  })

  it('passes an attached image and refuses one that is not of its type (8.1)', async () => {
    const { agent, call } = setup()
    const image = { mediaType: 'image/png', bytes: Uint8Array.from([0x89, 0x50, 0x4e, 0x47]) }
    await call(IPC.sendPrompt, { text: 'like this', image })
    expect(agent.sendPrompt).toHaveBeenCalledWith('like this', image)
    await expect(
      call(IPC.sendPrompt, { text: 'x', image: { ...image, mediaType: 'image/gif' } })
    ).rejects.toThrow()
    expect(agent.sendPrompt).toHaveBeenCalledOnce()
  })

  it('loads a stored image by a valid file name only (8.1)', async () => {
    const { agent, call } = setup()
    const file = '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f.7d9e2f10-3b4c-4a5d-8e6f-7a8b9c0d1e2f.png'
    expect(await call(IPC.loadImage, { file })).toEqual(Uint8Array.from([1]))
    expect(agent.loadImage).toHaveBeenCalledWith(file)
    await expect(call(IPC.loadImage, { file: '../secret.png' })).rejects.toThrow()
    expect(agent.loadImage).toHaveBeenCalledOnce()
  })

  it('rolls back to a step named by a tool_use id only (10.2)', async () => {
    const { agent, call } = setup()
    await call(IPC.rollback, { toolUseId: 'toolu_1' })
    expect(agent.rollback).toHaveBeenCalledWith('toolu_1')
    await expect(call(IPC.rollback, { toolUseId: '' })).rejects.toThrow()
    await expect(call(IPC.rollback, { toolUseId: 'toolu_1', scene: {} })).rejects.toThrow()
    expect(agent.rollback).toHaveBeenCalledOnce()
  })

  it('passes a notification with a title and a body of at most 500 characters (12.2)', async () => {
    const { agent, call } = setup()
    await call(IPC.notify, { title: 'Prompt ready', body: 'Confirm it to start the run.' })
    expect(agent.notify).toHaveBeenCalledWith('Prompt ready', 'Confirm it to start the run.')
    await expect(call(IPC.notify, { title: '', body: '' })).rejects.toThrow()
    await expect(call(IPC.notify, { title: 'T', body: 'x'.repeat(501) })).rejects.toThrow()
    expect(agent.notify).toHaveBeenCalledOnce()
  })

  it('stops the agent and accepts no payload', async () => {
    const { agent, call } = setup()
    await call(IPC.stop)
    expect(agent.stop).toHaveBeenCalledOnce()
    await expect(call(IPC.stop, { force: true })).rejects.toThrow()
    expect(agent.stop).toHaveBeenCalledOnce()
  })

  it('starts a new chat and accepts no payload', async () => {
    const { agent, call } = setup()
    await call(IPC.newConversation)
    expect(agent.newConversation).toHaveBeenCalledOnce()
    await expect(call(IPC.newConversation, { id: 'x' })).rejects.toThrow()
    expect(agent.newConversation).toHaveBeenCalledOnce()
  })

  it('opens a conversation only by a valid id', async () => {
    const { agent, call } = setup()
    await call(IPC.openConversation, { id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f' })
    expect(agent.openConversation).toHaveBeenCalledWith('0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f')
    await expect(call(IPC.openConversation, { id: '../escape' })).rejects.toThrow()
    await expect(call(IPC.openConversation)).rejects.toThrow()
    expect(agent.openConversation).toHaveBeenCalledOnce()
  })

  it('deletes a conversation only by a valid id (12.1)', async () => {
    const { agent, call } = setup()
    await call(IPC.deleteConversation, { id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f' })
    expect(agent.deleteConversation).toHaveBeenCalledWith('0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f')
    await expect(call(IPC.deleteConversation, { id: '../escape' })).rejects.toThrow()
    await expect(call(IPC.deleteConversation)).rejects.toThrow()
    expect(agent.deleteConversation).toHaveBeenCalledOnce()
  })
})

describe('registerAgentIpc sender check', () => {
  it.each([
    ['a missing frame', null],
    ['a subframe', { url: APP_URL, parent: appFrame }],
    ['another page', { url: 'https://example.com/', parent: null }]
  ])('rejects invokes from %s before they reach the agent', async (_name, frame) => {
    const { agent, call } = setup(frame)
    await expect(call(IPC.sendPrompt, { text: 'add a cube' })).rejects.toThrow(/sender/)
    await expect(call(IPC.stop)).rejects.toThrow(/sender/)
    await expect(call(IPC.newConversation)).rejects.toThrow(/sender/)
    await expect(
      call(IPC.openConversation, { id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f' })
    ).rejects.toThrow(/sender/)
    await expect(
      call(IPC.loadImage, {
        file: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f.7d9e2f10-3b4c-4a5d-8e6f-7a8b9c0d1e2f.png'
      })
    ).rejects.toThrow(/sender/)
    await expect(call(IPC.rollback, { toolUseId: 'toolu_1' })).rejects.toThrow(/sender/)
    await expect(call(IPC.notify, { title: 'T', body: '' })).rejects.toThrow(/sender/)
    expect(agent.notify).not.toHaveBeenCalled()
    await expect(
      call(IPC.deleteConversation, { id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f' })
    ).rejects.toThrow(/sender/)
    expect(agent.deleteConversation).not.toHaveBeenCalled()
    expect(agent.sendPrompt).not.toHaveBeenCalled()
    expect(agent.loadImage).not.toHaveBeenCalled()
    expect(agent.rollback).not.toHaveBeenCalled()
    expect(agent.stop).not.toHaveBeenCalled()
    expect(agent.newConversation).not.toHaveBeenCalled()
    expect(agent.openConversation).not.toHaveBeenCalled()
  })

  it('rejects a snapshot reply from another page before it reaches main', async () => {
    const { call, onViewRendered } = setup({ url: 'https://example.com/', parent: null })
    await expect(call(IPC.viewRendered, { requestId: 'x', png: 'y' })).rejects.toThrow(/sender/)
    expect(onViewRendered).not.toHaveBeenCalled()
  })
})

describe('registerAgentIpc answer (5.4)', () => {
  it('hands the app page answer to main as it came', async () => {
    const { agent, call } = setup()
    const answer = { id: '9d0c2b1a-4e5f-4a6b-8c7d-0e1f2a3b4c5d', answers: ['Padlock'] }
    await call(IPC.answer, answer)
    expect(agent.answer).toHaveBeenCalledWith(answer)
  })

  it('rejects an answer from another page before it reaches main', async () => {
    const { agent, call } = setup({ url: 'https://example.com/', parent: null })
    await expect(call(IPC.answer, { id: 'x', answers: ['y'] })).rejects.toThrow(/sender/)
    expect(agent.answer).not.toHaveBeenCalled()
  })
})

describe('registerAgentIpc confirmPrompt (6.2)', () => {
  it('hands the app page confirm to main as it came', async () => {
    const { agent, call } = setup()
    const confirm = { id: '9d0c2b1a-4e5f-4a6b-8c7d-0e1f2a3b4c5d', text: '## Goal' }
    await call(IPC.confirmPrompt, confirm)
    expect(agent.confirmPrompt).toHaveBeenCalledWith(confirm)
  })

  it('rejects a confirm from another page before it reaches main', async () => {
    const { agent, call } = setup({ url: 'https://example.com/', parent: null })
    await expect(call(IPC.confirmPrompt, { id: 'x', text: 'y' })).rejects.toThrow(/sender/)
    expect(agent.confirmPrompt).not.toHaveBeenCalled()
  })
})

describe('registerAgentIpc exportScene (7.1, 9.1)', () => {
  const glb = new TextEncoder().encode('glTF\u0002\u0000\u0000\u0000')
  const obj = new TextEncoder().encode('o Crate\nv 0 0 0\n')
  const stl = new Uint8Array(84 + 50)
  new DataView(stl.buffer).setUint32(80, 1, true)

  it('hands each format from the app page to main and returns the saved name', async () => {
    const { agent, call } = setup()
    await expect(call(IPC.exportScene, { format: 'glb', bytes: glb })).resolves.toBe('Chest.glb')
    expect(agent.exportScene).toHaveBeenCalledWith('glb', glb)
    await call(IPC.exportScene, { format: 'obj', bytes: obj })
    expect(agent.exportScene).toHaveBeenCalledWith('obj', obj)
    await call(IPC.exportScene, { format: 'stl', bytes: stl })
    expect(agent.exportScene).toHaveBeenCalledWith('stl', stl)
  })

  it('rejects bytes that are not of the format, other formats, and bytes from another page', async () => {
    const { agent, call } = setup()
    const reject = (payload: unknown) => expect(call(IPC.exportScene, payload)).rejects.toThrow()
    await reject({ format: 'glb', bytes: new Uint8Array([1, 2, 3, 4]) })
    await reject({ format: 'glb', bytes: 'glTF' })
    await reject({ format: 'obj', bytes: glb })
    await reject({ format: 'stl', bytes: stl.subarray(0, 120) })
    await reject({ format: 'stl', bytes: new Uint8Array(84) })
    await reject({ format: 'fbx', bytes: glb })
    await reject({ bytes: glb })
    const other = setup({ url: 'https://example.com/', parent: null })
    await expect(other.call(IPC.exportScene, { format: 'glb', bytes: glb })).rejects.toThrow(
      /sender/
    )
    expect(agent.exportScene).not.toHaveBeenCalled()
    expect(other.agent.exportScene).not.toHaveBeenCalled()
  })
})

describe('registerAgentIpc snapshot reply', () => {
  it('hands the app page reply to main as it came', async () => {
    const { call, onViewRendered } = setup()
    const reply = { requestId: '9d0c2b1a-4e5f-4a6b-8c7d-0e1f2a3b4c5d', png: 'iVBORw0KGgo=' }
    await call(IPC.viewRendered, reply)
    expect(onViewRendered).toHaveBeenCalledWith(reply)
  })
})

describe('sendViewRequest', () => {
  const request = {
    requestId: '9d0c2b1a-4e5f-4a6b-8c7d-0e1f2a3b4c5d',
    angle: 'front' as const,
    document: { objects: [] }
  }
  function fakeWindow(url: string, destroyed = false) {
    return {
      isDestroyed: () => destroyed,
      webContents: { mainFrame: { url, parent: null }, send: vi.fn() }
    }
  }

  it('asks only the first live window showing the app page', () => {
    const closed = fakeWindow(APP_URL, true)
    const other = fakeWindow('https://example.com/')
    const first = fakeWindow(APP_URL)
    const second = fakeWindow(APP_URL)
    expect(sendViewRequest([closed, other, first, second], APP_URL, request)).toBe(true)
    expect(first.webContents.send).toHaveBeenCalledWith(IPC.viewRender, request)
    expect(second.webContents.send).not.toHaveBeenCalled()
    expect(closed.webContents.send).not.toHaveBeenCalled()
    expect(other.webContents.send).not.toHaveBeenCalled()
  })

  it('returns false when no window shows the app page', () => {
    expect(sendViewRequest([fakeWindow('https://example.com/')], APP_URL, request)).toBe(false)
    expect(sendViewRequest([], APP_URL, request)).toBe(false)
  })
})

describe('isAppFrame', () => {
  const dev = 'http://localhost:5173/'

  it('accepts the bundled page, ignoring query and hash', () => {
    expect(isAppFrame({ url: APP_URL, parent: null }, APP_URL)).toBe(true)
    expect(isAppFrame({ url: `${APP_URL}?a=1#top`, parent: null }, APP_URL)).toBe(true)
  })

  it('rejects another local file', () => {
    expect(isAppFrame({ url: 'file:///tmp/evil.html', parent: null }, APP_URL)).toBe(false)
  })

  it('rejects the same file path on another file host', () => {
    const url = 'file://otherhost/app/out/renderer/index.html'
    expect(isAppFrame({ url, parent: null }, APP_URL)).toBe(false)
  })

  it('accepts only the app page on the dev server origin', () => {
    expect(isAppFrame({ url: 'http://localhost:5173/', parent: null }, dev)).toBe(true)
    expect(isAppFrame({ url: 'http://localhost:5173/index.html', parent: null }, dev)).toBe(true)
    expect(isAppFrame({ url: 'http://localhost:5173/other.html', parent: null }, dev)).toBe(false)
    expect(isAppFrame({ url: 'http://localhost:5174/', parent: null }, dev)).toBe(false)
    expect(isAppFrame({ url: 'http://evil.localhost:5173/', parent: null }, dev)).toBe(false)
  })

  it('rejects a missing frame, a subframe and an unparsable URL', () => {
    expect(isAppFrame(null, APP_URL)).toBe(false)
    expect(isAppFrame({ url: APP_URL, parent: appFrame }, APP_URL)).toBe(false)
    expect(isAppFrame({ url: 'not a url', parent: null }, APP_URL)).toBe(false)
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

describe('isAppUrl', () => {
  it('matches only the app page', () => {
    expect(isAppUrl(`${APP_URL}#top`, APP_URL)).toBe(true)
    expect(isAppUrl('file:///tmp/evil.html', APP_URL)).toBe(false)
    expect(isAppUrl('not a url', APP_URL)).toBe(false)
  })
})

describe('broadcastAgentEvent', () => {
  function fakeWindow(url: string, destroyed = false) {
    return {
      isDestroyed: () => destroyed,
      webContents: { mainFrame: { url, parent: null }, send: vi.fn() }
    }
  }

  it('sends only to live windows showing the app page', () => {
    const app = fakeWindow(APP_URL)
    const other = fakeWindow('https://example.com/')
    const closed = fakeWindow(APP_URL, true)
    broadcastAgentEvent([app, other, closed], APP_URL, { type: 'status', status: 'running' })
    expect(app.webContents.send).toHaveBeenCalledWith(IPC.agentEvent, {
      type: 'status',
      status: 'running'
    })
    expect(other.webContents.send).not.toHaveBeenCalled()
    expect(closed.webContents.send).not.toHaveBeenCalled()
  })

  it('skips a window whose disposed frame throws and still reaches the others', () => {
    const crashed = {
      isDestroyed: () => false,
      webContents: {
        get mainFrame(): never {
          throw new Error('Render frame was disposed before WebFrameMain could be accessed')
        },
        send: vi.fn()
      }
    }
    const app = fakeWindow(APP_URL)
    broadcastAgentEvent([crashed, app], APP_URL, { type: 'status', status: 'done' })
    expect(crashed.webContents.send).not.toHaveBeenCalled()
    expect(app.webContents.send).toHaveBeenCalledOnce()
  })

  it('still rejects an invalid event', () => {
    const app = fakeWindow(APP_URL)
    const invalid = { type: 'status', status: 'flying' } as never
    expect(() => broadcastAgentEvent([app], APP_URL, invalid)).toThrow()
  })
})

describe('syncAgentState', () => {
  const scene = { objects: [] }

  it('sends the current scene and status to a window showing the app page', () => {
    const send = vi.fn()
    const window = { isDestroyed: () => false, webContents: { mainFrame: appFrame, send } }
    syncAgentState(window, APP_URL, { scene, status: 'running' })
    expect(send.mock.calls).toEqual([
      [IPC.agentEvent, { type: 'scene', scene }],
      [IPC.agentEvent, { type: 'status', status: 'running' }]
    ])
  })

  it('sends nothing to another page', () => {
    const send = vi.fn()
    const frame = { url: 'https://example.com/', parent: null }
    const window = { isDestroyed: () => false, webContents: { mainFrame: frame, send } }
    syncAgentState(window, APP_URL, { scene, status: 'done' })
    expect(send).not.toHaveBeenCalled()
  })
})
