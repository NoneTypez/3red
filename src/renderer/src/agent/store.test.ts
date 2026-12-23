import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk'
import { describe, expect, it, vi } from 'vitest'
import { toEvents } from '../../../main/agent/events'
import { createAgentRunner } from '../../../main/agent/run'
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

  it('adds a saved export as a feed line, also during a run (7.2)', () => {
    const store = createAgentStore()
    const { apply } = store.getState()
    apply({ type: 'export', name: 'crate.glb', errors: 2, warnings: null })
    expect(store.getState().lines).toEqual([
      expect.objectContaining({ kind: 'export', text: 'crate.glb', errors: 2, warnings: null })
    ])
    // An OBJ or STL export has no counts (9.1).
    apply({ type: 'export', name: 'crate.obj' })
    expect(store.getState().lines[1]).toEqual(
      expect.objectContaining({ kind: 'export', text: 'crate.obj', errors: undefined })
    )
  })

  it('applies status, text, tool, error and scene events', () => {
    const store = createAgentStore()
    const { apply } = store.getState()
    apply({ type: 'status', status: 'running' })
    apply({ type: 'tool', name: 'mcp__scene__add_primitive' })
    apply({ type: 'scene', scene: cube })
    apply({ type: 'text', text: 'Added a cube.' })
    apply({ type: 'error', message: 'Boom' })
    apply({ type: 'status', status: 'done' })

    const state = store.getState()
    expect(state.status).toBe('done')
    expect(state.scene).toBe(cube)
    expect(state.lines.map(({ kind, text }) => [kind, text])).toEqual([
      ['tool', 'mcp__scene__add_primitive'],
      ['text', 'Added a cube.'],
      ['error', 'Boom']
    ])
  })

  describe('the end of a run', () => {
    function timed() {
      let clock = 1_000
      const store = createAgentStore({ now: () => clock })
      return { store, apply: store.getState().apply, advance: (ms: number) => (clock += ms) }
    }
    const shown = (store: ReturnType<typeof createAgentStore>) =>
      store.getState().lines.map(({ kind, text, runMs }) => [kind, text, runMs])

    it('times tool calls from the run start and keeps their target and shape', () => {
      const { store, apply, advance } = timed()
      apply({ type: 'tool', name: 'Skill' })
      apply({ type: 'status', status: 'running' })
      advance(5_000)
      apply({ type: 'tool', name: 'mcp__scene__add_primitive', target: 'Lid', shape: 'box' })
      const [outside, inside] = store.getState().lines
      expect(outside).toMatchObject({ kind: 'tool', text: 'Skill' })
      expect(outside).not.toHaveProperty('runMs')
      expect(outside).not.toHaveProperty('shape')
      expect(inside).toMatchObject({ kind: 'tool', runMs: 5_000, target: 'Lid', shape: 'box' })
    })

    it('publishes the run start, its first line and the last run time', () => {
      const { store, apply, advance } = timed()
      apply({ type: 'text', text: 'before' })
      expect(store.getState()).toMatchObject({ runStartedAt: null, runFirstLineId: null })
      apply({ type: 'status', status: 'running' })
      expect(store.getState()).toMatchObject({ runStartedAt: 1_000, runFirstLineId: 1 })
      advance(69_000)
      apply({ type: 'status', status: 'done' })
      expect(store.getState()).toMatchObject({
        runStartedAt: null,
        runFirstLineId: null,
        lastRunFirstLineId: 1,
        lastRunMs: 69_000
      })
      // Another chat has no run time of its own yet.
      apply({
        type: 'conversation',
        id: 'b0000000-0000-4000-8000-000000000000',
        messages: [],
        log: []
      })
      expect(store.getState()).toMatchObject({ lastRunMs: null, lastRunFirstLineId: null })
    })

    it('adds a stopped line with the run time', () => {
      const { store, apply, advance } = timed()
      apply({ type: 'status', status: 'running' })
      advance(41_500)
      apply({ type: 'status', status: 'stopped' })
      expect(shown(store)).toEqual([['stopped', '', 41_500]])
    })

    it('turns the last error of a failed run into the reason of its failed line', () => {
      const { store, apply, advance } = timed()
      apply({ type: 'status', status: 'running' })
      apply({ type: 'error', message: 'first' })
      apply({ type: 'error', message: 'Login expired' })
      advance(3_000)
      apply({ type: 'status', status: 'error' })
      expect(shown(store)).toEqual([
        ['error', 'first', undefined],
        ['failed', 'Login expired', 3_000]
      ])
    })

    it('closes a run that hit the limit with a failed line, like an error', () => {
      const { store, apply, advance } = timed()
      apply({ type: 'status', status: 'running' })
      apply({ type: 'error', message: 'Limit reached' })
      advance(43_000)
      apply({ type: 'status', status: 'limit' })
      expect(store.getState()).toMatchObject({ status: 'limit', lastRunMs: 43_000 })
      expect(shown(store)).toEqual([['failed', 'Limit reached', 43_000]])
    })

    it('closes a run the limit refused with a limit line carrying the reset time (5.7)', () => {
      const { store, apply, advance } = timed()
      apply({ type: 'status', status: 'running' })
      apply({ type: 'limit', status: 'rejected', resetsAt: 1797801000 })
      apply({ type: 'error', message: 'Limit reached' })
      advance(43_000)
      apply({ type: 'status', status: 'limit' })
      expect(shown(store)).toEqual([['limit', '', 43_000]])
      expect(store.getState().lines[0]).toMatchObject({ resetsAt: 1797801000 })
    })

    it('closes input until the reset across a chat switch, and a new run clears it (5.7)', () => {
      const { store, apply } = timed()
      apply({ type: 'status', status: 'running' })
      apply({ type: 'limit', status: 'rejected', resetsAt: 1797801000 })
      apply({ type: 'status', status: 'limit' })
      expect(store.getState().closedUntil).toBe(1797801000)
      apply({
        type: 'conversation',
        id: 'b0000000-0000-4000-8000-000000000000',
        messages: [],
        log: []
      })
      expect(store.getState()).toMatchObject({ status: 'idle', closedUntil: 1797801000 })
      apply({ type: 'status', status: 'running' })
      expect(store.getState().closedUntil).toBeNull()
    })

    it('keeps input open and adds no limit line when a rejected run still ends done (5.2)', () => {
      const { store, apply } = timed()
      apply({ type: 'status', status: 'running' })
      apply({ type: 'limit', status: 'rejected', resetsAt: 1797801000 })
      apply({ type: 'status', status: 'done' })
      expect(store.getState().closedUntil).toBeNull()
      expect(shown(store)).toEqual([])
    })

    it('keeps input open after a run the limit refused without a reset time', () => {
      const { store, apply } = timed()
      apply({ type: 'status', status: 'running' })
      apply({ type: 'status', status: 'limit' })
      expect(store.getState().closedUntil).toBeNull()
    })

    it('keeps the run open while waiting for an answer', () => {
      const { store, apply, advance } = timed()
      apply({ type: 'status', status: 'running' })
      advance(10_000)
      apply({ type: 'status', status: 'waiting' })
      expect(store.getState()).toMatchObject({
        status: 'waiting',
        runStartedAt: 1_000,
        runFirstLineId: 0,
        lastRunMs: null
      })
      apply({ type: 'status', status: 'running' })
      advance(5_000)
      apply({ type: 'status', status: 'stopped' })
      expect(shown(store)).toEqual([['stopped', '', 15_000]])
    })

    it('keeps a waiting status when the conversation arrives (reload during a run)', () => {
      const { store, apply } = timed()
      apply({ type: 'status', status: 'waiting' })
      apply({
        type: 'conversation',
        id: 'b0000000-0000-4000-8000-000000000000',
        messages: [],
        log: []
      })
      expect(store.getState()).toMatchObject({ status: 'waiting', runStartedAt: 1_000 })
    })

    it('counts from the first running status, not from a repeated one', () => {
      const { store, apply, advance } = timed()
      apply({ type: 'status', status: 'running' })
      advance(10_000)
      apply({ type: 'status', status: 'running' })
      advance(5_000)
      apply({ type: 'status', status: 'stopped' })
      expect(shown(store)).toEqual([['stopped', '', 15_000]])
    })

    it('adds no line for a done run, or for an end status without a run seen', () => {
      const { store, apply } = timed()
      apply({ type: 'status', status: 'stopped' })
      apply({ type: 'status', status: 'running' })
      apply({ type: 'status', status: 'done' })
      apply({ type: 'status', status: 'error' })
      expect(shown(store)).toEqual([])
    })

    it('shows an error outside a run at once', () => {
      const { store, apply } = timed()
      apply({ type: 'error', message: 'Could not save the conversation: disk full' })
      expect(shown(store)).toEqual([
        ['error', 'Could not save the conversation: disk full', undefined]
      ])
    })

    it('shows a failed stop during a run at once, not at the end of the run', async () => {
      const { store, apply } = timed()
      apply({ type: 'status', status: 'running' })
      await store.getState().stop(() => Promise.reject(new Error('Untrusted IPC sender')))
      expect(shown(store)).toEqual([['error', 'Untrusted IPC sender', undefined]])
    })
  })

  it('gives every feed line its own id', () => {
    const store = createAgentStore()
    store.getState().apply({ type: 'text', text: 'a' })
    store.getState().apply({ type: 'text', text: 'a' })
    const [first, second] = store.getState().lines
    expect(first?.id).not.toBe(second?.id)
  })

  it('sends a reference image with the prompt and shows it on the line (8.1)', async () => {
    const ok = vi.fn().mockResolvedValue(undefined)
    const store = createAgentStore()
    const image = { mediaType: 'image/png' as const, bytes: Uint8Array.from([0x89, 0x50]) }
    await store.getState().send('like this', ok, image)
    expect(ok).toHaveBeenCalledWith('like this', image)
    expect(store.getState().lines[0]?.image).toEqual({ url: expect.stringMatching(/^blob:/) })
  })

  it('keeps the image file of a restored message on its line (8.1)', () => {
    const store = createAgentStore()
    const image = {
      file: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f.7d9e2f10-3b4c-4a5d-8e6f-7a8b9c0d1e2f.png',
      mediaType: 'image/png' as const
    }
    store.getState().apply({
      type: 'conversation',
      id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f',
      messages: [{ role: 'user', text: 'like this', at: '2026-12-23T10:00:00.000Z', image }],
      log: []
    })
    expect(store.getState().lines[0]).toMatchObject({ kind: 'user', text: 'like this', image })
  })

  it('adds an error line on request, such as a refused attachment (8.1)', () => {
    const store = createAgentStore()
    store.getState().addError('No')
    expect(store.getState().lines.map(({ kind, text }) => [kind, text])).toEqual([['error', 'No']])
  })

  it('sends a prompt and adds an error line when sending fails', async () => {
    const ok = vi.fn().mockResolvedValue(undefined)
    const okStore = createAgentStore()
    await okStore.getState().send('add a cube', ok)
    expect(ok).toHaveBeenCalledWith('add a cube', undefined)
    expect(okStore.getState().lines.map(({ kind, text }) => [kind, text])).toEqual([
      ['user', 'add a cube']
    ])

    const failing = vi.fn().mockRejectedValue(new Error('Untrusted IPC sender'))
    const store = createAgentStore()
    await store.getState().send('add a cube', failing)
    expect(store.getState().lines.map(({ kind, text }) => [kind, text])).toEqual([
      ['user', 'add a cube'],
      ['error', 'Untrusted IPC sender']
    ])
  })

  it('starts with no conversation and an empty list', () => {
    const state = createAgentStore().getState()
    expect(state.conversationId).toBeNull()
    expect(state.conversations).toEqual([])
  })

  it('shows an opened conversation: its messages replace the feed', () => {
    const store = createAgentStore()
    const { apply } = store.getState()
    apply({ type: 'tool', name: 'mcp__scene__add_primitive' })
    apply({
      type: 'conversation',
      id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f',
      messages: [
        { role: 'user', text: 'add a cube', at: '2026-12-19T20:00:00.000Z' },
        { role: 'assistant', text: 'Added a cube.', at: '2026-12-19T20:00:03.000Z' }
      ],
      log: []
    })
    const state = store.getState()
    expect(state.conversationId).toBe('0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f')
    expect(state.lines.map(({ kind, text }) => [kind, text])).toEqual([
      ['user', 'add a cube'],
      ['text', 'Added a cube.']
    ])
    expect(new Set(state.lines.map((line) => line.id)).size).toBe(2)
  })

  it("keeps a request's confirmed prompt on its line (6.4)", () => {
    const store = createAgentStore()
    store.getState().apply({
      type: 'conversation',
      id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f',
      messages: [
        { role: 'user', text: 'cube', at: '2026-12-19T20:00:00.000Z', prompt: '## Goal\nA cube' },
        { role: 'user', text: 'old request', at: '2026-12-19T20:00:01.000Z' }
      ],
      log: []
    })
    expect(store.getState().lines.map(({ kind, prompt }) => [kind, prompt])).toEqual([
      ['user', '## Goal\nA cube'],
      ['user', undefined]
    ])
  })

  it.each(['done', 'stopped', 'error'] as const)(
    'resets a finished run status (%s) to idle when another conversation opens',
    (status) => {
      const store = createAgentStore()
      store.getState().apply({ type: 'status', status })
      store.getState().apply({
        type: 'conversation',
        id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f',
        messages: [],
        log: []
      })
      expect(store.getState().status).toBe('idle')
    }
  )

  it('keeps a running status when the conversation arrives (reload during a run)', () => {
    const store = createAgentStore()
    store.getState().apply({ type: 'status', status: 'running' })
    store.getState().apply({
      type: 'conversation',
      id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f',
      messages: [],
      log: []
    })
    expect(store.getState().status).toBe('running')
  })

  it('does not count restored rows as steps of the run going on during a reload', () => {
    const store = createAgentStore()
    store.getState().apply({ type: 'status', status: 'running' })
    store.getState().apply({
      type: 'conversation',
      id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f',
      messages: [{ role: 'user', text: 'add a crate', at: '2026-12-19T20:00:00.000Z' }],
      log: [{ kind: 'tool', after: 1, runMs: 120, name: 'mcp__scene__add_primitive' }]
    })
    const { lines, runFirstLineId } = store.getState()
    expect(lines).toHaveLength(2)
    expect(lines.every(({ id }) => runFirstLineId !== null && id < runFirstLineId)).toBe(true)
  })

  it('keeps the sidebar list from conversations events', () => {
    const store = createAgentStore()
    const list = [
      {
        id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f',
        title: 'add a cube',
        updatedAt: '2026-12-19T20:00:00.000Z'
      }
    ]
    store.getState().apply({ type: 'conversations', list })
    expect(store.getState().conversations).toEqual(list)
  })

  it('reports a failed switch as an error line', async () => {
    const store = createAgentStore()
    const failing = vi.fn().mockRejectedValue(new Error('Wait for the agent run to end'))
    await store.getState().switchTo(failing)
    expect(failing).toHaveBeenCalledOnce()
    expect(store.getState().lines.map(({ kind, text }) => [kind, text])).toEqual([
      ['error', 'Wait for the agent run to end']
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

describe('render_view snapshots (4.6)', () => {
  const VIEW = 'mcp__scene__render_view'
  const dataUrl = (png: string) => `data:image/png;base64,${png}`

  function running() {
    const store = createAgentStore()
    store.getState().apply({ type: 'status', status: 'running' })
    return store
  }
  const toolLines = (store: ReturnType<typeof createAgentStore>) =>
    store.getState().lines.filter((line) => line.kind === 'tool')

  it('attaches a snapshot that comes after its line', () => {
    const store = running()
    store.getState().apply({ type: 'tool', name: VIEW, angle: 'front', toolUseId: 'a' })
    store.getState().apply({ type: 'snapshot', toolUseId: 'a', png: 'AAA' })
    expect(toolLines(store)).toMatchObject([
      { text: VIEW, angle: 'front', toolUseId: 'a', snapshot: dataUrl('AAA') }
    ])
  })

  it('attaches a snapshot that comes before its line', () => {
    const store = running()
    store.getState().apply({ type: 'snapshot', toolUseId: 'a', png: 'AAA' })
    expect(toolLines(store)).toEqual([])
    store.getState().apply({ type: 'tool', name: VIEW, angle: 'top', toolUseId: 'a' })
    expect(toolLines(store)).toMatchObject([{ angle: 'top', snapshot: dataUrl('AAA') }])
  })

  it("never gives a refused call's line the next call's snapshot", () => {
    const store = running()
    store.getState().apply({ type: 'tool', name: VIEW, angle: 'front', toolUseId: 'refused' })
    store.getState().apply({ type: 'tool', name: VIEW, angle: 'left', toolUseId: 'b' })
    store.getState().apply({ type: 'snapshot', toolUseId: 'b', png: 'BBB' })
    const [refused, taken] = toolLines(store)
    expect(refused?.snapshot).toBeUndefined()
    expect(taken?.snapshot).toBe(dataUrl('BBB'))
  })

  it('drops a waiting snapshot when the run ends, and ignores one after it', () => {
    const store = running()
    store.getState().apply({ type: 'snapshot', toolUseId: 'a', png: 'AAA' })
    store.getState().apply({ type: 'status', status: 'done' })
    store.getState().apply({ type: 'status', status: 'running' })
    store.getState().apply({ type: 'tool', name: VIEW, angle: 'front', toolUseId: 'a' })
    store.getState().apply({ type: 'status', status: 'done' })
    store.getState().apply({ type: 'snapshot', toolUseId: 'late', png: 'CCC' })
    store.getState().apply({ type: 'tool', name: VIEW, toolUseId: 'late' })
    expect(toolLines(store).map((line) => line.snapshot)).toEqual([undefined, undefined])
  })
})

describe('agent store restoring the action log', () => {
  it("keeps compare_reference's verdict and notes, live and restored (8.2)", () => {
    const COMPARE = 'mcp__scene__compare_reference'
    const store = createAgentStore()
    store.getState().apply({ type: 'status', status: 'running' })
    store
      .getState()
      .apply({ type: 'tool', name: COMPARE, verdict: 'differs', notes: 'Lid too flat.' })
    expect(store.getState().lines.at(-1)).toMatchObject({
      kind: 'tool',
      text: COMPARE,
      verdict: 'differs',
      notes: 'Lid too flat.'
    })
    store.getState().apply({
      type: 'conversation',
      id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f',
      messages: [{ role: 'user', text: 'a chest like this', at: '2026-12-23T10:00:00.000Z' }],
      log: [
        { kind: 'tool', after: 1, runMs: 900, name: COMPARE, verdict: 'matches', notes: 'Close.' }
      ]
    })
    expect(store.getState().lines.at(-1)).toMatchObject({
      kind: 'tool',
      text: COMPARE,
      verdict: 'matches',
      notes: 'Close.'
    })
  })

  it('marks steps that changed the scene and adds rollback lines, live and restored (10.2)', () => {
    const ADD = 'mcp__scene__add_primitive'
    const store = createAgentStore()
    store.getState().apply({ type: 'status', status: 'running' })
    store.getState().apply({ type: 'tool', name: ADD, target: 'Crate', toolUseId: 'toolu_a' })
    store.getState().apply({ type: 'tool', name: ADD, target: 'Lid', toolUseId: 'toolu_b' })
    store.getState().apply({ type: 'scene', scene: { objects: [] }, toolUseId: 'toolu_a' })
    const restorable = () =>
      store
        .getState()
        .lines.filter((line) => line.kind === 'tool')
        .map((line) => line.restorable === true)
    expect(restorable()).toEqual([true, false])
    store.getState().apply({ type: 'status', status: 'done' })
    store.getState().apply({ type: 'rollback', toolUseId: 'toolu_a' })
    expect(store.getState().lines.at(-1)).toMatchObject({ kind: 'rollback', toolUseId: 'toolu_a' })

    store.getState().apply({
      type: 'conversation',
      id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f',
      messages: [{ role: 'user', text: 'a crate', at: '2026-12-23T10:00:00.000Z' }],
      log: [
        {
          kind: 'tool',
          after: 1,
          runMs: 1,
          name: ADD,
          scene: { objects: [] },
          toolUseId: 'toolu_a'
        },
        { kind: 'tool', after: 1, runMs: 2, name: 'mcp__scene__list_objects' },
        { kind: 'rollback', after: 1, toolUseId: 'toolu_a' }
      ]
    })
    const lines = store.getState().lines.slice(-3)
    expect(lines[0]).toMatchObject({ kind: 'tool', toolUseId: 'toolu_a', restorable: true })
    expect(lines[0]).not.toHaveProperty('scene')
    expect(lines[1]).not.toHaveProperty('restorable')
    expect(lines[2]).toMatchObject({ kind: 'rollback', toolUseId: 'toolu_a' })
  })

  it('places log rows after the message they followed, in file order', () => {
    const store = createAgentStore()
    store.getState().apply({
      type: 'conversation',
      id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f',
      messages: [
        { role: 'user', text: 'add a crate', at: '2026-12-19T20:00:00.000Z' },
        { role: 'assistant', text: 'Added a crate.', at: '2026-12-19T20:00:03.000Z' }
      ],
      log: [
        {
          kind: 'tool',
          after: 1,
          runMs: 120,
          name: 'mcp__scene__add_primitive',
          target: 'Crate',
          shape: 'box'
        },
        { kind: 'tool', after: 1, runMs: 450, name: 'mcp__scene__render_view', angle: 'top' },
        { kind: 'failed', after: 2, runMs: 900, reason: 'Login expired' },
        { kind: 'limit', after: 2, runMs: 950, resetsAt: 1797801000 },
        { kind: 'stopped', after: 9, runMs: 50 },
        { kind: 'export', after: 9, name: 'crate.glb', errors: 0, warnings: 1 }
      ]
    })
    const { lines } = store.getState()
    expect(lines.map(({ kind, text, runMs }) => [kind, text, runMs])).toEqual([
      ['user', 'add a crate', undefined],
      ['tool', 'mcp__scene__add_primitive', 120],
      ['tool', 'mcp__scene__render_view', 450],
      ['text', 'Added a crate.', undefined],
      ['failed', 'Login expired', 900],
      ['limit', '', 950],
      ['stopped', '', 50],
      ['export', 'crate.glb', undefined]
    ])
    expect(lines[7]).toMatchObject({ errors: 0, warnings: 1 })
    expect(lines[5]).toMatchObject({ resetsAt: 1797801000 })
    expect(lines[1]).toMatchObject({ target: 'Crate', shape: 'box' })
    expect(lines[2]).toMatchObject({ angle: 'top' })
    expect(lines[2]).not.toHaveProperty('snapshot')
    expect(new Set(lines.map(({ id }) => id)).size).toBe(lines.length)
  })
})

describe('subagents (5.3)', () => {
  const agentCall = { type: 'tool', name: 'Agent', toolUseId: 'toolu_agent' } as const
  const started = {
    type: 'task',
    taskId: 'task_1',
    status: 'running',
    description: 'Build the lid',
    toolUseId: 'toolu_agent'
  } as const

  function running() {
    const clock = { now: 1000 }
    const store = createAgentStore({ now: () => clock.now })
    const { apply } = store.getState()
    apply({ type: 'status', status: 'running' })
    apply(agentCall)
    return { store, apply, clock }
  }

  it('adds a row when the task of an Agent call of this run starts', () => {
    const { store, apply, clock } = running()
    clock.now = 1200
    apply(started)
    expect(store.getState().subagents).toEqual([
      {
        taskId: 'task_1',
        toolUseId: 'toolu_agent',
        name: 'Build the lid',
        status: 'running',
        startedAt: 1200
      }
    ])
  })

  it('ignores a task no Agent call of this run started (ambient tasks)', () => {
    const { store, apply } = running()
    apply({ ...started, toolUseId: 'toolu_other' })
    apply({ type: 'task', taskId: 'task_2', status: 'running', description: 'Housekeeping' })
    apply({ type: 'task', taskId: 'task_3', status: 'completed' })
    expect(store.getState().subagents).toEqual([])
  })

  it("takes the subagent's last tool call as its step", () => {
    const { store, apply } = running()
    apply(started)
    apply({ type: 'tool', name: 'mcp__scene__list_objects', parentToolUseId: 'toolu_agent' })
    apply({
      type: 'tool',
      name: 'mcp__scene__add_primitive',
      target: 'Lid',
      shape: 'box',
      parentToolUseId: 'toolu_agent'
    })
    apply({ type: 'tool', name: 'mcp__scene__render_view', angle: 'front' })
    const { subagents, lines } = store.getState()
    expect(lines.find((line) => line.id === subagents[0].stepLineId)).toMatchObject({
      text: 'mcp__scene__add_primitive',
      target: 'Lid',
      parentToolUseId: 'toolu_agent'
    })
  })

  it.each([
    ['completed', 'done'],
    ['failed', 'error'],
    ['stopped', 'stopped']
  ] as const)('shows a %s task as %s with its end time', (taskStatus, status) => {
    const { store, apply, clock } = running()
    apply(started)
    clock.now = 5000
    apply({ type: 'task', taskId: 'task_1', status: taskStatus })
    expect(store.getState().subagents[0]).toMatchObject({ status, endedAt: 5000 })
  })

  it('marks a subagent still running at the end of the run as stopped', () => {
    const { store, apply, clock } = running()
    apply(started)
    clock.now = 3000
    apply({ type: 'status', status: 'stopped' })
    expect(store.getState().subagents[0]).toMatchObject({ status: 'stopped', endedAt: 3000 })
  })

  it('keeps the list after the run and clears it when the next run starts', () => {
    const { store, apply } = running()
    apply(started)
    apply({ type: 'task', taskId: 'task_1', status: 'completed' })
    apply({ type: 'status', status: 'done' })
    expect(store.getState().subagents).toHaveLength(1)
    apply({ type: 'status', status: 'running' })
    expect(store.getState().subagents).toEqual([])
  })

  it('the recorded subagent run gives one builder row, done, on its add_primitive step', () => {
    const store = createAgentStore()
    const { apply } = store.getState()
    apply({ type: 'status', status: 'running' })
    const fixture = join(import.meta.dirname, '../../../main/agent/fixtures/subagent-run.jsonl')
    for (const line of readFileSync(fixture, 'utf8').trim().split('\n'))
      for (const event of toEvents(JSON.parse(line) as SDKMessage).events) apply(event)
    apply({ type: 'status', status: 'done' })
    const { subagents, lines } = store.getState()
    expect(subagents).toHaveLength(1)
    expect(subagents[0]).toMatchObject({ name: 'Add Crate cube', status: 'done' })
    expect(lines.find((line) => line.id === subagents[0].stepLineId)?.target).toBe('Crate')
    // The subagent's own report to the agent is not a chat line.
    expect(lines.filter((line) => line.kind === 'text')).toHaveLength(1)
  })

  it('the recorded run stopped while the builder works ends with the builder row stopped (5.6)', async () => {
    const clock = { now: 1000 }
    const store = createAgentStore({ now: () => clock.now })
    const fixture = join(
      import.meta.dirname,
      '../../../main/agent/fixtures/stopped-subagent-run.jsonl'
    )
    const messages = readFileSync(fixture, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as SDKMessage)
    // The runner, not toEvents, hides the stopped run's error result: replay through it.
    let stopped = false
    const runner = createAgentRunner({
      start: () =>
        Object.assign(
          (async function* () {
            for (const message of messages) {
              // The stop must land before the result, as live: the runner then hides its error.
              if (message.type === 'result') {
                stopped = true
                void runner.stop()
              }
              yield message
            }
          })(),
          { interrupt: vi.fn(async () => {}), close: vi.fn() }
        ),
      emit: (event) => store.getState().apply(event)
    })
    clock.now = 2000
    await runner.run('build a chest')

    expect(stopped).toBe(true)
    const { subagents, lines } = store.getState()
    expect(subagents).toHaveLength(1)
    expect(subagents[0]).toMatchObject({ status: 'stopped', endedAt: 2000 })
    expect(lines.filter((line) => line.kind === 'error')).toEqual([])
    expect(lines.at(-1)).toMatchObject({ kind: 'stopped' })
  })

  it('clears the list when the chat changes', () => {
    const { store, apply } = running()
    apply(started)
    apply({
      type: 'conversation',
      id: '00000000-0000-4000-8000-000000000000',
      messages: [],
      log: []
    })
    expect(store.getState().subagents).toEqual([])
  })
})

describe('agent questions (5.4)', () => {
  const ID = '9d0c2b1a-4e5f-4a6b-8c7d-0e1f2a3b4c5d'
  const option = (label: string) => ({ label, description: '' })
  const lock = {
    question: 'What kind of lock?',
    header: 'Lock',
    options: [option('Hasp'), option('Padlock'), option('None')]
  }
  const parts = {
    question: 'Which parts?',
    header: 'Parts',
    options: [option('Hasp'), option('Padlock'), option('Straps')],
    multiSelect: true
  }

  function asked(questions: (typeof lock | typeof parts)[]) {
    const store = createAgentStore()
    store.getState().apply({ type: 'status', status: 'running' })
    store.getState().apply({ type: 'question', id: ID, questions })
    store.getState().apply({ type: 'status', status: 'waiting' })
    const send = vi.fn(async () => {})
    return { store, send }
  }

  it('holds the question the agent asked', () => {
    const { store } = asked([lock])
    expect(store.getState().question).toEqual({
      id: ID,
      questions: [lock],
      index: 0,
      picks: [],
      answers: [],
      chosen: [],
      answered: false,
      afterLine: null,
      beforePrompt: true
    })
  })

  it('remembers the last line before the question, so the chat shows it in place', () => {
    const store = createAgentStore()
    store.getState().apply({ type: 'status', status: 'running' })
    store.getState().apply({ type: 'tool', name: 'AskUserQuestion' })
    const last = store.getState().lines.at(-1)?.id
    store.getState().apply({ type: 'question', id: ID, questions: [lock] })
    expect(store.getState().question?.afterLine).toBe(last)
  })

  it('answers a single-choice question with the picked label, once', () => {
    const { store, send } = asked([lock])
    store.getState().pick(1, send)
    store.getState().pick(0, send)
    expect(send).toHaveBeenCalledOnce()
    expect(send).toHaveBeenCalledWith(ID, ['Padlock'])
    expect(store.getState().question).toMatchObject({ answered: true, chosen: [[1]] })
  })

  it('opens the card again with the error line when the answer could not be sent', async () => {
    const { store } = asked([lock, lock])
    const send = vi.fn(async () => {
      throw new Error('Not sent')
    })
    store.getState().pick(0, send)
    store.getState().answerText('My own lock', send)
    await vi.waitFor(() => expect(store.getState().lines.at(-1)?.text).toBe('Not sent'))
    expect(store.getState().question).toMatchObject({
      answered: false,
      index: 0,
      answers: [],
      chosen: []
    })
  })

  it('moves to the next question and sends all answers after the last', () => {
    const { store, send } = asked([lock, lock])
    store.getState().pick(0, send)
    expect(store.getState().question?.index).toBe(1)
    expect(send).not.toHaveBeenCalled()
    store.getState().answerText('  A brass one ', send)
    expect(send).toHaveBeenCalledWith(ID, ['Hasp', 'A brass one'])
  })

  it('toggles picks of a multi-choice question and sends them joined', () => {
    const { store, send } = asked([parts])
    store.getState().pick(2, send)
    store.getState().pick(1, send)
    store.getState().pick(2, send)
    store.getState().pick(0, send)
    expect(store.getState().question?.picks).toEqual([1, 0])
    expect(send).not.toHaveBeenCalled()
    store.getState().submitPicks(send)
    expect(send).toHaveBeenCalledWith(ID, ['Hasp, Padlock'])
  })

  it('does not send empty picks or empty text', () => {
    const { store, send } = asked([parts])
    store.getState().submitPicks(send)
    store.getState().answerText('   ', send)
    expect(send).not.toHaveBeenCalled()
  })

  it('shows a failed answer as an error line', async () => {
    const { store } = asked([lock])
    store.getState().pick(0, async () => {
      throw new Error('No main')
    })
    await vi.waitFor(() => expect(store.getState().lines.at(-1)?.text).toBe('No main'))
  })

  it('keeps the answered card after the run and clears it on the next prompt', async () => {
    const { store, send } = asked([lock])
    store.getState().pick(0, send)
    store.getState().apply({ type: 'status', status: 'done' })
    expect(store.getState().question?.answered).toBe(true)
    await store.getState().send('next', async () => {})
    expect(store.getState().question).toBeNull()
  })

  it('keeps the question when a reloaded window gets the conversation during the wait', () => {
    const { store } = asked([lock])
    store.getState().apply({
      type: 'conversation',
      id: ID,
      messages: [{ role: 'user', text: 'Chest', at: '2026-12-21T10:00:00.000Z' }],
      log: []
    })
    expect(store.getState().question?.id).toBe(ID)
    // The card follows the restored chat instead of standing above it.
    expect(store.getState().question?.afterLine).toBe(store.getState().lines.at(-1)?.id)
  })

  it('drops the question with the chat when no run goes on', () => {
    const { store, send } = asked([lock])
    store.getState().pick(0, send)
    store.getState().apply({ type: 'status', status: 'stopped' })
    store.getState().apply({ type: 'conversation', id: ID, messages: [], log: [] })
    expect(store.getState().question).toBeNull()
  })
})

describe('limit and run cost (5.5)', () => {
  const otherChat = {
    type: 'conversation' as const,
    id: '00000000-0000-4000-8000-000000000000',
    messages: [],
    log: []
  }
  const limit = (utilization: number) => ({
    type: 'limit' as const,
    status: 'allowed' as const,
    fiveHour: { utilization }
  })

  it('keeps the last limit event across chat switches', () => {
    const store = createAgentStore()
    const { apply } = store.getState()
    apply(limit(0.2))
    apply(limit(0.42))
    apply(otherChat)
    expect(store.getState().limit).toEqual(limit(0.42))
  })

  it('shows the cost of the last run until the next one starts', () => {
    const store = createAgentStore()
    const { apply } = store.getState()
    expect(store.getState().runCostUsd).toBeNull()
    apply({ type: 'status', status: 'running' })
    apply({ type: 'usage', costUsd: 0.4213, durationMs: 1 })
    apply({ type: 'status', status: 'done' })
    expect(store.getState().runCostUsd).toBe(0.4213)
    apply({ type: 'status', status: 'running' })
    expect(store.getState().runCostUsd).toBeNull()
  })

  it('drops the cost on a chat switch', () => {
    const store = createAgentStore()
    const { apply } = store.getState()
    apply({ type: 'status', status: 'running' })
    apply({ type: 'usage', costUsd: 0.4213, durationMs: 1 })
    apply({ type: 'status', status: 'done' })
    apply(otherChat)
    expect(store.getState().runCostUsd).toBeNull()
  })

  it('reads the limit and the cost from the recorded run', () => {
    const store = createAgentStore()
    const { apply } = store.getState()
    apply({ type: 'status', status: 'running' })
    const fixture = join(import.meta.dirname, '../../../main/agent/fixtures/scene-run.jsonl')
    for (const line of readFileSync(fixture, 'utf8').trim().split('\n'))
      for (const event of toEvents(JSON.parse(line) as SDKMessage).events) apply(event)
    apply({ type: 'status', status: 'done' })
    const { limit: last, runCostUsd } = store.getState()
    expect(last?.fiveHour?.utilization).toBe(0.42)
    expect(runCostUsd).toBeGreaterThan(0)
  })
})

describe('prompt card (6.2)', () => {
  const ID = '9d0c2b1a-4e5f-4a6b-8c7d-0e1f2a3b4c5d'
  const chat = (messages: { role: 'user'; text: string; at: string }[]) =>
    ({ type: 'conversation', id: ID, messages, log: [] }) as const
  const asked = { role: 'user', text: 'Chest', at: '2026-12-22T10:00:00.000Z' } as const

  function carded() {
    const store = createAgentStore()
    const { apply } = store.getState()
    apply({ type: 'status', status: 'formatting' })
    apply(chat([asked]))
    apply({ type: 'prompt', id: ID, prompt: '## Goal\nA chest', assumptions: 'Assumptions: 1 m' })
    apply({ type: 'status', status: 'confirm' })
    return store
  }

  it('keeps formatting and confirm when the chat arrives (a reload sends it after the status)', () => {
    const store = createAgentStore()
    store.getState().apply({ type: 'status', status: 'formatting' })
    store.getState().apply(chat([asked]))
    expect(store.getState().status).toBe('formatting')
    const shown = carded()
    shown.getState().apply(chat([asked]))
    expect(shown.getState().status).toBe('confirm')
    expect(shown.getState().promptCard?.id).toBe(ID)
  })

  it('shows the card after the last line and does not start the run timer', () => {
    const store = carded()
    expect(store.getState().promptCard).toEqual({
      id: ID,
      prompt: '## Goal\nA chest',
      assumptions: 'Assumptions: 1 m',
      afterLine: store.getState().lines.at(-1)?.id,
      confirmed: false
    })
    expect(store.getState().runStartedAt).toBeNull()
  })

  it('sends the confirmed text once and dims the card', async () => {
    const store = carded()
    const send = vi.fn(async () => {})
    await store.getState().confirmPrompt('## Goal\nA chest', send)
    await store.getState().confirmPrompt('## Goal\nA chest', send)
    expect(send).toHaveBeenCalledOnce()
    expect(send).toHaveBeenCalledWith(ID, '## Goal\nA chest')
    expect(store.getState().promptCard?.confirmed).toBe(true)
  })

  it('shows the text that ran on the confirmed card, and the formatted one again when not sent', async () => {
    const store = carded()
    await store.getState().confirmPrompt('## Goal\nA chest, lid open', async () => {})
    expect(store.getState().promptCard?.prompt).toBe('## Goal\nA chest, lid open')
    const failed = carded()
    await failed.getState().confirmPrompt('edited', async () => {
      throw new Error('No main')
    })
    expect(failed.getState().promptCard?.prompt).toBe('## Goal\nA chest')
  })

  it('opens the card again when the confirm could not be sent', async () => {
    const store = carded()
    await store.getState().confirmPrompt('go', async () => {
      throw new Error('No main')
    })
    expect(store.getState().promptCard?.confirmed).toBe(false)
    expect(store.getState().lines.at(-1)?.text).toBe('No main')
  })

  it('drops the card with the chat when no run goes on, and on the next formatting', async () => {
    const store = carded()
    await store.getState().confirmPrompt('go', async () => {})
    store.getState().apply({ type: 'status', status: 'running' })
    store.getState().apply({ type: 'status', status: 'done' })
    expect(store.getState().promptCard?.confirmed).toBe(true)
    store.getState().apply(chat([]))
    expect(store.getState().promptCard).toBeNull()
    const next = carded()
    next.getState().apply({ type: 'status', status: 'idle' })
    next.getState().apply({ type: 'status', status: 'formatting' })
    expect(next.getState().promptCard).toBeNull()
  })

  it('drops a waiting card when Stop ends it', () => {
    const store = carded()
    store.getState().apply({ type: 'status', status: 'idle' })
    expect(store.getState().promptCard).toBeNull()
  })
  it("waits on byte-prompt's question without starting a run, and shows it above the card (6.3)", () => {
    const store = createAgentStore()
    const { apply } = store.getState()
    apply({ type: 'status', status: 'formatting' })
    apply(chat([asked]))
    const question = {
      question: 'What kind of chest?',
      header: 'Chest',
      options: [
        { label: 'Wooden', description: 'Planks' },
        { label: 'Metal', description: 'Plates' }
      ]
    }
    apply({ type: 'question', id: ID, questions: [question] })
    apply({ type: 'status', status: 'waiting' })
    expect(store.getState().runStartedAt).toBeNull()
    expect(store.getState().question?.beforePrompt).toBe(true)
    apply({ type: 'status', status: 'formatting' })
    apply({ type: 'prompt', id: ID, prompt: '## Goal\nA chest', assumptions: '' })
    apply({ type: 'status', status: 'confirm' })
    const { runStartedAt, lastRunMs, lines } = store.getState()
    expect({ runStartedAt, lastRunMs, kinds: lines.map((line) => line.kind) }).toEqual({
      runStartedAt: null,
      lastRunMs: null,
      kinds: ['user']
    })
    // The agent's own question after the confirm goes below the card, as in 5.4.
    apply({ type: 'status', status: 'running' })
    apply({ type: 'question', id: ID, questions: [question] })
    expect(store.getState().question?.beforePrompt).toBe(false)
    expect(store.getState().runStartedAt).not.toBeNull()
  })

  it("keeps no run time when a reloaded window waited on byte-prompt's question (6.3)", () => {
    const store = createAgentStore()
    const { apply } = store.getState()
    // A reload sends `formatting` before the question's `waiting` (main's syncWindow); then Stop.
    apply({ type: 'status', status: 'formatting' })
    apply({ type: 'status', status: 'waiting' })
    apply({ type: 'status', status: 'idle' })
    const { runStartedAt, lastRunMs, lines } = store.getState()
    expect({ runStartedAt, lastRunMs, lines }).toEqual({
      runStartedAt: null,
      lastRunMs: null,
      lines: []
    })
  })
})
