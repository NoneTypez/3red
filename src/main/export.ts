import { randomUUID } from 'node:crypto'
import { open, rename, rm } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { validateBytes } from 'gltf-validator'
import type { AgentEvent } from '../shared/ipc'

/** The suggested file name for a chat's export: its title without characters macOS or engines reject. */
export function glbFileName(title: string): string {
  const name = title
    .replace(/[\p{Cc}/\\:*?"<>|]/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+/, '') // a leading dot would hide the file
    .trim()
  return `${name || 'scene'}.glb`
}

/**
 * Saves GLB bytes (7.1) at the path `choosePath` returns for the suggested name; undefined means the
 * owner cancelled. Returns the saved file's name, or null when cancelled.
 */
export async function saveGlb(
  bytes: Uint8Array,
  title: string,
  choosePath: (defaultName: string) => Promise<string | undefined>
): Promise<string | null> {
  const path = await choosePath(glbFileName(title))
  if (path === undefined) return null
  // Temp file, flush, rename: a failed save never leaves a half-written file over an older export.
  // Not built from the chosen name: a name near the 255-byte limit would make the temp name too long.
  const temp = join(dirname(path), `.${randomUUID()}.glb.tmp`)
  try {
    const handle = await open(temp, 'w')
    try {
      await handle.writeFile(bytes)
      await handle.sync()
    } finally {
      await handle.close()
    }
    await rename(temp, path)
  } catch (error) {
    await rm(temp, { force: true })
    throw error
  }
  return basename(path)
}

/** gltf-validator's error and warning counts for GLB bytes (7.2); null counts when it cannot run. */
export async function checkGlb(
  bytes: Uint8Array
): Promise<{ errors: number | null; warnings: number | null }> {
  try {
    const { issues } = await validateBytes(bytes)
    return { errors: issues.numErrors, warnings: issues.numWarnings }
  } catch (error) {
    console.error('3red: could not check the export', error)
    return { errors: null, warnings: null }
  }
}

/**
 * Saves a chat's export, then checks it and logs the check in that chat (7.2). The owner can switch
 * chats while the file is written and checked: then the check is not logged, it belongs to no shown chat.
 */
export async function exportToChat(
  bytes: Uint8Array,
  deps: {
    current(): { id: string; title: string }
    save(title: string): Promise<string | null>
    addLog(entry: {
      kind: 'export'
      name: string
      errors: number | null
      warnings: number | null
    }): void
    broadcast(event: AgentEvent): void
  }
): Promise<string | null> {
  const { id, title } = deps.current()
  const name = await deps.save(title)
  if (name === null) return null
  const check = await checkGlb(bytes)
  if (deps.current().id !== id) return name
  deps.addLog({ kind: 'export', name, ...check })
  deps.broadcast({ type: 'export', name, ...check })
  return name
}
