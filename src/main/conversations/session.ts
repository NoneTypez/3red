// The open conversation (task 3.5): which conversation the window shows, its messages and scene,
// and when it is saved. Runs in the main process, which owns the scene the agent edits.

import type {
  Conversation,
  ConversationMessage,
  ConversationSummary,
  LogEntry
} from '../../shared/conversation'
import { imageExtension, type MessageImage, type PromptImage } from '../../shared/image'
import { emptyScene, type SceneDocument } from '../../shared/scene'
import type { ConversationStore } from './store'

/** Longest title, in characters, ellipsis included. */
const TITLE_LENGTH = 40

/** The title of a conversation: the first non-empty line of its first message, cut to 40 characters. */
export function titleFrom(text: string): string {
  const line =
    text
      .split('\n')
      .map((part) => part.replace(/\s+/g, ' ').trim())
      .find((part) => part !== '') ?? ''
  return line.length > TITLE_LENGTH ? `${line.slice(0, TITLE_LENGTH - 1).trimEnd()}…` : line
}

/** A log entry before the session places it: `after` optional, the current message count by default. */
export type NewLogEntry = LogEntry extends infer Entry
  ? Entry extends LogEntry
    ? Omit<Entry, 'after'> & { after?: number }
    : never
  : never

export interface ConversationSessionDeps {
  store: ConversationStore
  /** A new lower-case UUID. */
  newId: () => string
  now: () => Date
  /** The window must show another conversation (start, new chat, open). */
  onConversation: (conversation: Conversation) => void
  /** The sidebar list changed. */
  onList: (list: ConversationSummary[]) => void
  /** A save failed; the conversation stays in memory and the next change tries again. */
  onSaveError: (error: unknown) => void
}

export interface ConversationSession {
  /**
   * Opens the most recently updated conversation, or a new chat when none can be read. When the
   * list itself cannot be read, it opens a new chat with an empty list and then throws.
   */
  start(): Promise<void>
  current(): Conversation
  /** The sidebar list, most recently updated first; unsaved chats are not in it. */
  list(): ConversationSummary[]
  /** Switches to a new, empty chat; it is saved with its first message. */
  newChat(): Promise<void>
  /** Switches to a stored conversation; throws and keeps the current one when it cannot be read. */
  open(id: string): Promise<void>
  /**
   * Deletes a stored conversation and its files (12.1). Deleting the open one opens the most
   * recently updated of the rest, or a new chat.
   */
  remove(id: string): Promise<void>
  /** Adds a message; an owner's request may carry a reference image, saved next to the chat (8.1). */
  addMessage(role: ConversationMessage['role'], text: string, image?: PromptImage): void
  setScene(scene: SceneDocument): void
  /** Stores the prompt the agent ran with on the last message, the owner's request (6.4). */
  setPrompt(prompt: string): void
  /** The open conversation's action log (4.9); already set when onConversation fires. */
  log(): readonly LogEntry[]
  /**
   * Appends to the action log, after the messages so far unless the entry names its place; the file
   * write queues behind saves.
   */
  addLog(entry: NewLogEntry): void
  /** Resolves once every save started so far has finished. */
  idle(): Promise<void>
}

export function createConversationSession(deps: ConversationSessionDeps): ConversationSession {
  const { store } = deps
  const fresh = (): Conversation => {
    const at = deps.now().toISOString()
    return {
      version: 1,
      id: deps.newId(),
      title: '',
      createdAt: at,
      updatedAt: at,
      messages: [],
      scene: emptyScene
    }
  }

  // Set by start(); a new chat only takes an id and a time once it is needed.
  let current: Conversation = {
    version: 1,
    id: '',
    title: '',
    createdAt: '',
    updatedAt: '',
    messages: [],
    scene: emptyScene
  }
  let log: LogEntry[] = []
  let list: ConversationSummary[] = []
  // Saves run one after another, so an older state never overwrites a newer one.
  let saving: Promise<void> = Promise.resolve()

  const show = (conversation: Conversation, entries: LogEntry[] = []) => {
    current = conversation
    log = entries
    deps.onConversation(current)
  }

  const save = () => {
    if (current.messages.length === 0) return
    const snapshot = current
    const summary = { id: snapshot.id, title: snapshot.title, updatedAt: snapshot.updatedAt }
    list = [summary, ...list.filter((item) => item.id !== snapshot.id)]
    deps.onList(list)
    saving = saving.then(() => store.save(snapshot)).catch(deps.onSaveError)
  }

  const openLatest = async () => {
    for (const { id } of list.slice(0, 1)) {
      try {
        const [conversation, entries] = await Promise.all([store.load(id), store.loadLog(id)])
        show(conversation, entries)
        return
      } catch {
        // Unreadable since it was listed: fall through to a new chat.
      }
    }
    show(fresh())
  }

  return {
    async start() {
      try {
        list = await store.list()
      } catch (error) {
        list = []
        deps.onList(list)
        show(fresh())
        throw error
      }
      deps.onList(list)
      await openLatest()
    },

    current: () => current,

    list: () => list,

    async newChat() {
      await saving
      show(fresh())
    },

    async open(id) {
      if (id === current.id) return
      await saving
      const [conversation, entries] = await Promise.all([store.load(id), store.loadLog(id)])
      show(conversation, entries)
    },

    async remove(id) {
      // Leave the chat before its files go, so nothing writes to it any more (an export that ends
      // later logs only into the chat still open), and a failed delete is not saved back. Writes
      // queued until then finish first.
      list = list.filter((item) => item.id !== id)
      deps.onList(list)
      if (id === current.id) await openLatest()
      await saving
      await store.remove(id)
    },

    addMessage(role, text, image) {
      const at = deps.now().toISOString()
      const first = current.messages.length === 0
      let stored: MessageImage | undefined
      if (image) {
        // The image is written before the conversation that names it: saves run in order.
        stored = {
          file: `${current.id}.${deps.newId()}.${imageExtension(image.mediaType)}`,
          mediaType: image.mediaType
        }
        const { file } = stored
        saving = saving.then(() => store.saveImage(file, image.bytes)).catch(deps.onSaveError)
      }
      current = {
        ...current,
        title: first ? titleFrom(text) : current.title,
        createdAt: first ? at : current.createdAt,
        updatedAt: at,
        messages: [...current.messages, { role, text, at, ...(stored ? { image: stored } : {}) }]
      }
      save()
    },

    setScene(scene) {
      current = { ...current, scene }
      save()
    },

    setPrompt(prompt) {
      const last = current.messages.at(-1)
      if (last?.role !== 'user') return
      current = { ...current, messages: [...current.messages.slice(0, -1), { ...last, prompt }] }
      save()
    },

    log: () => log,

    addLog(entry) {
      const placed = { after: current.messages.length, ...entry } as LogEntry
      log = [...log, placed]
      const { id } = current
      saving = saving.then(() => store.appendLog(id, placed)).catch(deps.onSaveError)
    },

    idle: () => saving
  }
}
