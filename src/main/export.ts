import { randomUUID } from 'node:crypto'
import { open, rename, rm } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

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
