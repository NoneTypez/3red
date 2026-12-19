import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { AgentEvent } from '../../shared/ipc'
import { createSceneTools } from './scene-tools'

function setup() {
  const events: AgentEvent[] = []
  let n = 0
  const tools = createSceneTools({
    emit: (e: AgentEvent) => events.push(e),
    newId: () => `obj-${++n}`
  })
  return { tools, events }
}

type Args = Parameters<ReturnType<typeof createSceneTools>['addPrimitive']['handler']>[0]

const box: Args = {
  name: 'Crate',
  geometry: { kind: 'box', width: 1, height: 2, depth: 1 },
  position: undefined,
  rotation: undefined,
  color: '#8a9a5b'
}

describe('add_primitive', () => {
  it('adds a box resting on the grid and emits the new scene', async () => {
    const { tools, events } = setup()
    const result = await tools.addPrimitive.handler(box, undefined)

    const added = {
      id: 'obj-1',
      name: 'Crate',
      geometry: { kind: 'box', width: 1, height: 2, depth: 1 },
      position: [0, 1, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      color: '#8a9a5b'
    }
    expect(tools.scene().objects).toEqual([added])
    expect(events).toEqual([{ type: 'scene', scene: { objects: [added] } }])
    expect(result.isError).toBeUndefined()
    expect(result.content).toEqual([{ type: 'text', text: 'Added box "Crate" with id "obj-1".' }])
  })

  // One case per primitive: the stored geometry (default segments filled in) and the resting height.
  it.each([
    [{ kind: 'sphere', radius: 0.5 }, { kind: 'sphere', radius: 0.5, segments: 12 }, 0.5],
    [
      { kind: 'cylinder', radius: 0.3, height: 2, segments: 6 },
      { kind: 'cylinder', radius: 0.3, height: 2, segments: 6 },
      1
    ],
    [
      { kind: 'cone', radius: 1, height: 3 },
      { kind: 'cone', radius: 1, height: 3, segments: 12 },
      1.5
    ],
    [
      { kind: 'torus', radius: 1, tube: 0.25 },
      { kind: 'torus', radius: 1, tube: 0.25, segments: 12 },
      1.25
    ],
    [{ kind: 'plane', width: 4, depth: 2 }, { kind: 'plane', width: 4, depth: 2 }, 0.01]
  ] as const)('adds a %o resting on the grid', async (input, stored, y) => {
    const { tools } = setup()
    const result = await tools.addPrimitive.handler(
      { ...box, name: 'Part', geometry: input as Args['geometry'] },
      undefined
    )
    expect(result.isError).toBeUndefined()
    expect(result.content).toEqual([
      { type: 'text', text: `Added ${stored.kind} "Part" with id "obj-1".` }
    ])
    const [object] = tools.scene().objects
    expect(object?.geometry).toEqual(stored)
    expect(object?.position).toEqual([0, y, 0])
  })

  it('uses the given position and rotation', async () => {
    const { tools } = setup()
    await tools.addPrimitive.handler(
      { ...box, position: [2, 0, -1], rotation: [0, 1.5, 0] },
      undefined
    )
    expect(tools.scene().objects[0]).toMatchObject({ position: [2, 0, -1], rotation: [0, 1.5, 0] })
  })

  it('returns an invalid shape to the agent and leaves the scene unchanged', async () => {
    const { tools, events } = setup()
    const result = await tools.addPrimitive.handler(
      { ...box, geometry: { kind: 'sphere', radius: 1, segments: 2 } },
      undefined
    )
    expect(result.isError).toBe(true)
    expect(JSON.stringify(result.content)).toContain('Invalid object')
    expect(tools.scene().objects).toHaveLength(0)
    expect(events).toHaveLength(0)
  })

  it('returns a scene error to the agent and leaves the scene unchanged', async () => {
    const events: AgentEvent[] = []
    const tools = createSceneTools({ emit: (e: AgentEvent) => events.push(e), newId: () => 'same' })
    await tools.addPrimitive.handler(box, undefined)
    const result = await tools.addPrimitive.handler(box, undefined)

    expect(result.isError).toBe(true)
    expect(result.content).toEqual([
      { type: 'text', text: 'An object with id "same" already exists.' }
    ])
    expect(tools.scene().objects).toHaveLength(1)
    expect(events).toHaveLength(1)
  })

  it('still reports success when the scene event cannot be sent', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const tools = createSceneTools({
      emit: () => {
        throw new Error('Object has been destroyed')
      },
      newId: () => 'obj-1'
    })
    const result = await tools.addPrimitive.handler(box, undefined)

    expect(result.isError).toBeUndefined()
    expect(tools.scene().objects).toHaveLength(1)
    expect(error).toHaveBeenCalledOnce()
    error.mockRestore()
  })

  it('is served by the in-process scene MCP server', () => {
    const { tools } = setup()
    expect(tools.server).toMatchObject({ type: 'sdk', name: 'scene' })
  })

  it('has an input schema the SDK can turn into JSON Schema, one branch per shape', () => {
    const { tools } = setup()
    const json = z.toJSONSchema(z.object(tools.addPrimitive.inputSchema)) as unknown as {
      required: string[]
      properties: { geometry: { oneOf?: unknown[]; anyOf?: unknown[] } }
    }
    expect(json.required).toEqual(['name', 'geometry', 'color'])
    const branches = json.properties.geometry.oneOf ?? json.properties.geometry.anyOf
    expect(branches).toHaveLength(6)
  })

  it('validates the input against the shape of each kind', () => {
    const { tools } = setup()
    const input = z.object(tools.addPrimitive.inputSchema)
    expect(
      input.safeParse({ ...box, geometry: { kind: 'cone', radius: 1, height: 1 } }).success
    ).toBe(true)
    // A sphere has no height; a torus needs its tube; unknown kinds are refused.
    expect(
      input.safeParse({ ...box, geometry: { kind: 'sphere', radius: 1, height: 1 } }).success
    ).toBe(false)
    expect(input.safeParse({ ...box, geometry: { kind: 'torus', radius: 1 } }).success).toBe(false)
    expect(input.safeParse({ ...box, geometry: { kind: 'capsule', radius: 1 } }).success).toBe(
      false
    )
  })

  it('promises a resting default only for unrotated shapes', () => {
    const { tools } = setup()
    const json = z.toJSONSchema(z.object(tools.addPrimitive.inputSchema)) as unknown as {
      properties: { position: { description: string } }
    }
    expect(json.properties.position.description).toContain('resting on the grid when unrotated')
    expect(json.properties.position.description).toContain('Give a position when you rotate')
  })

  it('marks no input field readOnly, so the model may set position and rotation', () => {
    const { tools } = setup()
    const json = JSON.stringify(z.toJSONSchema(z.object(tools.addPrimitive.inputSchema)))
    expect(json).not.toContain('readOnly')
  })
})
