import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { glbFileName, saveGlb } from './export'

describe('glbFileName', () => {
  it('names the file after the chat, without characters a file name cannot hold', () => {
    expect(glbFileName('Treasure chest')).toBe('Treasure chest.glb')
    expect(glbFileName('a/b: c?\n"d"')).toBe('a b c d.glb')
    expect(glbFileName('..hidden')).toBe('hidden.glb')
  })

  it('falls back to "scene" for a chat with no usable title', () => {
    expect(glbFileName('')).toBe('scene.glb')
    expect(glbFileName(' /:. ')).toBe('scene.glb')
  })
})

describe('saveGlb', () => {
  let dir: string
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), '3red-export-'))
  })
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })
  const bytes = new TextEncoder().encode('glTF data')

  it('writes the bytes at the chosen path, offered under the chat title', async () => {
    const path = join(dir, 'chest.glb')
    let offered = ''
    const name = await saveGlb(bytes, 'Chest', async (defaultName) => {
      offered = defaultName
      return path
    })
    expect(offered).toBe('Chest.glb')
    expect(name).toBe('chest.glb')
    expect(await readFile(path, 'utf8')).toBe('glTF data')
    expect(await readdir(dir)).toEqual(['chest.glb'])
  })

  it('replaces an older export and returns null when the owner cancels', async () => {
    const path = join(dir, 'chest.glb')
    await writeFile(path, 'old')
    await saveGlb(bytes, 'Chest', async () => path)
    expect(await readFile(path, 'utf8')).toBe('glTF data')
    expect(await saveGlb(bytes, 'Chest', async () => undefined)).toBeNull()
  })

  it('saves under a name at the 255-byte limit', async () => {
    const path = join(dir, `${'a'.repeat(251)}.glb`)
    await saveGlb(bytes, 'Chest', async () => path)
    expect(await readFile(path, 'utf8')).toBe('glTF data')
  })

  it('throws and leaves no temp file when the folder cannot be written', async () => {
    await expect(
      saveGlb(bytes, 'Chest', async () => join(dir, 'missing', 'chest.glb'))
    ).rejects.toThrow()
    expect(await readdir(dir)).toEqual([])
  })
})
