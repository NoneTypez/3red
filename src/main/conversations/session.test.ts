import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Conversation, ConversationSummary } from '../../shared/conversation'
import { emptyScene, type SceneDocument } from '../../shared/scene'
import { createConversationSession, titleFrom } from './session'
import { type ConversationStore, createConversationStore } from './store'

const IDS = [
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000002',
  '00000000-0000-4000-8000-000000000003'
]

const cube: SceneDocument = {
  objects: [
    {
      id: 'box-1',
      name: 'Cube',
      geometry: { kind: 'box', width: 1, height: 1, depth: 1 },
      position: [0, 0.5, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      color: '#8a9a5b'
    }
  ]
}

function stored(overrides: Partial<Conversation>): Conversation {
  return {
    version: 1,
    id: IDS[0],
    title: 'Wooden chest',
    createdAt: '2026-12-19T10:00:00.000Z',
    updatedAt: '2026-12-19T10:00:00.000Z',
    messages: [{ role: 'user', text: 'Wooden chest', at: '2026-12-19T10:00:00.000Z' }],
    scene: emptyScene,
    ...overrides
  }
}

let root: string
let store: ConversationStore

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), '3red-session-'))
  store = createConversationStore(root)
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

function setup(options: { storeOverride?: ConversationStore } = {}) {
  let nextId = 0
  let clock = Date.parse('2026-12-19T20:00:00.000Z')
  const onConversation = vi.fn<(conversation: Conversation) => void>()
  const onList = vi.fn<(list: ConversationSummary[]) => void>()
  const onSaveError = vi.fn<(error: unknown) => void>()
  const session = createConversationSession({
    store: options.storeOverride ?? store,
    newId: () => IDS[nextId++ % IDS.length],
    now: () => {
      clock += 1000
      return new Date(clock)
    },
    onConversation,
    onList,
    onSaveError
  })
  return { session, onConversation, onList, onSaveError }
}

describe('titleFrom', () => {
  it('takes the first non-empty line, with runs of spaces collapsed', () => {
    expect(titleFrom('\n  Make a   low-poly chest \nwith iron bands')).toBe('Make a low-poly chest')
  })

  it('cuts a long line to 40 characters with an ellipsis', () => {
    const title = titleFrom('A very long request about a medieval market stall with awnings')
    expect(title).toBe('A very long request about a medieval ma…')
    expect(title).toHaveLength(40)
  })
})

describe('conversation session', () => {
  it('starts with a new, unsaved chat when nothing is stored', async () => {
    const { session, onConversation, onList } = setup()
    await session.start()
    expect(session.current()).toMatchObject({ id: IDS[0], messages: [], scene: emptyScene })
    expect(onConversation).toHaveBeenLastCalledWith(session.current())
    expect(onList).toHaveBeenLastCalledWith([])
    expect(await store.list()).toEqual([])
  })

  it('starts on the most recently updated stored conversation', async () => {
    await store.save(stored({ id: IDS[1], title: 'Old', updatedAt: '2026-12-18T10:00:00.000Z' }))
    await store.save(stored({ id: IDS[2], title: 'Latest', scene: cube }))
    const { session, onList } = setup()
    await session.start()
    expect(session.current()).toMatchObject({ id: IDS[2], title: 'Latest', scene: cube })
    expect(onList.mock.lastCall?.[0].map((s) => s.title)).toEqual(['Latest', 'Old'])
  })

  it('starts a new chat when the latest conversation cannot be read', async () => {
    await store.save(stored({ id: IDS[1] }))
    // list() saw the file, then it was damaged before load().
    const flaky: ConversationStore = {
      ...store,
      load: () => Promise.reject(new Error('damaged'))
    }
    const { session } = setup({ storeOverride: flaky })
    await session.start()
    expect(session.current().messages).toEqual([])
  })

  it('opens a new chat with an empty list, then throws, when the list cannot be read', async () => {
    const broken: ConversationStore = {
      ...store,
      list: () => Promise.reject(Object.assign(new Error('EACCES'), { code: 'EACCES' }))
    }
    const { session, onConversation, onList } = setup({ storeOverride: broken })
    await expect(session.start()).rejects.toThrow('EACCES')
    expect(session.current()).toMatchObject({ id: IDS[0], messages: [], scene: emptyScene })
    expect(onConversation).toHaveBeenCalledOnce()
    expect(onList).toHaveBeenCalledWith([])
    expect(session.list()).toEqual([])
  })

  it('saves on the first message, titled after it, and lists it', async () => {
    const { session, onList } = setup()
    await session.start()
    session.addMessage('user', 'Make a low-poly chest')
    await session.idle()
    const saved = await store.load(IDS[0])
    expect(saved.title).toBe('Make a low-poly chest')
    expect(saved.messages).toEqual([
      { role: 'user', text: 'Make a low-poly chest', at: '2026-12-19T20:00:02.000Z' }
    ])
    expect(saved.createdAt).toBe('2026-12-19T20:00:02.000Z')
    expect(onList).toHaveBeenLastCalledWith([
      { id: IDS[0], title: 'Make a low-poly chest', updatedAt: '2026-12-19T20:00:02.000Z' }
    ])
  })

  it('saves a reference image as its own file and names it in the message (8.1)', async () => {
    const { session } = setup()
    await session.start()
    const bytes = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1])
    session.addMessage('user', 'Like this', { mediaType: 'image/jpeg', bytes })
    await session.idle()
    const file = `${IDS[0]}.${IDS[1]}.jpg`
    expect((await store.load(IDS[0])).messages[0]?.image).toEqual({ file, mediaType: 'image/jpeg' })
    expect(await store.loadImage(IDS[0], file)).toEqual(bytes)
  })

  it('keeps the title from the first message and moves the chat to the top on new messages', async () => {
    await store.save(stored({ id: IDS[1], updatedAt: '2026-12-19T21:00:00.000Z' }))
    const { session, onList } = setup()
    await session.start()
    await session.newChat()
    session.addMessage('user', 'First')
    session.addMessage('assistant', 'Done.')
    await session.idle()
    expect((await store.load(IDS[0])).title).toBe('First')
    expect((await store.load(IDS[0])).messages.map((m) => m.role)).toEqual(['user', 'assistant'])
    expect(onList.mock.lastCall?.[0].map((s) => s.id)).toEqual([IDS[0], IDS[1]])
    expect(session.list()).toEqual(onList.mock.lastCall?.[0])
  })

  it('saves scene changes of a conversation with messages', async () => {
    const { session } = setup()
    await session.start()
    session.addMessage('user', 'add a cube')
    session.setScene(cube)
    await session.idle()
    expect((await store.load(IDS[0])).scene).toEqual(cube)
    expect(session.current().scene).toEqual(cube)
  })

  it('stores the prompt the agent ran with on the request and keeps it after a restart (6.4)', async () => {
    const { session } = setup()
    await session.start()
    session.addMessage('user', 'chest')
    session.setPrompt('## Goal\nA chest')
    session.addMessage('assistant', 'Done.')
    // Only a request carries a prompt.
    session.setPrompt('## Goal\nIgnored')
    await session.idle()
    expect((await store.load(IDS[0])).messages).toEqual([
      { role: 'user', text: 'chest', at: '2026-12-19T20:00:02.000Z', prompt: '## Goal\nA chest' },
      { role: 'assistant', text: 'Done.', at: '2026-12-19T20:00:03.000Z' }
    ])
  })

  it('does not save an empty chat', async () => {
    const { session } = setup()
    await session.start()
    session.setScene(cube)
    await session.idle()
    expect(await store.list()).toEqual([])
  })

  it('opens a stored conversation with its messages and scene', async () => {
    await store.save(stored({ id: IDS[2], scene: cube }))
    const { session, onConversation } = setup()
    await session.start()
    await session.newChat()
    await session.open(IDS[2])
    expect(session.current()).toMatchObject({ id: IDS[2], scene: cube })
    expect(onConversation).toHaveBeenLastCalledWith(session.current())
  })

  it('finishes pending saves before opening another conversation', async () => {
    await store.save(stored({ id: IDS[2] }))
    const { session } = setup()
    await session.start()
    await session.newChat()
    session.addMessage('user', 'Unsaved yet')
    await session.open(IDS[2])
    expect((await store.load(IDS[0])).title).toBe('Unsaved yet')
  })

  it('reports a conversation that cannot be opened and keeps the current one', async () => {
    const { session } = setup()
    await session.start()
    const before = session.current()
    await expect(session.open(IDS[2])).rejects.toThrow()
    expect(session.current()).toBe(before)
  })

  it('starts a new empty chat with an empty scene', async () => {
    await store.save(stored({ id: IDS[2], scene: cube }))
    const { session, onConversation } = setup()
    await session.start()
    await session.newChat()
    expect(session.current()).toMatchObject({ messages: [], scene: emptyScene })
    expect(session.current().id).not.toBe(IDS[2])
    expect(onConversation).toHaveBeenLastCalledWith(session.current())
  })

  it('reports a failed save and keeps working', async () => {
    const failing: ConversationStore = {
      ...store,
      save: () => Promise.reject(new Error('disk full'))
    }
    const { session, onSaveError } = setup({ storeOverride: failing })
    await session.start()
    session.addMessage('user', 'one')
    await session.idle()
    expect(onSaveError).toHaveBeenCalledWith(expect.objectContaining({ message: 'disk full' }))
    expect(session.current().messages).toHaveLength(1)
  })

  it('writes saves in order, so the last state wins', async () => {
    const { session } = setup()
    await session.start()
    for (let i = 0; i < 5; i++) session.addMessage('assistant', `step ${i}`)
    await session.idle()
    expect((await store.load(IDS[0])).messages).toHaveLength(5)
  })

  it('lists stored conversations even if a file in the folder is damaged', async () => {
    await store.save(stored({ id: IDS[1] }))
    await writeFile(join(root, 'conversations', `${IDS[2]}.json`), '{')
    const { session, onList } = setup()
    await session.start()
    expect(onList.mock.lastCall?.[0].map((s) => s.id)).toEqual([IDS[1]])
  })
})

describe('conversation session action log', () => {
  const tool = {
    kind: 'tool',
    runMs: 120,
    name: 'mcp__scene__add_primitive',
    target: 'Crate'
  } as const

  it('stores log entries after the message count and loads them after a restart', async () => {
    const first = setup()
    await first.session.start()
    first.session.addMessage('user', 'Crate')
    first.session.addLog(tool)
    expect(first.session.log()).toEqual([{ ...tool, after: 1 }])
    await first.session.idle()

    const second = setup()
    let logSeen: unknown
    second.onConversation.mockImplementation(() => {
      logSeen = second.session.log()
    })
    await second.session.start()
    expect(second.session.log()).toEqual([{ ...tool, after: 1 }])
    expect(logSeen).toEqual([{ ...tool, after: 1 }])
  })

  it('opens a stored conversation with its own log and starts a new chat with none', async () => {
    await store.save(stored({ id: IDS[2] }))
    await store.appendLog(IDS[2], { ...tool, after: 1 })
    const { session } = setup()
    await session.start()
    await session.newChat()
    expect(session.log()).toEqual([])
    await session.open(IDS[2])
    expect(session.log()).toEqual([{ ...tool, after: 1 }])
    await session.newChat()
    expect(session.log()).toEqual([])
  })

  it('reports a failed log write and keeps saving', async () => {
    const failing: ConversationStore = {
      ...store,
      appendLog: () => Promise.reject(new Error('disk full'))
    }
    const { session, onSaveError } = setup({ storeOverride: failing })
    await session.start()
    session.addMessage('user', 'Crate')
    session.addLog(tool)
    session.addMessage('assistant', 'Done.')
    await session.idle()
    expect(onSaveError).toHaveBeenCalledOnce()
    expect((await store.load(session.current().id)).messages).toHaveLength(2)
  })
})

describe('conversation session delete (12.1)', () => {
  it('deletes another chat and keeps the open one', async () => {
    await store.save(stored({ id: IDS[1], title: 'Old', updatedAt: '2026-12-18T10:00:00.000Z' }))
    await store.save(stored({ id: IDS[2], title: 'Latest' }))
    const { session, onList } = setup()
    await session.start()
    await session.remove(IDS[1])
    expect(session.current().id).toBe(IDS[2])
    expect(onList).toHaveBeenLastCalledWith([expect.objectContaining({ id: IDS[2] })])
    expect((await store.list()).map(({ id }) => id)).toEqual([IDS[2]])
  })

  it('opens the latest of the rest after deleting the open chat, then a new chat', async () => {
    await store.save(stored({ id: IDS[1], title: 'Old', updatedAt: '2026-12-18T10:00:00.000Z' }))
    await store.save(stored({ id: IDS[2], title: 'Latest', scene: cube }))
    const { session, onConversation } = setup()
    await session.start()
    await session.remove(IDS[2])
    expect(session.current()).toMatchObject({ id: IDS[1], title: 'Old' })
    expect(onConversation).toHaveBeenLastCalledWith(session.current())
    await session.remove(IDS[1])
    expect(session.current()).toMatchObject({ title: '', messages: [], scene: emptyScene })
    expect(session.list()).toEqual([])
    expect(await store.list()).toEqual([])
  })

  it('leaves the deleted chat before its files go, even when the delete fails', async () => {
    await store.save(stored({ id: IDS[1], title: 'Old', updatedAt: '2026-12-18T10:00:00.000Z' }))
    await store.save(stored({ id: IDS[2], title: 'Latest' }))
    const failing: ConversationStore = {
      ...store,
      remove: vi.fn(async () => {
        throw new Error('disk')
      })
    }
    const { session } = setup({ storeOverride: failing })
    await session.start()
    await expect(session.remove(IDS[2])).rejects.toThrow('disk')
    expect(session.current().id).toBe(IDS[1])
    expect(session.list().map(({ id }) => id)).toEqual([IDS[1]])
    session.addLog({ kind: 'stopped', runMs: 1 })
    await session.idle()
    expect(await store.loadLog(IDS[2])).toEqual([])
  })

  it('deletes a log line written while the next chat opens, so no log is left behind', async () => {
    await store.save(stored({ id: IDS[1], title: 'Old', updatedAt: '2026-12-18T10:00:00.000Z' }))
    await store.save(stored({ id: IDS[2], title: 'Latest' }))
    // A slow disk: the queued line is written well after the delete would start.
    const slow: ConversationStore = {
      ...store,
      appendLog: async (id, entry) => {
        await new Promise((resolve) => setTimeout(resolve, 30))
        await store.appendLog(id, entry)
      }
    }
    const { session } = setup({ storeOverride: slow })
    await session.start()
    const removing = session.remove(IDS[2])
    // An export that ends now still sees the deleted chat open: its line is queued for it.
    session.addLog({ kind: 'export', name: 'Latest.glb', errors: 0, warnings: 0 })
    await removing
    await session.idle()
    expect(await readdir(join(root, 'conversations'))).toEqual([`${IDS[1]}.json`])
  })

  it('finishes pending saves first, so a deleted chat is not written back', async () => {
    const { session } = setup()
    await session.start()
    session.addMessage('user', 'A crate')
    const { id } = session.current()
    await session.remove(id)
    await session.idle()
    expect(await store.list()).toEqual([])
  })
})
