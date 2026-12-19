// Conversation storage (task 3.4): one JSON file per conversation in `<userData>/conversations`.
// Runs in the main process only; the renderer has no file system access.

import { randomUUID } from 'node:crypto'
import { mkdir, open, readdir, readFile, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import {
  type Conversation,
  type ConversationSummary,
  conversationIdSchema,
  conversationSchema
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
}

/** `userDataDir` is `app.getPath('userData')`, i.e. `Application Support/3red` on macOS. */
export function createConversationStore(userDataDir: string): ConversationStore {
  const dir = join(userDataDir, 'conversations')

  const fileOf = (id: string): string => {
    const parsed = conversationIdSchema.safeParse(id)
    if (!parsed.success) throw new Error(`Invalid conversation id: ${JSON.stringify(id)}`)
    return join(dir, `${parsed.data}.json`)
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
