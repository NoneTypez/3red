import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { validateBytes } from 'gltf-validator'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { checkGlb, exportFileName, exportToChat, saveExport } from './export'

vi.mock('gltf-validator', async (original) => ({
  validateBytes: vi.fn((await original<typeof import('gltf-validator')>()).validateBytes)
}))

describe('exportFileName', () => {
  it('names the file after the chat, without characters a file name cannot hold', () => {
    expect(exportFileName('Treasure chest', 'glb')).toBe('Treasure chest.glb')
    expect(exportFileName('a/b: c?\n"d"', 'glb')).toBe('a b c d.glb')
    expect(exportFileName('..hidden', 'glb')).toBe('hidden.glb')
  })

  it('ends in the format (9.1)', () => {
    expect(exportFileName('Chest', 'obj')).toBe('Chest.obj')
    expect(exportFileName('', 'stl')).toBe('scene.stl')
  })

  it('falls back to "scene" for a chat with no usable title', () => {
    expect(exportFileName('', 'glb')).toBe('scene.glb')
    expect(exportFileName(' /:. ', 'glb')).toBe('scene.glb')
  })
})

describe('saveExport', () => {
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
    const name = await saveExport(bytes, 'Chest', 'glb', async (defaultName) => {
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
    await saveExport(bytes, 'Chest', 'glb', async () => path)
    expect(await readFile(path, 'utf8')).toBe('glTF data')
    expect(await saveExport(bytes, 'Chest', 'glb', async () => undefined)).toBeNull()
  })

  it('saves under a name at the 255-byte limit', async () => {
    const path = join(dir, `${'a'.repeat(251)}.glb`)
    await saveExport(bytes, 'Chest', 'glb', async () => path)
    expect(await readFile(path, 'utf8')).toBe('glTF data')
  })

  it('throws and leaves no temp file when the folder cannot be written', async () => {
    await expect(
      saveExport(bytes, 'Chest', 'glb', async () => join(dir, 'missing', 'chest.glb'))
    ).rejects.toThrow()
    expect(await readdir(dir)).toEqual([])
  })
})

/** The smallest valid GLB: the header, then a JSON chunk with only the asset version. */
function minimalGlb(): Uint8Array {
  const json = new TextEncoder().encode(
    JSON.stringify({ asset: { version: '2.0' } }).padEnd(28, ' ')
  )
  const bytes = new Uint8Array(20 + json.length)
  const view = new DataView(bytes.buffer)
  bytes.set(new TextEncoder().encode('glTF'), 0)
  view.setUint32(4, 2, true)
  view.setUint32(8, bytes.length, true)
  view.setUint32(12, json.length, true)
  view.setUint32(16, 0x4e4f534a, true) // 'JSON'
  bytes.set(json, 20)
  return bytes
}

describe('checkGlb (7.2)', () => {
  it('counts no errors for a valid GLB and the errors of a broken one', async () => {
    expect(await checkGlb(minimalGlb())).toEqual({ errors: 0, warnings: 0 })
    const broken = await checkGlb(new TextEncoder().encode('glTF garbage here'))
    expect(broken.errors).toBeGreaterThan(0)
  })

  it('gives null counts when the validator cannot run', async () => {
    vi.mocked(validateBytes).mockRejectedValueOnce(new Error('boom'))
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    expect(await checkGlb(minimalGlb())).toEqual({ errors: null, warnings: null })
  })
})

describe('exportToChat (7.2)', () => {
  const setup = (save: (title: string) => Promise<string | null>) => {
    let chat = { id: 'a', title: 'Chest' }
    const deps = {
      current: () => chat,
      save: vi.fn(save),
      addLog: vi.fn(),
      broadcast: vi.fn()
    }
    return { deps, switchTo: (id: string) => (chat = { id, title: '' }) }
  }

  it('logs and broadcasts the check in the chat it came from', async () => {
    const { deps } = setup(async () => 'Chest.glb')
    expect(await exportToChat('glb', minimalGlb(), deps)).toBe('Chest.glb')
    expect(deps.save).toHaveBeenCalledWith('Chest')
    const check = { name: 'Chest.glb', errors: 0, warnings: 0 }
    expect(deps.addLog).toHaveBeenCalledWith({ kind: 'export', ...check })
    expect(deps.broadcast).toHaveBeenCalledWith({ type: 'export', ...check })
  })

  it('logs an OBJ or STL without counts: nothing checks them (9.1)', async () => {
    vi.mocked(validateBytes).mockClear()
    const { deps } = setup(async () => 'Chest.stl')
    expect(await exportToChat('stl', new Uint8Array(134), deps)).toBe('Chest.stl')
    expect(validateBytes).not.toHaveBeenCalled()
    expect(deps.addLog).toHaveBeenCalledWith({ kind: 'export', name: 'Chest.stl' })
    expect(deps.broadcast).toHaveBeenCalledWith({ type: 'export', name: 'Chest.stl' })
  })

  it('logs nothing when the dialog was cancelled', async () => {
    const { deps } = setup(async () => null)
    expect(await exportToChat('glb', minimalGlb(), deps)).toBeNull()
    expect(deps.addLog).not.toHaveBeenCalled()
    expect(deps.broadcast).not.toHaveBeenCalled()
  })

  it('logs nothing in another chat the owner switched to meanwhile', async () => {
    const { deps, switchTo } = setup(async () => {
      switchTo('b')
      return 'Chest.glb'
    })
    expect(await exportToChat('glb', minimalGlb(), deps)).toBe('Chest.glb')
    expect(deps.addLog).not.toHaveBeenCalled()
    expect(deps.broadcast).not.toHaveBeenCalled()
  })
})
