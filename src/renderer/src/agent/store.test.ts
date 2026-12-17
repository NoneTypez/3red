import { describe, expect, it, vi } from 'vitest'
import { emptyScene, type SceneDocument } from '../../../shared/scene'
import { createAgentStore } from './store'

const cube: SceneDocument = {
  objects: [
    {
      id: 'cube',
      name: 'Cube',
      geometry: { kind: 'box', width: 1, height: 1, depth: 1 },
      position: [0, 0.5, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      color: '#8a9a5b'
    }
  ]
}

describe('agent store', () => {
  it('starts idle with an empty feed and an empty scene', () => {
    const state = createAgentStore().getState()
    expect(state.status).toBe('idle')
    expect(state.lines).toEqual([])
    expect(state.scene).toEqual(emptyScene)
  })

  it('applies status, text, tool, error and scene events', () => {
    const store = createAgentStore()
    const { apply } = store.getState()
    apply({ type: 'status', status: 'running' })
    apply({ type: 'tool', name: 'mcp__scene__add_box' })
    apply({ type: 'scene', scene: cube })
    apply({ type: 'text', text: 'Added a cube.' })
    apply({ type: 'error', message: 'Boom' })
    apply({ type: 'status', status: 'done' })

    const state = store.getState()
    expect(state.status).toBe('done')
    expect(state.scene).toBe(cube)
    expect(state.lines.map(({ kind, text }) => [kind, text])).toEqual([
      ['tool', 'mcp__scene__add_box'],
      ['text', 'Added a cube.'],
      ['error', 'Boom']
    ])
  })

  it('gives every feed line its own id', () => {
    const store = createAgentStore()
    store.getState().apply({ type: 'text', text: 'a' })
    store.getState().apply({ type: 'text', text: 'a' })
    const [first, second] = store.getState().lines
    expect(first?.id).not.toBe(second?.id)
  })

  it('sends a prompt and adds an error line when sending fails', async () => {
    const ok = vi.fn().mockResolvedValue(undefined)
    const okStore = createAgentStore()
    await okStore.getState().send('add a cube', ok)
    expect(ok).toHaveBeenCalledWith('add a cube')
    expect(okStore.getState().lines).toEqual([])

    const failing = vi.fn().mockRejectedValue(new Error('Untrusted IPC sender'))
    const store = createAgentStore()
    await store.getState().send('add a cube', failing)
    expect(store.getState().lines.map(({ kind, text }) => [kind, text])).toEqual([
      ['error', 'Untrusted IPC sender']
    ])
  })

  it('stops the run and adds an error line when stopping fails', async () => {
    const ok = vi.fn().mockResolvedValue(undefined)
    const okStore = createAgentStore()
    await okStore.getState().stop(ok)
    expect(ok).toHaveBeenCalledOnce()
    expect(okStore.getState().lines).toEqual([])

    const failing = vi.fn().mockRejectedValue(new Error('Untrusted IPC sender'))
    const store = createAgentStore()
    await store.getState().stop(failing)
    expect(store.getState().lines.map(({ kind, text }) => [kind, text])).toEqual([
      ['error', 'Untrusted IPC sender']
    ])
  })

  it('stops once per run: no second stop until a new status arrives', async () => {
    const stopRun = vi.fn().mockResolvedValue(undefined)
    const store = createAgentStore()
    store.getState().apply({ type: 'status', status: 'running' })
    await store.getState().stop(stopRun)
    expect(store.getState().stopping).toBe(true)
    await store.getState().stop(stopRun)
    expect(stopRun).toHaveBeenCalledOnce()

    store.getState().apply({ type: 'status', status: 'stopped' })
    expect(store.getState().stopping).toBe(false)
  })

  it('allows another stop after a failed one', async () => {
    const failing = vi.fn().mockRejectedValue(new Error('Untrusted IPC sender'))
    const store = createAgentStore()
    await store.getState().stop(failing)
    expect(store.getState().stopping).toBe(false)
    await store.getState().stop(failing)
    expect(failing).toHaveBeenCalledTimes(2)
  })
})
