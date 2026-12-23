import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Conversation, LogEntry } from '../../shared/conversation'
import { emptyScene } from '../../shared/scene'
import { ConversationNotFoundError, createConversationStore } from './store'

const ID_A = '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f'
const ID_B = '7d9e2f10-3b4c-4a5d-8e6f-7a8b9c0d1e2f'

function conversation(overrides: Partial<Conversation> = {}): Conversation {
  return {
    version: 1,
    id: ID_A,
    title: 'Low-poly tree',
    createdAt: '2026-12-19T20:00:00.000Z',
    updatedAt: '2026-12-19T20:05:00.000Z',
    messages: [
      { role: 'user', text: 'add a cube', at: '2026-12-19T20:00:00.000Z' },
      { role: 'assistant', text: 'Added a cube.', at: '2026-12-19T20:00:03.000Z' }
    ],
    scene: {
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
    },
    ...overrides
  }
}

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), '3red-conversations-'))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('conversation store', () => {
  it('loads back exactly what was saved', async () => {
    const store = createConversationStore(root)
    const saved = conversation()
    await store.save(saved)
    expect(await store.load(ID_A)).toEqual(saved)
  })

  it('keeps conversations in a conversations folder, one JSON file per id', async () => {
    const store = createConversationStore(root)
    await store.save(conversation())
    expect(await readdir(join(root, 'conversations'))).toEqual([`${ID_A}.json`])
    const raw = JSON.parse(await readFile(join(root, 'conversations', `${ID_A}.json`), 'utf8'))
    expect(raw.id).toBe(ID_A)
  })

  it('overwrites a conversation saved again and leaves no temporary files', async () => {
    const store = createConversationStore(root)
    await store.save(conversation())
    await store.save(conversation({ title: 'Renamed', updatedAt: '2026-12-19T21:00:00.000Z' }))
    expect((await store.load(ID_A)).title).toBe('Renamed')
    expect(await readdir(join(root, 'conversations'))).toEqual([`${ID_A}.json`])
  })

  it('lists summaries, most recently updated first', async () => {
    const store = createConversationStore(root)
    await store.save(
      conversation({ id: ID_A, title: 'Older', updatedAt: '2026-12-19T20:00:00.000Z' })
    )
    await store.save(
      conversation({ id: ID_B, title: 'Newer', updatedAt: '2026-12-19T22:00:00.000Z' })
    )
    expect(await store.list()).toEqual([
      { id: ID_B, title: 'Newer', updatedAt: '2026-12-19T22:00:00.000Z' },
      { id: ID_A, title: 'Older', updatedAt: '2026-12-19T20:00:00.000Z' }
    ])
  })

  it('orders by time, not by text, when timestamps differ in precision', async () => {
    const store = createConversationStore(root)
    await store.save(conversation({ id: ID_A, updatedAt: '2026-12-19T20:00:00.500Z' }))
    await store.save(conversation({ id: ID_B, updatedAt: '2026-12-19T20:00:00Z' }))
    expect((await store.list()).map((s) => s.id)).toEqual([ID_A, ID_B])
  })

  it('lists nothing before the first save', async () => {
    expect(await createConversationStore(root).list()).toEqual([])
  })

  it('skips damaged and foreign files when listing', async () => {
    const store = createConversationStore(root)
    await store.save(conversation())
    const dir = join(root, 'conversations')
    await writeFile(join(dir, `${ID_B}.json`), '{ not json')
    await writeFile(join(dir, 'notes.txt'), 'hello')
    await writeFile(
      join(dir, '11111111-2222-4333-8444-555555555555.json'),
      JSON.stringify({ version: 1, id: 'x' })
    )
    expect((await store.list()).map((s) => s.id)).toEqual([ID_A])
  })

  it('skips a file whose content id does not match its name', async () => {
    const store = createConversationStore(root)
    await store.save(conversation())
    const dir = join(root, 'conversations')
    await writeFile(join(dir, `${ID_B}.json`), JSON.stringify(conversation({ id: ID_A })))
    expect((await store.list()).map((s) => s.id)).toEqual([ID_A])
  })

  it('reports a missing conversation as not found', async () => {
    await expect(createConversationStore(root).load(ID_B)).rejects.toBeInstanceOf(
      ConversationNotFoundError
    )
  })

  it('rejects an invalid conversation on save and writes nothing', async () => {
    const store = createConversationStore(root)
    const bad = { ...conversation(), messages: [{ role: 'system', text: 'x', at: 'now' }] }
    await expect(store.save(bad as unknown as Conversation)).rejects.toThrow()
    // list() skips invalid files, so check the disk itself: the folder was never created.
    await expect(readdir(join(root, 'conversations'))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('removes its temporary file when the final rename fails', async () => {
    const store = createConversationStore(root)
    const dir = join(root, 'conversations')
    // A directory in place of the target file makes the rename fail.
    await mkdir(join(dir, `${ID_A}.json`), { recursive: true })
    await expect(store.save(conversation())).rejects.toThrow()
    expect(await readdir(dir)).toEqual([`${ID_A}.json`])
  })

  it('rejects damaged content on load', async () => {
    const store = createConversationStore(root)
    await store.save(conversation())
    await writeFile(join(root, 'conversations', `${ID_A}.json`), '{ not json')
    await expect(store.load(ID_A)).rejects.toThrow()
  })

  it.each([
    '../escape',
    '..',
    'a/b',
    '',
    'not-a-uuid',
    // Upper case: APFS ignores case, so it would name the same file as the lower-case id.
    ID_A.toUpperCase()
  ])('refuses the id %j so nothing leaves the folder', async (id) => {
    const store = createConversationStore(root)
    await writeFile(join(root, 'escape.json'), JSON.stringify(conversation()))
    await expect(store.load(id)).rejects.toThrow(/^Invalid conversation id/)
    await expect(store.save(conversation({ id }))).rejects.toThrow()
    expect(await readdir(root)).toEqual(['escape.json'])
  })

  it('stores an empty conversation with an empty scene', async () => {
    const store = createConversationStore(root)
    const fresh = conversation({ messages: [], scene: emptyScene })
    await store.save(fresh)
    expect(await store.load(ID_A)).toEqual(fresh)
  })
})

describe('conversation store action log', () => {
  const tool: LogEntry = {
    kind: 'tool',
    after: 1,
    runMs: 120,
    name: 'mcp__scene__add_primitive',
    target: 'Crate',
    shape: 'box'
  }
  const stopped: LogEntry = { kind: 'stopped', after: 1, runMs: 900 }

  it('reads appended entries back in order', async () => {
    const store = createConversationStore(root)
    await store.appendLog(ID_A, tool)
    await store.appendLog(ID_A, stopped)
    expect(await store.loadLog(ID_A)).toEqual([tool, stopped])
    expect(await store.loadLog(ID_B)).toEqual([])
  })

  it('returns an empty log for a conversation that has none', async () => {
    expect(await createConversationStore(root).loadLog(ID_A)).toEqual([])
  })

  it('skips damaged and empty lines and keeps the rest', async () => {
    const dir = join(root, 'conversations')
    await mkdir(dir, { recursive: true })
    const lines = [
      JSON.stringify(tool),
      '{"kind":"to',
      '',
      '{"kind":"nope"}',
      JSON.stringify(stopped)
    ]
    await writeFile(join(dir, `${ID_A}.jsonl`), `${lines.join('\n')}\n`)
    expect(await createConversationStore(root).loadLog(ID_A)).toEqual([tool, stopped])
  })

  it('keeps log files out of the list', async () => {
    const store = createConversationStore(root)
    await store.save(conversation())
    await store.appendLog(ID_A, tool)
    expect((await store.list()).map(({ id }) => id)).toEqual([ID_A])
  })

  it('refuses an invalid id or entry', async () => {
    const store = createConversationStore(root)
    await expect(store.appendLog('../x', tool)).rejects.toThrow()
    await expect(store.loadLog('../x')).rejects.toThrow()
    await expect(store.appendLog(ID_A, { ...tool, runMs: -1 })).rejects.toThrow()
  })
})

describe('conversation store action log after a crash mid-append', () => {
  it('starts the next entry on a fresh line after a cut one', async () => {
    const dir = join(root, 'conversations')
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, `${ID_A}.jsonl`), '{"kind":"stopped","aft')
    const store = createConversationStore(root)
    const stopped: LogEntry = { kind: 'stopped', after: 1, runMs: 900 }
    await store.appendLog(ID_A, stopped)
    expect(await store.loadLog(ID_A)).toEqual([stopped])
  })
})

describe('conversation store reference images (8.1)', () => {
  const file = `${ID_A}.7d9e2f10-3b4c-4a5d-8e6f-7a8b9c0d1e2f.png`
  const bytes = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])

  it('stores an image next to its conversation and reads it back', async () => {
    const store = createConversationStore(root)
    await store.saveImage(file, bytes)
    await store.save(
      conversation({
        messages: [
          {
            role: 'user',
            text: 'like this',
            at: '2026-12-19T20:00:00.000Z',
            image: { file, mediaType: 'image/png' }
          }
        ]
      })
    )
    expect(await store.loadImage(ID_A, file)).toEqual(bytes)
    expect((await store.load(ID_A)).messages[0]?.image).toEqual({ file, mediaType: 'image/png' })
    expect((await readdir(join(root, 'conversations'))).sort()).toEqual(
      [`${ID_A}.json`, file].sort()
    )
    expect((await store.list()).map(({ id }) => id)).toEqual([ID_A])
  })

  it('refuses a bad file name and an image of another conversation', async () => {
    const store = createConversationStore(root)
    await expect(store.saveImage('../evil.png', bytes)).rejects.toThrow()
    await store.saveImage(file, bytes)
    await expect(store.loadImage(ID_B, file)).rejects.toThrow(/not in conversation/)
    await expect(store.loadImage(ID_A, '../x.png')).rejects.toThrow()
  })
})

describe('conversation store delete (12.1)', () => {
  it('deletes the conversation, its log and its images, and nothing of another chat', async () => {
    const store = createConversationStore(root)
    const image = `${ID_A}.7d9e2f10-3b4c-4a5d-8e6f-7a8b9c0d1e2f.png`
    await store.save(conversation())
    await store.appendLog(ID_A, { kind: 'stopped', after: 1, runMs: 1 })
    await store.saveImage(image, Uint8Array.from([0x89, 0x50, 0x4e, 0x47]))
    await store.save(conversation({ id: ID_B }))
    await store.appendLog(ID_B, { kind: 'stopped', after: 1, runMs: 1 })
    await store.remove(ID_A)
    expect((await readdir(join(root, 'conversations'))).sort()).toEqual(
      [`${ID_B}.json`, `${ID_B}.jsonl`].sort()
    )
    expect((await store.list()).map(({ id }) => id)).toEqual([ID_B])
    await expect(store.load(ID_A)).rejects.toThrow(ConversationNotFoundError)
  })

  it('accepts a chat with no files and refuses an invalid id', async () => {
    const store = createConversationStore(root)
    await store.remove(ID_A)
    await expect(store.remove('../escape')).rejects.toThrow(/Invalid conversation id/)
  })
})
