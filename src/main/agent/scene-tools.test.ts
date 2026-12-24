import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import type { AgentEvent } from '../../shared/ipc'
import { COMPARE_TOOL, SCENE_SERVER, SCENE_TOOL_NAMES } from './permissions'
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

  it("names the call in the scene event, so the step's log entry can keep the scene (10.1)", async () => {
    const { tools, events } = setup()
    await tools.addPrimitive.handler(box, {
      _meta: { 'claudecode/toolUseId': 'toolu_9' }
    } as never)
    expect(events).toEqual([expect.objectContaining({ type: 'scene', toolUseId: 'toolu_9' })])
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
    [{ kind: 'plane', width: 4, depth: 2 }, { kind: 'plane', width: 4, depth: 2 }, 0.01],
    [
      {
        kind: 'extrude',
        points: [
          [0, 0],
          [2, 0],
          [1, 3]
        ],
        depth: 0.2
      },
      {
        kind: 'extrude',
        points: [
          [0, 0],
          [2, 0],
          [1, 3]
        ],
        depth: 0.2
      },
      1.5
    ],
    [
      {
        kind: 'lathe',
        points: [
          [0, 0],
          [0.5, 0.2],
          [0.3, 1]
        ]
      },
      {
        kind: 'lathe',
        points: [
          [0, 0],
          [0.5, 0.2],
          [0.3, 1]
        ],
        segments: 12
      },
      0.5
    ]
  ] as const)('adds a %o resting on the grid', async (input, stored, y) => {
    const { tools } = setup()
    const result = await tools.addPrimitive.handler(
      { ...box, name: 'Part', geometry: input as Args['geometry'] },
      undefined
    )
    expect(result.isError).toBeUndefined()
    expect(result.content).toEqual([{ type: 'text', text: `Added ${stored.kind} "Part".` }])
    const [object] = tools.scene().objects
    expect(object && 'geometry' in object ? object.geometry : undefined).toEqual(stored)
    expect(object?.position).toEqual([0, y, 0])
  })

  it('refuses a lathe profile that crosses itself and says why (13.4)', async () => {
    const { tools } = setup()
    const result = await tools.addPrimitive.handler(
      {
        ...box,
        name: 'Vase',
        geometry: {
          kind: 'lathe',
          points: [
            [0, 0],
            [1, 1],
            [1, 0],
            [0, 1]
          ]
        }
      },
      undefined
    )
    expect(result.isError).toBe(true)
    expect(result.content).toEqual([
      {
        type: 'text',
        text: 'Segments 1-2 and 3-4 cross or touch; the profile must not cross itself. Nothing added.'
      }
    ])
    expect(tools.scene().objects).toEqual([])
  })

  it('refuses an outline that crosses itself and says why (13.3)', async () => {
    const { tools, events } = setup()
    const result = await tools.addPrimitive.handler(
      {
        ...box,
        name: 'Bow',
        geometry: {
          kind: 'extrude',
          points: [
            [0, 0],
            [1, 1],
            [1, 0],
            [0, 1]
          ],
          depth: 1
        }
      },
      undefined
    )
    expect(result.isError).toBe(true)
    expect(result.content).toEqual([
      {
        type: 'text',
        text: 'Edges 1-2 and 3-4 cross or touch; the outline must not cross itself. Nothing added.'
      }
    ])
    expect(tools.scene().objects).toEqual([])
    expect(events).toEqual([])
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
    expect(branches).toHaveLength(8)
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
      {
        type: 'text',
        text: 'Several objects are named "Cube"; cannot tell which one. Rename them first with rename_object and nth.'
      }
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

describe('rename_object (13.1)', () => {
  it('renames by name and emits the new scene', async () => {
    const { tools, events } = await built()
    const result = await tools.renameObject.handler(
      { name: 'crate', newName: 'Chest', nth: undefined },
      undefined
    )
    expect(result.content).toEqual([{ type: 'text', text: 'Renamed "Crate" to "Chest".' }])
    expect(tools.scene().objects.map((o) => o.name)).toEqual(['Chest', 'Lid'])
    expect(events).toEqual([{ type: 'scene', scene: tools.scene() }])
  })

  it("refuses another object's name and changes nothing", async () => {
    const { tools, events } = await built()
    const result = await tools.renameObject.handler(
      { name: 'Crate', newName: 'lid', nth: undefined },
      undefined
    )
    expect(result.isError).toBe(true)
    expect(result.content).toEqual([
      { type: 'text', text: 'An object named "Lid" already exists; pick another name.' }
    ])
    expect(events).toHaveLength(0)
  })

  it('refuses an unknown name, and nth on a name only one object has', async () => {
    const { tools } = await built()
    expect(
      (await tools.renameObject.handler({ name: 'Box', newName: 'A', nth: undefined }, undefined))
        .isError
    ).toBe(true)
    const nth = await tools.renameObject.handler({ name: 'Crate', newName: 'A', nth: 2 }, undefined)
    expect(nth.content).toEqual([
      { type: 'text', text: 'Only one object is named "Crate"; leave nth out.' }
    ])
    const first = await tools.renameObject.handler(
      { name: 'Crate', newName: 'A', nth: 1 },
      undefined
    )
    expect(first.isError).toBeUndefined()
  })

  it('makes an older scene with a shared name editable through nth', async () => {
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
    const ask = await tools.renameObject.handler(
      { name: 'Cube', newName: 'Left', nth: undefined },
      undefined
    )
    expect(ask.content).toEqual([
      { type: 'text', text: '2 objects are named "Cube"; give nth (1-2, list_objects order).' }
    ])
    const over = await tools.renameObject.handler({ name: 'Cube', newName: 'X', nth: 3 }, undefined)
    expect(over.content).toEqual([
      { type: 'text', text: 'Only 2 objects are named "Cube"; nth must be 1-2.' }
    ])
    await tools.renameObject.handler({ name: 'Cube', newName: 'Right', nth: 2 }, undefined)
    expect(tools.scene().objects.map((o) => [o.id, o.name])).toEqual([
      ['a', 'Cube'],
      ['b', 'Right']
    ])
    expect((await tools.removeObject.handler({ name: 'Cube' }, undefined)).isError).toBeUndefined()
  })
})

describe('duplicate (13.2)', () => {
  const noMove = { offset: undefined, angle: undefined, center: undefined }

  it('copies in a row as one scene change and names the copies', async () => {
    const { tools, events } = await built()
    const result = await tools.duplicate.handler(
      { name: 'crate', count: 2, ...noMove, offset: [2, 0, 0] },
      undefined
    )
    expect(result.content).toEqual([
      { type: 'text', text: 'Copied "Crate" as "Crate 2", "Crate 3".' }
    ])
    const copies = tools.scene().objects.slice(2)
    expect(copies.map((o) => [o.name, o.position[0]])).toEqual([
      ['Crate 2', 2],
      ['Crate 3', 4]
    ])
    expect(events).toEqual([{ type: 'scene', scene: tools.scene() }])
  })

  it('makes one copy by default and refuses an unknown name', async () => {
    const { tools } = await built()
    await tools.duplicate.handler({ name: 'Lid', count: undefined, ...noMove }, undefined)
    expect(tools.scene().objects.map((o) => o.name)).toEqual(['Crate', 'Lid', 'Lid 2'])
    const missing = await tools.duplicate.handler({ name: 'Box', count: 1, ...noMove }, undefined)
    expect(missing.isError).toBe(true)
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
      tools.renameObject,
      tools.duplicate,
      tools.listObjects,
      tools.setMaterial,
      tools.group,
      tools.ungroup,
      tools.setParent,
      tools.boolean,
      tools.renderView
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
    flatShading: undefined,
    texture: undefined
  }

  it('sets a texture, keeps it on a colour change and removes it with null', async () => {
    const { tools } = await built()
    const texture = { pattern: 'noise', color2: '#3a2a1a', scale: 0.5 } as const
    expect(
      (await tools.setMaterial.handler({ ...none, texture }, undefined)).isError
    ).toBeUndefined()
    expect(tools.scene().objects[0]).toMatchObject({ texture })
    await tools.setMaterial.handler({ ...none, color: '#c0c0c0' }, undefined)
    expect(tools.scene().objects[0]).toMatchObject({ color: '#c0c0c0', texture })
    await tools.setMaterial.handler({ ...none, texture: null }, undefined)
    expect(tools.scene().objects[0]).not.toHaveProperty('texture')
  })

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
    [
      'nothing to change',
      none,
      'Give at least one of color, roughness, metalness, flatShading or texture.'
    ],
    [
      'a texture with a zero scale',
      { ...none, texture: { pattern: 'noise', color2: '#000000', scale: 0 } },
      'Invalid object'
    ],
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

/** A crate at [0, 1, 0], a lid at [0, 0.01, 0] and a post at [2, 1, 0], built through add_primitive. */
async function threeParts() {
  const { tools, events } = await built()
  await tools.addPrimitive.handler({ ...box, name: 'Post', position: [2, 1, 0] }, undefined)
  events.length = 0
  return { tools, events }
}

function textOf(result: { content: readonly { type: string; text?: string }[] }) {
  return result.content[0]?.text
}

function byName(tools: ReturnType<typeof createSceneTools>, name: string) {
  return tools.scene().objects.find((o) => o.name === name)
}

describe('group', () => {
  it('puts objects into a new group at the middle of their centres; they stay where they are', async () => {
    const { tools, events } = await threeParts()
    const result = await tools.group.handler(
      { name: 'Chest', objects: ['crate', 'Post'] },
      undefined
    )

    expect(result.isError).toBeUndefined()
    expect(textOf(result)).toBe('Grouped 2 into "Chest".')
    expect(byName(tools, 'Chest')).toEqual({
      id: 'obj-4',
      name: 'Chest',
      kind: 'group',
      position: [1, 1, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1]
    })
    expect(byName(tools, 'Crate')).toMatchObject({ parent: 'obj-4', position: [-1, 0, 0] })
    expect(byName(tools, 'Post')).toMatchObject({ parent: 'obj-4', position: [1, 0, 0] })
    expect(byName(tools, 'Lid')).not.toHaveProperty('parent')
    // One scene event for the whole group.
    expect(events).toHaveLength(1)
  })

  it('keeps the rotation numbers of a turned object it groups', async () => {
    const { tools } = setup()
    await tools.addPrimitive.handler(
      { ...box, name: 'Chair', position: [0, 1, 0], rotation: [0, Math.PI, 0] },
      undefined
    )
    await tools.group.handler({ name: 'Set', objects: ['Chair'] }, undefined)
    expect(byName(tools, 'Chair')?.rotation).toEqual([0, Math.PI, 0])
  })

  it('rounds the middle to 6 places', async () => {
    const { tools } = setup()
    await tools.addPrimitive.handler({ ...box, name: 'A', position: [0, 0.3, 0] }, undefined)
    await tools.addPrimitive.handler({ ...box, name: 'B', position: [0, 0.675, 0] }, undefined)
    await tools.group.handler({ name: 'G', objects: ['A', 'B'] }, undefined)
    expect(byName(tools, 'G')?.position).toEqual([0, 0.4875, 0])
  })

  it('places the group inside the common parent of its objects', async () => {
    const { tools } = await threeParts()
    await tools.group.handler({ name: 'Chest', objects: ['Crate', 'Post'] }, undefined)
    await tools.group.handler({ name: 'Body', objects: ['Crate'] }, undefined)
    expect(byName(tools, 'Body')).toMatchObject({ parent: 'obj-4', position: [-1, 0, 0] })
    expect(byName(tools, 'Crate')).toMatchObject({ parent: 'obj-5', position: [0, 0, 0] })
  })

  it('refuses unknown, repeated or nested objects and a taken name, changing nothing', async () => {
    const { tools, events } = await threeParts()
    await tools.group.handler({ name: 'Chest', objects: ['Crate'] }, undefined)
    events.length = 0
    const cases: [string[], string, string][] = [
      [['Crate', 'Nope'], 'Box', 'No object named "Nope". Call list_objects to see the scene.'],
      [['Lid', 'lid'], 'Box', '"Lid" is listed twice.'],
      [['Chest', 'Crate'], 'Box', '"Crate" is inside "Chest"; list only "Chest".'],
      [['Lid'], 'post', 'An object named "post" already exists; pick another name.']
    ]
    for (const [objects, name, message] of cases) {
      const result = await tools.group.handler({ name, objects }, undefined)
      expect(result.isError).toBe(true)
      expect(textOf(result)).toBe(message)
    }
    expect(events).toEqual([])
    expect(tools.scene().objects).toHaveLength(4)
  })
})

describe('ungroup', () => {
  it("moves the objects up to the group's parent where they are and removes the group", async () => {
    const { tools } = await threeParts()
    await tools.group.handler({ name: 'Chest', objects: ['Crate', 'Post'] }, undefined)
    await tools.group.handler({ name: 'Body', objects: ['Crate'] }, undefined)
    await tools.transformObject.handler(
      { name: 'Chest', position: [1, 2, 0], rotation: undefined, scale: undefined },
      undefined
    )
    const result = await tools.ungroup.handler({ name: 'body' }, undefined)

    expect(textOf(result)).toBe('Ungrouped "Body".')
    expect(byName(tools, 'Body')).toBeUndefined()
    expect(byName(tools, 'Crate')).toMatchObject({ parent: 'obj-4', position: [-1, 0, 0] })
    await tools.ungroup.handler({ name: 'Chest' }, undefined)
    expect(byName(tools, 'Crate')).toMatchObject({ position: [0, 2, 0] })
    expect(byName(tools, 'Crate')).not.toHaveProperty('parent')
  })

  it('refuses an object that is not a group', async () => {
    const { tools } = await threeParts()
    const result = await tools.ungroup.handler({ name: 'Crate' }, undefined)
    expect(result.isError).toBe(true)
    expect(textOf(result)).toBe('"Crate" is not a group.')
  })
})

describe('set_parent', () => {
  it('puts an object inside another one and back into the scene, keeping it in place', async () => {
    const { tools } = await threeParts()
    const into = await tools.setParent.handler({ name: 'Lid', parent: 'Crate' }, undefined)
    expect(textOf(into)).toBe('Put "Lid" into "Crate".')
    expect(byName(tools, 'Lid')).toMatchObject({ parent: 'obj-1', position: [0, -0.99, 0] })

    const out = await tools.setParent.handler({ name: 'Lid', parent: undefined }, undefined)
    expect(textOf(out)).toBe('Put "Lid" into the scene itself.')
    expect(byName(tools, 'Lid')).toMatchObject({ position: [0, 0.01, 0] })
    expect(byName(tools, 'Lid')).not.toHaveProperty('parent')
  })

  it('carries children along when the parent moves', async () => {
    const { tools } = await threeParts()
    await tools.setParent.handler({ name: 'Lid', parent: 'Crate' }, undefined)
    await tools.transformObject.handler(
      { name: 'Crate', position: [0, 3, 0], rotation: undefined, scale: undefined },
      undefined
    )
    await tools.setParent.handler({ name: 'Lid', parent: undefined }, undefined)
    expect(byName(tools, 'Lid')).toMatchObject({ position: [0, 2.01, 0] })
  })

  it('refuses a loop and an unknown parent', async () => {
    const { tools } = await threeParts()
    await tools.setParent.handler({ name: 'Lid', parent: 'Crate' }, undefined)
    const loop = await tools.setParent.handler({ name: 'Crate', parent: 'Lid' }, undefined)
    expect(textOf(loop)).toBe('"Lid" is inside "Crate"; it cannot become its parent.')
    const unknown = await tools.setParent.handler({ name: 'Crate', parent: 'Nope' }, undefined)
    expect(unknown.isError).toBe(true)
  })
})

describe('hierarchy in the other tools', () => {
  it('removes a group with everything inside it', async () => {
    const { tools } = await threeParts()
    await tools.group.handler({ name: 'Chest', objects: ['Crate', 'Post'] }, undefined)
    const result = await tools.removeObject.handler({ name: 'Chest' }, undefined)
    expect(textOf(result)).toBe('Removed "Chest" and 2 objects inside it.')
    expect(tools.scene().objects.map((o) => o.name)).toEqual(['Lid'])
  })

  it('lists groups and parents by name, without ids', async () => {
    const { tools } = await threeParts()
    await tools.group.handler({ name: 'Chest', objects: ['Post'] }, undefined)
    const listed = JSON.parse(textOf(await tools.listObjects.handler({}, undefined)) ?? '[]')
    expect(listed.find((o: { name: string }) => o.name === 'Chest')).toEqual({
      name: 'Chest',
      kind: 'group',
      position: [2, 1, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1]
    })
    expect(listed.find((o: { name: string }) => o.name === 'Post')).toMatchObject({
      parent: 'Chest',
      position: [0, 0, 0],
      roughness: 1
    })
    expect(JSON.stringify(listed)).not.toContain('obj-')
  })

  it('refuses set_material on a group', async () => {
    const { tools } = await threeParts()
    await tools.group.handler({ name: 'Chest', objects: ['Post'] }, undefined)
    const result = await tools.setMaterial.handler(
      {
        name: 'Chest',
        color: '#000000',
        roughness: undefined,
        metalness: undefined,
        flatShading: undefined,
        texture: undefined
      },
      undefined
    )
    expect(result.isError).toBe(true)
  })

  it('tells the model that transforms are relative to the parent', () => {
    const { tools } = setup()
    expect(tools.transformObject.description).toContain('relative to its parent')
    expect(tools.listObjects.description).toContain('relative to the parent')
  })
})

describe('boolean', () => {
  async function crateAndRod(
    position: [number, number, number],
    geometry: Args['geometry'] = { kind: 'cylinder', radius: 0.2, height: 3 }
  ) {
    const { tools, events } = setup()
    await tools.addPrimitive.handler(box, undefined)
    await tools.addPrimitive.handler({ ...box, name: 'Rod', geometry, position }, undefined)
    events.length = 0
    return { tools, events }
  }

  it('cuts the tool out of the target, removes the tool and lists the recipe', async () => {
    const { tools, events } = await crateAndRod([0, 1, 0])
    const result = await tools.boolean.handler(
      { name: 'crate', tool: 'rod', operation: 'subtract' },
      undefined
    )
    expect(result.isError).toBeUndefined()
    expect(textOf(result)).toBe('Cut "Rod" out of "Crate".')
    expect(tools.scene().objects.map((o) => o.name)).toEqual(['Crate'])
    expect(events).toHaveLength(1)
    const [listed] = JSON.parse(textOf(await tools.listObjects.handler({}, undefined)) ?? '[]')
    expect(listed.geometry).toMatchObject({
      kind: 'boolean',
      base: { kind: 'box' },
      steps: [{ operation: 'subtract', geometry: { kind: 'cylinder', segments: 12 } }]
    })
  })

  it.each([
    [
      'an empty intersection',
      [5, 1, 0],
      undefined,
      'intersect',
      '"Crate" and "Rod" do not overlap, so their intersection is empty. Nothing changed.'
    ],
    [
      'a cut that leaves nothing',
      [0, 1, 0],
      { kind: 'box', width: 3, height: 3, depth: 3 },
      'subtract',
      '"Rod" covers all of "Crate": cutting it out would leave nothing. Nothing changed.'
    ],
    [
      'a cut by a tool that does not touch',
      [5, 1, 0],
      undefined,
      'subtract',
      '"Rod" does not reach into "Crate", so this would change nothing. Move "Rod" first. Nothing changed.'
    ],
    [
      'a union with a tool inside',
      [0, 1, 0],
      { kind: 'sphere', radius: 0.2 },
      'union',
      '"Rod" is entirely inside "Crate", so this would change nothing. Move "Rod" first. Nothing changed.'
    ],
    [
      'an intersection with a target inside',
      [0, 1, 0],
      { kind: 'box', width: 3, height: 3, depth: 3 },
      'intersect',
      '"Crate" is entirely inside "Rod", so this would change nothing. Move "Rod" first. Nothing changed.'
    ]
  ] as const)(
    'refuses %s and changes nothing',
    async (_, position, geometry, operation, message) => {
      const { tools, events } = await crateAndRod([...position], geometry)
      const result = await tools.boolean.handler(
        { name: 'Crate', tool: 'Rod', operation },
        undefined
      )
      expect(result.isError).toBe(true)
      expect(textOf(result)).toBe(message)
      expect(tools.scene().objects).toHaveLength(2)
      expect(events).toEqual([])
    }
  )

  it('refuses a cut by a tool that only touches a face', async () => {
    const { tools, events } = setup()
    await tools.addPrimitive.handler(
      { ...box, name: 'Plate', geometry: { kind: 'box', width: 10, height: 0.1, depth: 10 } },
      undefined
    )
    await tools.addPrimitive.handler(
      {
        ...box,
        name: 'Cutter',
        geometry: { kind: 'box', width: 4, height: 2, depth: 4 },
        position: [1.3, 1.1, 2.7],
        rotation: [0, 0.7, 0]
      },
      undefined
    )
    events.length = 0
    const result = await tools.boolean.handler(
      { name: 'Plate', tool: 'Cutter', operation: 'subtract' },
      undefined
    )
    expect(textOf(result)).toBe(
      '"Cutter" does not reach into "Plate", so this would change nothing. Move "Cutter" first. Nothing changed.'
    )
    expect(tools.scene().objects).toHaveLength(2)
    expect(events).toEqual([])
  })

  it.each([
    ['top', [0, 20.25, 0]],
    ['side', [10.25, 10, 0]]
  ] as const)(
    'refuses a small cutter touching the %s face of a large block',
    async (_, position) => {
      const { tools, events } = setup()
      await tools.addPrimitive.handler(
        { ...box, name: 'Block', geometry: { kind: 'box', width: 20, height: 20, depth: 20 } },
        undefined
      )
      await tools.addPrimitive.handler(
        {
          ...box,
          name: 'Nub',
          geometry: { kind: 'box', width: 0.5, height: 0.5, depth: 0.5 },
          position: [...position]
        },
        undefined
      )
      events.length = 0
      const result = await tools.boolean.handler(
        { name: 'Block', tool: 'Nub', operation: 'subtract' },
        undefined
      )
      expect(textOf(result)).toBe(
        '"Nub" does not reach into "Block", so this would change nothing. Move "Nub" first. Nothing changed.'
      )
      expect(events).toEqual([])
    }
  )

  it.each([
    [
      'subtract',
      '"Ring" does not reach into "Block", so this would change nothing. Move "Ring" first. Nothing changed.'
    ],
    [
      'intersect',
      '"Block" and "Ring" do not overlap, so their intersection is empty. Nothing changed.'
    ]
  ] as const)('refuses to %s a ring lying on top of a large block', async (operation, message) => {
    const { tools, events } = setup()
    await tools.addPrimitive.handler(
      { ...box, name: 'Block', geometry: { kind: 'box', width: 20, height: 20, depth: 20 } },
      undefined
    )
    await tools.addPrimitive.handler(
      {
        ...box,
        name: 'Ring',
        geometry: { kind: 'torus', radius: 1, tube: 0.2 },
        position: [0, 20.2, 0],
        rotation: [Math.PI / 2, 0, 0]
      },
      undefined
    )
    events.length = 0
    const result = await tools.boolean.handler(
      { name: 'Block', tool: 'Ring', operation },
      undefined
    )
    expect(textOf(result)).toBe(message)
    expect(tools.scene().objects).toHaveLength(2)
    expect(events).toEqual([])
  })

  it.each([
    [
      'subtract',
      '"Rod" does not reach into "Crate", so this would change nothing. Move "Rod" first. Nothing changed.'
    ],
    [
      'intersect',
      '"Crate" and "Rod" do not overlap, so their intersection is empty. Nothing changed.'
    ]
  ] as const)('refuses to %s a tool that fills a hole cut before', async (operation, message) => {
    // The second rod's faces coincide with the hole's walls: the CSG part is an open shell.
    const { tools, events } = await crateAndRod([0, 1, 0])
    await tools.boolean.handler({ name: 'Crate', tool: 'Rod', operation: 'subtract' }, undefined)
    const cut = tools.scene().objects[0]
    await tools.addPrimitive.handler(
      {
        ...box,
        name: 'Rod',
        geometry: { kind: 'cylinder', radius: 0.2, height: 3 },
        position: [0, 1, 0]
      },
      undefined
    )
    events.length = 0
    const result = await tools.boolean.handler({ name: 'Crate', tool: 'Rod', operation }, undefined)
    expect(textOf(result)).toBe(message)
    expect(tools.scene().objects[0]).toEqual(cut)
    expect(events).toEqual([])
  })

  it.each([
    [
      'union',
      '"Rod" is entirely inside "Crate", so this would change nothing. Move "Rod" first. Nothing changed.'
    ],
    [
      'subtract',
      '"Rod" covers all of "Crate": cutting it out would leave nothing. Nothing changed.'
    ],
    [
      'intersect',
      '"Crate" is entirely inside "Rod", so this would change nothing. Move "Rod" first. Nothing changed.'
    ]
  ] as const)(
    'refuses to %s a tool the same as the target in the same place',
    async (operation, message) => {
      const { tools, events } = await crateAndRod([0, 1, 0], {
        kind: 'box',
        width: 1,
        height: 2,
        depth: 1
      })
      const result = await tools.boolean.handler(
        { name: 'Crate', tool: 'Rod', operation },
        undefined
      )
      expect(result.isError).toBe(true)
      expect(textOf(result)).toBe(message)
      expect(events).toEqual([])
    }
  )

  it('keeps a small cut in a small target scaled up', async () => {
    const { tools } = setup()
    await tools.addPrimitive.handler(
      { ...box, name: 'Block', geometry: { kind: 'box', width: 0.2, height: 0.2, depth: 0.2 } },
      undefined
    )
    await tools.transformObject.handler(
      { name: 'Block', position: [0, 10, 0], rotation: undefined, scale: [100, 100, 100] },
      undefined
    )
    // The block's top is at 20; the pin dips 0.0003 into it.
    await tools.addPrimitive.handler(
      {
        ...box,
        name: 'Pin',
        geometry: { kind: 'cylinder', radius: 0.02, height: 1 },
        position: [0, 20.4997, 0]
      },
      undefined
    )
    const result = await tools.boolean.handler(
      { name: 'Block', tool: 'Pin', operation: 'subtract' },
      undefined
    )
    expect(textOf(result)).toBe('Cut "Pin" out of "Block".')
  })

  it('keeps a graze and a small cut in a large target', async () => {
    // The 1 x 2 x 1 crate rests on the grid (top at 2); the cutter dips 0.0001 into it.
    const graze = await crateAndRod([0, 3.4999, 0], { kind: 'box', width: 2, height: 3, depth: 2 })
    const grazed = await graze.tools.boolean.handler(
      { name: 'Crate', tool: 'Rod', operation: 'subtract' },
      undefined
    )
    expect(textOf(grazed)).toBe('Cut "Rod" out of "Crate".')

    const { tools } = setup()
    await tools.addPrimitive.handler(
      { ...box, name: 'Block', geometry: { kind: 'box', width: 20, height: 20, depth: 20 } },
      undefined
    )
    await tools.addPrimitive.handler(
      {
        ...box,
        name: 'Pin',
        geometry: { kind: 'cylinder', radius: 0.02, height: 1 },
        position: [0, 20, 0]
      },
      undefined
    )
    const result = await tools.boolean.handler(
      { name: 'Block', tool: 'Pin', operation: 'subtract' },
      undefined
    )
    expect(textOf(result)).toBe('Cut "Pin" out of "Block".')
  })

  it('passes on the scene error for an unknown or unfit object', async () => {
    const { tools } = await crateAndRod([0, 1, 0])
    const unknown = await tools.boolean.handler(
      { name: 'Crate', tool: 'Nope', operation: 'union' },
      undefined
    )
    expect(textOf(unknown)).toBe('No object named "Nope". Call list_objects to see the scene.')
    const self = await tools.boolean.handler(
      { name: 'Crate', tool: 'crate', operation: 'union' },
      undefined
    )
    expect(textOf(self)).toBe('"Crate" cannot be cut or joined with itself.')
  })
})

describe('render_view', () => {
  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAwAAAAMA'
  const meta = (toolUseId?: string) =>
    ({ _meta: toolUseId ? { 'claudecode/toolUseId': toolUseId } : {} }) as never

  function withShapes(snapshot = vi.fn(async () => PNG)) {
    const events: AgentEvent[] = []
    let n = 0
    const tools = createSceneTools({
      emit: (e: AgentEvent) => events.push(e),
      newId: () => `obj-${++n}`,
      snapshot
    })
    return { tools, events, snapshot }
  }

  async function addTwo(tools: ReturnType<typeof createSceneTools>) {
    await tools.addPrimitive.handler(box, undefined)
    await tools.addPrimitive.handler({ ...box, name: 'Lid' }, undefined)
    await tools.group.handler({ name: 'Chest', objects: ['Crate', 'Lid'] }, undefined)
  }

  it('returns the snapshot image and a summary, and emits it for the feed', async () => {
    const { tools, events, snapshot } = withShapes()
    await addTwo(tools)
    events.length = 0
    const result = await tools.renderView.handler({ angle: 'front' }, meta('toolu_1'))

    expect(snapshot).toHaveBeenCalledWith('front', tools.scene())
    expect(result.isError).toBeUndefined()
    expect(result.content).toEqual([
      { type: 'image', data: PNG, mimeType: 'image/png' },
      { type: 'text', text: 'View from front: 2 shapes.' }
    ])
    expect(events).toEqual([{ type: 'snapshot', toolUseId: 'toolu_1', png: PNG }])
  })

  it('looks from three-quarter by default', async () => {
    const { tools, snapshot } = withShapes()
    await addTwo(tools)
    const result = await tools.renderView.handler({ angle: undefined }, meta('toolu_1'))
    expect(snapshot).toHaveBeenCalledWith('three-quarter', tools.scene())
    expect(result.content[1]).toEqual({ type: 'text', text: 'View from three-quarter: 2 shapes.' })
  })

  it('still returns the image but emits nothing without a tool_use id', async () => {
    const { tools, events } = withShapes()
    await addTwo(tools)
    events.length = 0
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const result = await tools.renderView.handler({ angle: 'top' }, meta())
    expect(result.content[0]).toMatchObject({ type: 'image', data: PNG })
    expect(events).toEqual([])
    expect(error).toHaveBeenCalled()
    error.mockRestore()
  })

  it.each([
    ['an empty scene', async () => {}],
    [
      'a scene of groups only',
      async (tools: ReturnType<typeof createSceneTools>) => {
        await tools.addPrimitive.handler(box, undefined)
        await tools.group.handler({ name: 'Pile', objects: ['Crate'] }, undefined)
        await tools.removeObject.handler({ name: 'Crate' }, undefined)
      }
    ]
  ])('refuses %s without asking the window', async (_name, fill) => {
    const { tools, snapshot } = withShapes()
    await fill(tools)
    const result = await tools.renderView.handler({ angle: undefined }, meta('toolu_1'))
    expect(result).toEqual({
      content: [{ type: 'text', text: 'The scene is empty, so there is nothing to show.' }],
      isError: true
    })
    expect(snapshot).not.toHaveBeenCalled()
  })

  it('refuses when the window cannot take the snapshot, and changes nothing', async () => {
    const { tools, events } = withShapes(
      vi.fn(async () => {
        throw new Error('timeout')
      })
    )
    await addTwo(tools)
    const before = tools.scene()
    events.length = 0
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const result = await tools.renderView.handler({ angle: 'left' }, meta('toolu_1'))
    expect(result).toEqual({
      content: [{ type: 'text', text: 'The 3D view could not take a snapshot. Nothing changed.' }],
      isError: true
    })
    expect(tools.scene()).toBe(before)
    expect(events).toEqual([])
    error.mockRestore()
  })

  it('tells the model which side each angle shows', () => {
    const { tools } = withShapes()
    expect(tools.renderView.description).toContain('front looks at the +Z side')
  })
})

describe('compare_reference', () => {
  const args = { verdict: 'differs' as const, notes: 'The lid is too flat.' }

  it('is served only when the request has a reference picture', () => {
    expect(setup().tools.served).not.toContain('compare_reference')
    const withReference = createSceneTools({ emit: () => {}, reference: true })
    expect(withReference.served.at(-1)).toBe('compare_reference')
  })

  it('notes the verdict when there is a reference and changes nothing', async () => {
    const events: AgentEvent[] = []
    const tools = createSceneTools({ emit: (e) => events.push(e), reference: true })
    const result = await tools.compareReference.handler(args, {})
    expect(result).not.toHaveProperty('isError')
    expect(result.content).toEqual([{ type: 'text', text: 'Noted: differs.' }])
    expect(events).toEqual([])
  })

  it('is served by the scene server under COMPARE_TOOL', () => {
    const { tools } = setup()
    expect(`mcp__${SCENE_SERVER}__${tools.compareReference.name}`).toBe(COMPARE_TOOL)
  })
})
