// Conversation storage (task 3.4): one JSON file per conversation in `<userData>/conversations`.
// Runs in the main process only; the renderer has no file system access.

import { randomUUID } from 'node:crypto'
import { mkdir, open, readdir, readFile, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import {
  type Conversation,
  type ConversationSummary,
  conversationIdSchema,
  conversationSchema,
  type LogEntry,
  logEntrySchema
} from '../../shared/conversation'

/** No conversation with this id is stored. */
export class ConversationNotFoundError extends Error {
  override name = 'ConversationNotFoundError'
}

export interface ConversationStore {
  /** Writes the conversation, replacing any earlier copy; the write is atomic. */
  save(conversation: Conversation): Promise<void>
  /** Reads one conversation; throws ConversationNotFoundError when it is not stored. */
  load(id: string): Promise<Conversation>
  /** Summaries of every readable conversation, most recently updated first. */
  list(): Promise<ConversationSummary[]>
  /** Appends one entry to the conversation's action log `<id>.jsonl` (4.9). */
  appendLog(id: string, entry: LogEntry): Promise<void>
  /** The action log in file order; [] when there is none. Damaged lines are skipped. */
  loadLog(id: string): Promise<LogEntry[]>
}

/** `userDataDir` is `app.getPath('userData')`, i.e. `Application Support/3red` on macOS. */
export function createConversationStore(userDataDir: string): ConversationStore {
  const dir = join(userDataDir, 'conversations')

  const fileOf = (id: string, extension = '.json'): string => {
    const parsed = conversationIdSchema.safeParse(id)
    if (!parsed.success) throw new Error(`Invalid conversation id: ${JSON.stringify(id)}`)
    return join(dir, `${parsed.data}${extension}`)
  }

  const read = async (id: string): Promise<Conversation> => {
    let raw: string
    try {
      raw = await readFile(fileOf(id), 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new ConversationNotFoundError(`No conversation with id "${id}".`)
      }
      throw error
    }
    const conversation = conversationSchema.parse(JSON.parse(raw))
    if (conversation.id !== id) {
      throw new Error(`Conversation file ${id}.json holds id "${conversation.id}".`)
    }
    return conversation
  }

  return {
    async save(conversation) {
      const valid = conversationSchema.parse(conversation)
      const target = fileOf(valid.id)
      await mkdir(dir, { recursive: true })
      // Write a sibling temp file, flush it to disk, then rename: neither a crash nor a power loss
      // replaces the stored conversation with a half-written one.
      const temp = join(dir, `.${valid.id}.${randomUUID()}.tmp`)
      try {
        const file = await open(temp, 'w')
        try {
          await file.writeFile(`${JSON.stringify(valid, null, 2)}\n`, 'utf8')
          await file.sync()
        } finally {
          await file.close()
        }
        await rename(temp, target)
      } catch (error) {
        await rm(temp, { force: true })
        throw error
      }
    },

    load: read,

    async appendLog(id, entry) {
      const file = fileOf(id, '.jsonl')
      const line = `${JSON.stringify(logEntrySchema.parse(entry))}\n`
      await mkdir(dir, { recursive: true })
      const handle = await open(file, 'a+')
      try {
        // A crash mid-append can leave a cut line without its newline: start on a fresh line then.
        const { size } = await handle.stat()
        const last = Buffer.alloc(1)
        if (size > 0) await handle.read(last, 0, 1, size - 1)
        await handle.appendFile(size > 0 && last[0] !== 0x0a ? `\n${line}` : line, 'utf8')
      } finally {
        await handle.close()
      }
    },

    async loadLog(id) {
      let raw: string
      try {
        raw = await readFile(fileOf(id, '.jsonl'), 'utf8')
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
        throw error
      }
      const entries: LogEntry[] = []
      for (const line of raw.split('\n')) {
        if (line.trim() === '') continue
        try {
          const parsed = logEntrySchema.safeParse(JSON.parse(line))
          if (parsed.success) entries.push(parsed.data)
        } catch {
          // A line cut short by a crash mid-append must not hide the rest of the log.
        }
      }
      return entries
    },

    async list() {
      let names: string[]
      try {
        names = await readdir(dir)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
        throw error
      }
      const summaries: ConversationSummary[] = []
      for (const name of names) {
        if (!name.endsWith('.json')) continue
        const id = name.slice(0, -'.json'.length)
        if (!conversationIdSchema.safeParse(id).success) continue
        try {
          const { title, updatedAt } = await read(id)
          summaries.push({ id, title, updatedAt })
        } catch {
          // A damaged or foreign file must not hide the other conversations.
        }
      }
      // Compare as times: ISO strings with different fraction lengths do not sort as text.
      return summaries.sort(
        (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.id.localeCompare(b.id)
      )
    }
  }
}
