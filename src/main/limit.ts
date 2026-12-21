import { randomUUID } from 'node:crypto'
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { agentEventSchema, type LimitEvent } from '../shared/ipc'

/**
 * The last subscription limit event (5.5), kept in `<userData>/limit.json` so the meter shows it after a
 * restart, before any run sends a new one.
 */
export function createLimitStore(userDataDir: string) {
  const file = join(userDataDir, 'limit.json')
  // Saves run one after another, so a slow earlier write never replaces a later event.
  let queue: Promise<void> = Promise.resolve()

  async function write(event: LimitEvent): Promise<void> {
    await mkdir(userDataDir, { recursive: true })
    // Temp file, flush, rename: a crash never leaves a half-written file (as the conversation store).
    const temp = join(userDataDir, `.limit.${randomUUID()}.tmp`)
    try {
      const handle = await open(temp, 'w')
      try {
        await handle.writeFile(`${JSON.stringify(event)}\n`, 'utf8')
        await handle.sync()
      } finally {
        await handle.close()
      }
      await rename(temp, file)
    } catch (error) {
      await rm(temp, { force: true })
      throw error
    }
  }

  return {
    /** The saved event; null when there is none or the file cannot be read as one. */
    async load(): Promise<LimitEvent | null> {
      try {
        const event = agentEventSchema.parse(JSON.parse(await readFile(file, 'utf8')))
        return event.type === 'limit' ? event : null
      } catch {
        return null
      }
    },

    save(event: LimitEvent): Promise<void> {
      const saved = queue.then(() => write(event))
      queue = saved.catch(() => {})
      return saved
    }
  }
}
