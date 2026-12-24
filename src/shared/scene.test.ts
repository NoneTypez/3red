import { describe, expect, it } from 'vitest'
import {
  applySceneAction,
  emptyScene,
  findObjectByName,
  type Geometry,
  type GroupObject,
  isGroup,
  type MeshObject,
  materialOf,
  minorSegments,
  objectsNamed,
  type PrimitiveGeometry,
  restingHeight,
  SceneActionError,
  type SceneDocument,
  sceneDocumentSchema,
  subtreeIds,
  texturePatterns
} from './scene'

function box(id: string, overrides: Partial<MeshObject> = {}): MeshObject {
  return {
    id,
    name: `Box ${id}`,
    geometry: { kind: 'box', width: 1, height: 2, depth: 3 },
    position: [0, 1, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    color: '#8a9a5b',
    ...overrides
  }
}

describe('emptyScene', () => {
  it('has no objects', () => {
    expect(emptyScene.objects).toEqual([])
  })
})

describe('applySceneAction: add', () => {
  it('appends the object and keeps the order', () => {
    const one = applySceneAction(emptyScene, { type: 'add', object: box('a') })
    const two = applySceneAction(one, { type: 'add', object: box('b') })
    expect(two.objects.map((o) => o.id)).toEqual(['a', 'b'])
    expect(two.objects[1]).toEqual(box('b'))
  })

  it('does not mutate the previous document', () => {
    const before: SceneDocument = { objects: [box('a')] }
    const snapshot = structuredClone(before)
    applySceneAction(before, { type: 'add', object: box('b') })
    expect(before).toEqual(snapshot)
  })

  it('rejects a duplicate id', () => {
    const doc = applySceneAction(emptyScene, { type: 'add', object: box('a') })
    expect(() => applySceneAction(doc, { type: 'add', object: box('a') })).toThrow(SceneActionError)
  })

  it('rejects an invalid object', () => {
    for (const invalid of [
      box('a', { geometry: { kind: 'box', width: 0, height: 1, depth: 1 } }),
      box('a', { position: [0, Number.NaN, 0] }),
      box('a', { scale: [1, 0, 1] }),
      box('a', { color: 'green' }),
      box('a', { name: '' }),
      box(''),
      box('a', { geometry: { kind: 'sphere', radius: 1, segments: 2 } }),
      box('a', { geometry: { kind: 'sphere', radius: 1, segments: 65 } }),
      box('a', { geometry: { kind: 'cylinder', radius: 1, height: 1, segments: 6.5 } }),
      box('a', { geometry: { kind: 'cone', radius: -1, height: 1, segments: 6 } }),
      box('a', { geometry: { kind: 'torus', radius: 1, segments: 6 } as unknown as Geometry }),
      box('a', { geometry: { kind: 'plane', width: 1, height: 1 } as unknown as Geometry }),
      box('a', { geometry: { kind: 'capsule', radius: 1 } as unknown as Geometry })
    ]) {
      expect(() => applySceneAction(emptyScene, { type: 'add', object: invalid })).toThrow(
        SceneActionError
      )
    }
  })
})

describe('applySceneAction: unique names', () => {
  it('rejects a name already in the scene, case and spaces aside', () => {
    const doc = applySceneAction(emptyScene, { type: 'add', object: box('a', { name: 'Crate' }) })
    expect(() =>
      applySceneAction(doc, { type: 'add', object: box('b', { name: ' crate ' }) })
    ).toThrow('An object named "crate" already exists; pick another name.')
  })

  it('finds an object by name, case and spaces aside', () => {
    const doc: SceneDocument = { objects: [box('a', { name: 'Crate' }), box('b', { name: 'Lid' })] }
    expect(findObjectByName(doc, ' lid')?.id).toBe('b')
    expect(findObjectByName(doc, 'Chest')).toBeUndefined()
  })

  it('refuses to guess between objects that share a name (scenes saved before 4.2)', () => {
    const doc: SceneDocument = { objects: [box('a', { name: 'Cube' }), box('b', { name: 'Cube' })] }
    expect(() => findObjectByName(doc, 'Cube')).toThrow(SceneActionError)
  })
})

describe('applySceneAction: rename (13.1)', () => {
  const doc: SceneDocument = { objects: [box('a', { name: 'Crate' }), box('b', { name: 'Lid' })] }

  it('gives the object a new trimmed name and keeps everything else', () => {
    const next = applySceneAction(doc, { type: 'rename', id: 'a', name: ' Chest ' })
    expect(next.objects[0]).toEqual({ ...doc.objects[0], name: 'Chest' })
    expect(next.objects[1]).toBe(doc.objects[1])
  })

  it('allows a change of case: the object itself does not count', () => {
    const next = applySceneAction(doc, { type: 'rename', id: 'a', name: 'crate' })
    expect(next.objects[0].name).toBe('crate')
  })

  it("refuses another object's name, case and spaces aside", () => {
    expect(() => applySceneAction(doc, { type: 'rename', id: 'a', name: ' lid' })).toThrow(
      'An object named "Lid" already exists; pick another name.'
    )
  })

  it('refuses an empty name and an unknown id', () => {
    expect(() => applySceneAction(doc, { type: 'rename', id: 'a', name: '  ' })).toThrow(
      SceneActionError
    )
    expect(() => applySceneAction(doc, { type: 'rename', id: 'x', name: 'Box' })).toThrow(
      'No object with id "x".'
    )
  })

  it('lists every object of a shared name in scene order', () => {
    const shared: SceneDocument = {
      objects: [box('a', { name: 'Cube' }), box('b', { name: 'Lid' }), box('c', { name: 'cube' })]
    }
    expect(objectsNamed(shared, ' CUBE').map((o) => o.id)).toEqual(['a', 'c'])
  })
})

describe('applySceneAction: transform', () => {
  it('sets only the given fields and keeps the order', () => {
    const doc: SceneDocument = { objects: [box('a'), box('b'), box('c')] }
    const next = applySceneAction(doc, { type: 'transform', id: 'b', position: [2, 0, -1] })
    expect(next.objects.map((o) => o.id)).toEqual(['a', 'b', 'c'])
    expect(next.objects[1]).toEqual(box('b', { position: [2, 0, -1] }))

    const turned = applySceneAction(next, {
      type: 'transform',
      id: 'b',
      rotation: [0, 1.5, 0],
      scale: [2, 1, 1]
    })
    expect(turned.objects[1]).toEqual(
      box('b', { position: [2, 0, -1], rotation: [0, 1.5, 0], scale: [2, 1, 1] })
    )
    expect(doc.objects[1]).toEqual(box('b'))
  })

  it('rejects an unknown id', () => {
    expect(() =>
      applySceneAction(emptyScene, { type: 'transform', id: 'missing', position: [0, 0, 0] })
    ).toThrow('No object with id "missing".')
  })

  it('rejects invalid values', () => {
    const doc: SceneDocument = { objects: [box('a')] }
    for (const action of [
      { type: 'transform', id: 'a', scale: [1, 0, 1] },
      { type: 'transform', id: 'a', scale: [1, -2, 1] },
      { type: 'transform', id: 'a', position: [0, Number.POSITIVE_INFINITY, 0] },
      { type: 'transform', id: 'a', rotation: [Number.NaN, 0, 0] }
    ] as const) {
      expect(() => applySceneAction(doc, action)).toThrow(SceneActionError)
    }
  })
})

describe('applySceneAction: material', () => {
  it('sets only the given material fields', () => {
    const doc: SceneDocument = { objects: [box('a'), box('b')] }
    const next = applySceneAction(doc, { type: 'material', id: 'b', roughness: 0.4 })
    expect(next.objects[1]).toEqual(box('b', { roughness: 0.4 }))

    const metal = applySceneAction(next, {
      type: 'material',
      id: 'b',
      color: '#c0c0c0',
      metalness: 1,
      flatShading: false
    })
    expect(metal.objects[1]).toEqual(
      box('b', { color: '#c0c0c0', roughness: 0.4, metalness: 1, flatShading: false })
    )
    expect(doc.objects[1]).toEqual(box('b'))
  })

  it('rejects an unknown id and values out of range', () => {
    const doc: SceneDocument = { objects: [box('a')] }
    expect(() => applySceneAction(emptyScene, { type: 'material', id: 'x', roughness: 1 })).toThrow(
      'No object with id "x".'
    )
    for (const action of [
      { type: 'material', id: 'a', roughness: 1.5 },
      { type: 'material', id: 'a', roughness: -0.1 },
      { type: 'material', id: 'a', metalness: 2 },
      { type: 'material', id: 'a', color: 'silver' }
    ] as const) {
      expect(() => applySceneAction(doc, action)).toThrow(SceneActionError)
    }
  })
})

describe('applySceneAction: texture (11.1)', () => {
  const texture = { pattern: 'noise', color2: '#204060', scale: 0.5 } as const

  it('sets a texture, keeps it while other fields change and removes it with null', () => {
    const doc: SceneDocument = { objects: [box('a')] }
    const textured = applySceneAction(doc, { type: 'material', id: 'a', texture })
    expect(textured.objects[0]).toEqual(box('a', { texture }))
    const recoloured = applySceneAction(textured, { type: 'material', id: 'a', color: '#000000' })
    expect(recoloured.objects[0]).toEqual(box('a', { color: '#000000', texture }))
    const plain = applySceneAction(recoloured, { type: 'material', id: 'a', texture: null })
    expect(plain.objects[0]).toEqual(box('a', { color: '#000000' }))
    expect(plain.objects[0]).not.toHaveProperty('texture')
  })

  it.each(texturePatterns)('takes the %s pattern (11.2)', (pattern) => {
    const doc: SceneDocument = { objects: [box('a')] }
    const next = applySceneAction(doc, {
      type: 'material',
      id: 'a',
      texture: { ...texture, pattern }
    })
    expect(next.objects[0]).toMatchObject({ texture: { pattern } })
  })

  it('rejects an unknown pattern, a bad colour and a scale that is not positive', () => {
    const doc: SceneDocument = { objects: [box('a')] }
    for (const bad of [
      { ...texture, pattern: 'marble' },
      { ...texture, color2: 'black' },
      { ...texture, scale: 0 },
      { ...texture, extra: 1 }
    ]) {
      expect(() =>
        applySceneAction(doc, { type: 'material', id: 'a', texture: bad as typeof texture })
      ).toThrow(SceneActionError)
    }
  })
})

describe('materialOf', () => {
  it('fills the defaults for objects saved before 4.3: rough, not metal, flat', () => {
    expect(materialOf(box('a'))).toEqual({
      color: '#8a9a5b',
      roughness: 1,
      metalness: 0,
      flatShading: true
    })
    expect(materialOf(box('a', { roughness: 0.2, metalness: 1, flatShading: false }))).toEqual({
      color: '#8a9a5b',
      roughness: 0.2,
      metalness: 1,
      flatShading: false
    })
  })
})

describe('applySceneAction: remove', () => {
  it('removes the object with that id', () => {
    const doc: SceneDocument = { objects: [box('a'), box('b'), box('c')] }
    const next = applySceneAction(doc, { type: 'remove', id: 'b' })
    expect(next.objects.map((o) => o.id)).toEqual(['a', 'c'])
    expect(doc.objects).toHaveLength(3)
  })

  it('rejects an unknown id', () => {
    expect(() => applySceneAction(emptyScene, { type: 'remove', id: 'missing' })).toThrow(
      SceneActionError
    )
  })
})

describe('primitives', () => {
  // One valid geometry per primitive kind, with the height its centre rests at on the grid.
  it.each([
    [{ kind: 'box', width: 1, height: 2, depth: 3 }, 1],
    [{ kind: 'sphere', radius: 0.5, segments: 12 }, 0.5],
    [{ kind: 'cylinder', radius: 0.3, height: 2, segments: 6 }, 1],
    [{ kind: 'cone', radius: 1, height: 3, segments: 3 }, 1.5],
    [{ kind: 'torus', radius: 1, tube: 0.25, segments: 64 }, 1.25],
    [{ kind: 'plane', width: 4, depth: 2 }, 0.01],
    [
      {
        kind: 'extrude',
        points: [
          [0, -1],
          [2, 0],
          [0, 3]
        ],
        depth: 0.5
      },
      2
    ],
    [
      {
        kind: 'lathe',
        points: [
          [0, -1],
          [1, 0],
          [0, 2]
        ],
        segments: 12
      },
      1.5
    ]
  ] as const)('adds a %o and rests it on the grid', (geometry: PrimitiveGeometry, y) => {
    const next = applySceneAction(emptyScene, { type: 'add', object: box('a', { geometry }) })
    expect((next.objects[0] as MeshObject | undefined)?.geometry).toEqual(geometry)
    expect(restingHeight(geometry)).toBeCloseTo(y)
  })

  it('refuses a profile that would make zero-area triangles, saved or added (13.3)', () => {
    const geometry = {
      kind: 'extrude',
      points: [
        [0, 0],
        [1, 0],
        [2, 0],
        [0, 1]
      ],
      depth: 1
    } as const
    expect(sceneDocumentSchema.safeParse({ objects: [box('a', { geometry })] }).success).toBe(false)
    expect(() =>
      applySceneAction(emptyScene, { type: 'add', object: box('a', { geometry }) })
    ).toThrow(SceneActionError)
  })

  it('refuses a lathe profile that crosses itself, saved or added (13.4)', () => {
    const geometry = {
      kind: 'lathe',
      points: [
        [0, 0],
        [1, 1],
        [1, 0],
        [0, 1]
      ],
      segments: 12
    } as const
    expect(sceneDocumentSchema.safeParse({ objects: [box('a', { geometry })] }).success).toBe(false)
    expect(() =>
      applySceneAction(emptyScene, { type: 'add', object: box('a', { geometry }) })
    ).toThrow(SceneActionError)
  })

  it('gives the second direction of a sphere or torus two thirds of the segments, at least 3', () => {
    expect(minorSegments(12)).toBe(8)
    expect(minorSegments(3)).toBe(3)
    expect(minorSegments(64)).toBe(43)
  })
})

function group(id: string, overrides: Partial<GroupObject> = {}): GroupObject {
  return {
    id,
    name: `Group ${id}`,
    kind: 'group',
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    ...overrides
  }
}

describe('object hierarchy (4.4)', () => {
  const doc: SceneDocument = {
    objects: [
      group('g', { position: [1, 0, 0] }),
      box('a', { parent: 'g', position: [1, 0, 0] }),
      box('b', { parent: 'a' }),
      box('c', { position: [5, 1, 0] })
    ]
  }

  it('accepts groups and parents in a saved document, and old documents without them', () => {
    expect(sceneDocumentSchema.parse(doc)).toEqual(doc)
    expect(sceneDocumentSchema.parse({ objects: [box('x')] })).toEqual({ objects: [box('x')] })
  })

  it('rejects a saved document with a missing parent or a loop', () => {
    expect(sceneDocumentSchema.safeParse({ objects: [box('a', { parent: 'nope' })] }).success).toBe(
      false
    )
    const loop = { objects: [box('a', { parent: 'b' }), box('b', { name: 'B', parent: 'a' })] }
    expect(sceneDocumentSchema.safeParse(loop).success).toBe(false)
  })

  it('moves an object under a new parent and keeps it where it is', () => {
    const next = applySceneAction(doc, { type: 'parent', id: 'c', parent: 'g' })
    expect(next.objects[3]).toEqual({ ...box('c'), position: [4, 1, 0], parent: 'g' })
  })

  it('moves an object back to the scene root and keeps it where it is', () => {
    const next = applySceneAction(doc, { type: 'parent', id: 'b', parent: null })
    expect(next.objects[2]).toEqual(box('b', { position: [2, 1, 0] }))
    expect(next.objects[2]).not.toHaveProperty('parent')
  })

  it('refuses a parent inside the object, or the object itself', () => {
    expect(() => applySceneAction(doc, { type: 'parent', id: 'g', parent: 'b' })).toThrow(
      '"Box b" is inside "Group g"; it cannot become its parent.'
    )
    expect(() => applySceneAction(doc, { type: 'parent', id: 'a', parent: 'a' })).toThrow(
      '"Box a" cannot be its own parent.'
    )
    expect(() => applySceneAction(doc, { type: 'parent', id: 'a', parent: 'nope' })).toThrow(
      SceneActionError
    )
  })

  it('removes an object with everything inside it', () => {
    expect(applySceneAction(doc, { type: 'remove', id: 'g' }).objects.map((o) => o.id)).toEqual([
      'c'
    ])
    expect(applySceneAction(doc, { type: 'remove', id: 'a' }).objects.map((o) => o.id)).toEqual([
      'g',
      'c'
    ])
    expect([...subtreeIds(doc, 'g')]).toEqual(['g', 'a', 'b'])
  })

  it('refuses a material on a group', () => {
    expect(() => applySceneAction(doc, { type: 'material', id: 'g', color: '#000000' })).toThrow(
      '"Group g" is a group and has no material; set the material of the objects in it.'
    )
  })

  it('refuses to add an object under a parent that is not in the scene', () => {
    expect(() =>
      applySceneAction(doc, { type: 'add', object: box('d', { parent: 'nope' }) })
    ).toThrow('No object with id "nope".')
  })

  it('applies a batch in order, all or none', () => {
    const next = applySceneAction(doc, {
      type: 'batch',
      actions: [
        { type: 'add', object: group('h', { name: 'H' }) },
        { type: 'parent', id: 'c', parent: 'h' }
      ]
    })
    expect(next.objects.map((o) => [o.id, o.parent])).toContainEqual(['c', 'h'])
    expect(() =>
      applySceneAction(doc, {
        type: 'batch',
        actions: [
          { type: 'add', object: group('h', { name: 'H' }) },
          { type: 'parent', id: 'nope', parent: 'h' }
        ]
      })
    ).toThrow(SceneActionError)
    expect(doc.objects).toHaveLength(4)
  })

  it('tells a group from a mesh', () => {
    expect(isGroup(group('g'))).toBe(true)
    expect(isGroup(box('a'))).toBe(false)
  })
})

describe('boolean (4.5)', () => {
  const rod = { kind: 'cylinder', radius: 0.3, height: 4, segments: 8 } as const
  const doc: SceneDocument = {
    objects: [
      group('g', { position: [10, 0, 0] }),
      box('a', { parent: 'g', rotation: [0, Math.PI / 2, 0], roughness: 0.4 }),
      box('b', { name: 'Rod', geometry: rod, position: [10, 1, 1] }),
      box('p', { name: 'Floor', geometry: { kind: 'plane', width: 1, depth: 1 } })
    ]
  }

  it('turns the target into a recipe and removes the tool, keeping the target as it was', () => {
    const next = applySceneAction(doc, {
      type: 'boolean',
      id: 'a',
      tool: 'b',
      operation: 'subtract'
    })
    expect(next.objects.map((o) => o.id)).toEqual(['g', 'a', 'p'])
    const target = next.objects[1] as MeshObject
    expect(target).toMatchObject({
      name: 'Box a',
      parent: 'g',
      roughness: 0.4,
      position: [0, 1, 0]
    })
    // The rod sits 1 along world Z from the target; the target is turned a quarter about Y,
    // so in the target's own space that is -1 along X.
    expect(target.geometry).toEqual({
      kind: 'boolean',
      base: { kind: 'box', width: 1, height: 2, depth: 3 },
      steps: [
        {
          operation: 'subtract',
          geometry: rod,
          position: [-1, 0, 0],
          rotation: [0, -1.570796, 0],
          scale: [1, 1, 1]
        }
      ]
    })
    expect(sceneDocumentSchema.parse(next)).toEqual(next)
  })

  it('appends a step to a target that is already a recipe', () => {
    const once = applySceneAction(doc, {
      type: 'boolean',
      id: 'a',
      tool: 'b',
      operation: 'subtract'
    })
    const more = applySceneAction(
      { objects: [...once.objects, box('c', { name: 'Knob', parent: 'g' })] },
      { type: 'boolean', id: 'a', tool: 'c', operation: 'union' }
    )
    const geometry = (more.objects[1] as MeshObject).geometry
    expect(geometry.kind === 'boolean' && geometry.steps.map((s) => s.operation)).toEqual([
      'subtract',
      'union'
    ])
  })

  const skewMessage =
    '"Rod" cannot be placed in "Box a" without skewing: one of them, or a group above either, has an unequal scale under a turn. Give both objects and the groups above them a scale of [1, 1, 1] and set sizes in their shapes instead.'

  it('refuses a step that would come out skewed by an unequal scale', () => {
    const skewed: SceneDocument = {
      objects: [
        box('a', { scale: [2, 1, 1] }),
        box('b', { name: 'Rod', geometry: rod, rotation: [0, 0, Math.PI / 4] })
      ]
    }
    expect(() =>
      applySceneAction(skewed, { type: 'boolean', id: 'a', tool: 'b', operation: 'subtract' })
    ).toThrow(skewMessage)
    // The unequal scale may sit on a group above the tool instead.
    const toolGroup: SceneDocument = {
      objects: [
        box('a'),
        group('g', { scale: [2, 1, 1] }),
        box('b', { name: 'Rod', geometry: rod, parent: 'g', rotation: [0, 0, Math.PI / 4] })
      ]
    }
    expect(() =>
      applySceneAction(toolGroup, { type: 'boolean', id: 'a', tool: 'b', operation: 'subtract' })
    ).toThrow(skewMessage)
  })

  it('refuses itself, a group, a plane, an open lathe and a tool with objects inside', () => {
    const withChild: SceneDocument = {
      objects: [...doc.objects, box('k', { name: 'Kid', parent: 'b' })]
    }
    const shade = {
      kind: 'lathe',
      points: [
        [0.8, 0],
        [0.4, 0.6]
      ],
      segments: 8
    } as const
    const withShade: SceneDocument = {
      objects: [...doc.objects, box('s', { name: 'Shade', geometry: shade })]
    }
    const openLathe =
      '"Shade" is an open lathe (its profile neither starts and ends on the axis nor ends where it starts) and has no volume to cut or join.'
    const cases: [SceneDocument, string, string, string][] = [
      [doc, 'a', 'a', '"Box a" cannot be cut or joined with itself.'],
      [doc, 'g', 'b', '"Group g" is a group; boolean works on single objects.'],
      [doc, 'a', 'p', '"Floor" is a plane and has no volume to cut or join.'],
      [withShade, 'a', 's', openLathe],
      [withShade, 's', 'a', openLathe],
      [withChild, 'a', 'b', '"Rod" has objects inside it; move them out first (set_parent).']
    ]
    for (const [scene, id, tool, message] of cases) {
      expect(() =>
        applySceneAction(scene, { type: 'boolean', id, tool, operation: 'union' })
      ).toThrow(message)
    }
  })
})
