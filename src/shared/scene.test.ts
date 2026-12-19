import { describe, expect, it } from 'vitest'
import {
  applySceneAction,
  emptyScene,
  findObjectByName,
  type Geometry,
  materialOf,
  minorSegments,
  restingHeight,
  SceneActionError,
  type SceneDocument,
  type SceneObject
} from './scene'

function box(id: string, overrides: Partial<SceneObject> = {}): SceneObject {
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
    [{ kind: 'plane', width: 4, depth: 2 }, 0.01]
  ] as const)('adds a %o and rests it on the grid', (geometry: Geometry, y) => {
    const next = applySceneAction(emptyScene, { type: 'add', object: box('a', { geometry }) })
    expect(next.objects[0]?.geometry).toEqual(geometry)
    expect(restingHeight(geometry)).toBeCloseTo(y)
  })

  it('gives the second direction of a sphere or torus two thirds of the segments, at least 3', () => {
    expect(minorSegments(12)).toBe(8)
    expect(minorSegments(3)).toBe(3)
    expect(minorSegments(64)).toBe(43)
  })
})
