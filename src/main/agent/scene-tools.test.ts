import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { AgentEvent } from '../../shared/ipc'
import { SCENE_SERVER, SCENE_TOOL_NAMES } from './permissions'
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
  color: '#8a9a5b',
  roughness: undefined,
  metalness: undefined,
  flatShading: undefined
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
      color: '#8a9a5b',
      roughness: 1,
      metalness: 0,
      flatShading: true
    }
    expect(tools.scene().objects).toEqual([added])
    expect(events).toEqual([{ type: 'scene', scene: { objects: [added] } }])
    expect(result.isError).toBeUndefined()
    expect(result.content).toEqual([{ type: 'text', text: 'Added box "Crate".' }])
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
    expect(result.content).toEqual([{ type: 'text', text: `Added ${stored.kind} "Part".` }])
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

/** A scene with a crate and a lid, built through add_primitive. */
async function built() {
  const { tools, events } = setup()
  await tools.addPrimitive.handler(box, undefined)
  await tools.addPrimitive.handler(
    { ...box, name: 'Lid', geometry: { kind: 'plane', width: 1, depth: 1 } },
    undefined
  )
  events.length = 0
  return { tools, events }
}

describe('unique names', () => {
  it('refuses a second object with the same name and leaves the scene unchanged', async () => {
    const { tools, events } = await built()
    const result = await tools.addPrimitive.handler({ ...box, name: 'crate' }, undefined)
    expect(result.isError).toBe(true)
    expect(result.content).toEqual([
      { type: 'text', text: 'An object named "crate" already exists; pick another name.' }
    ])
    expect(tools.scene().objects).toHaveLength(2)
    expect(events).toHaveLength(0)
  })
})

describe('transform_object', () => {
  it('sets the given values by name, keeps the rest and emits the new scene', async () => {
    const { tools, events } = await built()
    const result = await tools.transformObject.handler(
      { name: ' crate', position: [2, 0.5, -1], rotation: undefined, scale: [1, 0.5, 1] },
      undefined
    )
    expect(result.isError).toBeUndefined()
    expect(result.content).toEqual([{ type: 'text', text: 'Transformed "Crate".' }])
    const crate = tools.scene().objects[0]
    expect(crate).toMatchObject({
      name: 'Crate',
      position: [2, 0.5, -1],
      rotation: [0, 0, 0],
      scale: [1, 0.5, 1]
    })
    expect(events).toEqual([{ type: 'scene', scene: tools.scene() }])
  })

  it('rotates only', async () => {
    const { tools } = await built()
    await tools.transformObject.handler(
      { name: 'Lid', position: undefined, rotation: [1.57, 0, 0], scale: undefined },
      undefined
    )
    expect(tools.scene().objects[1]).toMatchObject({
      rotation: [1.57, 0, 0],
      position: [0, 0.01, 0],
      scale: [1, 1, 1]
    })
  })

  it.each([
    [
      'nothing to change',
      { name: 'Crate', position: undefined, rotation: undefined, scale: undefined },
      'Give at least one of position, rotation or scale.'
    ],
    [
      'an unknown name',
      { name: 'Chest', position: [0, 0, 0], rotation: undefined, scale: undefined },
      'No object named "Chest". Call list_objects to see the scene.'
    ],
    [
      'a zero scale',
      { name: 'Crate', position: undefined, rotation: undefined, scale: [1, 0, 1] },
      'Invalid object'
    ]
  ] as const)(
    'returns %s to the agent and leaves the scene unchanged',
    async (_, args, message) => {
      const { tools, events } = await built()
      const before = tools.scene()
      const result = await tools.transformObject.handler(
        args as Parameters<typeof tools.transformObject.handler>[0],
        undefined
      )
      expect(result.isError).toBe(true)
      expect((result.content[0] as { text: string }).text).toContain(message)
      expect(tools.scene()).toBe(before)
      expect(events).toHaveLength(0)
    }
  )

  it('refuses to guess between objects that share a name in an older scene', async () => {
    const cube = {
      name: 'Cube',
      geometry: { kind: 'box', width: 1, height: 1, depth: 1 },
      position: [0, 0.5, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      color: '#8a9a5b'
    } as const
    const tools = createSceneTools({
      emit: () => {},
      initial: {
        objects: [
          { ...cube, id: 'a' },
          { ...cube, id: 'b' }
        ]
      }
    })
    const result = await tools.removeObject.handler({ name: 'Cube' }, undefined)
    expect(result.isError).toBe(true)
    expect(result.content).toEqual([
      { type: 'text', text: 'Several objects are named "Cube"; cannot tell which one.' }
    ])
    expect(tools.scene().objects).toHaveLength(2)
  })
})

describe('remove_object', () => {
  it('removes the object by name and emits the new scene', async () => {
    const { tools, events } = await built()
    const result = await tools.removeObject.handler({ name: 'CRATE' }, undefined)
    expect(result.isError).toBeUndefined()
    expect(result.content).toEqual([{ type: 'text', text: 'Removed "Crate".' }])
    expect(tools.scene().objects.map((o) => o.name)).toEqual(['Lid'])
    expect(events).toEqual([{ type: 'scene', scene: tools.scene() }])
  })

  it('returns an unknown name to the agent', async () => {
    const { tools, events } = await built()
    const result = await tools.removeObject.handler({ name: 'Chest' }, undefined)
    expect(result.isError).toBe(true)
    expect(tools.scene().objects).toHaveLength(2)
    expect(events).toHaveLength(0)
  })

  it('frees the name for a new object', async () => {
    const { tools } = await built()
    await tools.removeObject.handler({ name: 'Crate' }, undefined)
    const result = await tools.addPrimitive.handler(box, undefined)
    expect(result.isError).toBeUndefined()
  })
})

describe('list_objects', () => {
  it('says when the scene is empty', async () => {
    const { tools } = setup()
    const result = await tools.listObjects.handler({}, undefined)
    expect(result.content).toEqual([{ type: 'text', text: 'The scene is empty.' }])
  })

  it('lists every object without ids and changes nothing', async () => {
    const { tools, events } = await built()
    const result = await tools.listObjects.handler({}, undefined)
    const listed = JSON.parse((result.content[0] as { text: string }).text)
    expect(listed).toEqual(tools.scene().objects.map(({ id: _id, ...rest }) => rest))
    expect(listed[0]).toEqual({
      name: 'Crate',
      geometry: { kind: 'box', width: 1, height: 2, depth: 1 },
      position: [0, 1, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      color: '#8a9a5b',
      roughness: 1,
      metalness: 0,
      flatShading: true
    })
    expect(events).toHaveLength(0)
  })
})

describe('the scene server', () => {
  it('serves exactly the whitelisted tools', () => {
    const { tools } = setup()
    const names = [
      tools.addPrimitive,
      tools.transformObject,
      tools.removeObject,
      tools.listObjects,
      tools.setMaterial
    ].map((t) => `mcp__${SCENE_SERVER}__${t.name}`)
    expect(names).toEqual(SCENE_TOOL_NAMES)
  })

  it('tells the model that rotation and scale are about the centre', () => {
    const { tools } = setup()
    expect(tools.transformObject.description).toContain(
      "Rotation and scale are about the object's centre"
    )
    expect(tools.transformObject.description).toContain('unless you also set position')
  })

  it('marks no transform field readOnly, so the model may set them', () => {
    const { tools } = setup()
    const json = JSON.stringify(z.toJSONSchema(z.object(tools.transformObject.inputSchema)))
    expect(json).not.toContain('readOnly')
  })
})

describe('material on add_primitive', () => {
  it('stores the given material fields', async () => {
    const { tools } = setup()
    await tools.addPrimitive.handler(
      { ...box, roughness: 0.3, metalness: 1, flatShading: false },
      undefined
    )
    expect(tools.scene().objects[0]).toMatchObject({
      roughness: 0.3,
      metalness: 1,
      flatShading: false
    })
  })
})

describe('set_material', () => {
  type MaterialArgs = Parameters<ReturnType<typeof createSceneTools>['setMaterial']['handler']>[0]
  const none: MaterialArgs = {
    name: 'Crate',
    color: undefined,
    roughness: undefined,
    metalness: undefined,
    flatShading: undefined
  }

  it('sets the given fields by name, keeps the rest and emits the new scene', async () => {
    const { tools, events } = await built()
    const result = await tools.setMaterial.handler(
      { ...none, name: 'crate', color: '#c0c0c0', metalness: 1, flatShading: false },
      undefined
    )
    expect(result.isError).toBeUndefined()
    expect(result.content).toEqual([{ type: 'text', text: 'Set the material of "Crate".' }])
    expect(tools.scene().objects[0]).toMatchObject({
      color: '#c0c0c0',
      roughness: 1,
      metalness: 1,
      flatShading: false
    })
    expect(events).toEqual([{ type: 'scene', scene: tools.scene() }])
  })

  it.each([
    ['nothing to change', none, 'Give at least one of color, roughness, metalness or flatShading.'],
    [
      'an unknown name',
      { ...none, name: 'Chest', roughness: 0.5 },
      'No object named "Chest". Call list_objects to see the scene.'
    ],
    ['a roughness above 1', { ...none, roughness: 1.5 }, 'Invalid object']
  ] as const)(
    'returns %s to the agent and leaves the scene unchanged',
    async (_, args, message) => {
      const { tools, events } = await built()
      const before = tools.scene()
      const result = await tools.setMaterial.handler(args, undefined)
      expect(result.isError).toBe(true)
      expect((result.content[0] as { text: string }).text).toContain(message)
      expect(tools.scene()).toBe(before)
      expect(events).toHaveLength(0)
    }
  )

  it('lists the default material for an object saved before 4.3', async () => {
    const tools = createSceneTools({
      emit: () => {},
      initial: {
        objects: [
          {
            id: 'a',
            name: 'Cube',
            geometry: { kind: 'box', width: 1, height: 1, depth: 1 },
            position: [0, 0.5, 0],
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
            color: '#8a9a5b'
          }
        ]
      }
    })
    const result = await tools.listObjects.handler({}, undefined)
    const [listed] = JSON.parse((result.content[0] as { text: string }).text)
    expect(listed).toMatchObject({ roughness: 1, metalness: 0, flatShading: true })
  })

  it('tells the model a left-out field keeps its value here, and takes the default on add', () => {
    const { tools } = setup()
    type Described = { properties: Record<string, { description: string }> }
    const set = z.toJSONSchema(z.object(tools.setMaterial.inputSchema)) as unknown as Described
    const add = z.toJSONSchema(z.object(tools.addPrimitive.inputSchema)) as unknown as Described
    for (const field of ['roughness', 'metalness', 'flatShading']) {
      expect(set.properties[field]?.description).toContain('left out keeps the current value')
      expect(set.properties[field]?.description).not.toContain('default')
      expect(add.properties[field]?.description).toContain('default')
    }
  })

  it('marks no field readOnly, so the model may set them', () => {
    const { tools } = setup()
    const json = JSON.stringify(z.toJSONSchema(z.object(tools.setMaterial.inputSchema)))
    expect(json).not.toContain('readOnly')
  })
})
