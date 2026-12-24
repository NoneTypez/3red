import { describe, expect, it } from 'vitest'
import { DUPLICATE_MAX, duplicateObjects } from './duplicate'
import {
  applySceneAction,
  type GroupObject,
  type MeshObject,
  SceneActionError,
  type SceneDocument
} from './scene'
import { worldPosition } from './transform'

function box(id: string, name: string, overrides: Partial<MeshObject> = {}): MeshObject {
  return {
    id,
    name,
    geometry: { kind: 'box', width: 1, height: 1, depth: 1 },
    position: [0, 0.5, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    color: '#8a9a5b',
    ...overrides
  }
}

function group(id: string, name: string, overrides: Partial<GroupObject> = {}): GroupObject {
  return {
    id,
    name,
    kind: 'group',
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    ...overrides
  }
}

function ids() {
  let next = 0
  return () => `n${++next}`
}

const namesOf = (objects: readonly { name: string }[]) => objects.map((o) => o.name)

describe('duplicateObjects (13.2)', () => {
  it('copies one object in a row: new ids, numbered names, k x offset, own rotation kept', () => {
    const doc: SceneDocument = { objects: [box('a', 'Post', { rotation: [0, 0.3, 0] })] }
    const copies = duplicateObjects(doc, 'a', { count: 3, offset: [1.5, 0, 0] }, ids())
    expect(copies.map((o) => [o.id, o.name, o.position, o.rotation])).toEqual([
      ['n1', 'Post 2', [1.5, 0.5, 0], [0, 0.3, 0]],
      ['n2', 'Post 3', [3, 0.5, 0], [0, 0.3, 0]],
      ['n3', 'Post 4', [4.5, 0.5, 0], [0, 0.3, 0]]
    ])
  })

  it('copies a group with its subtree, children under their own copy, each copy one number', () => {
    const doc: SceneDocument = {
      objects: [
        box('leg', 'Leg', { parent: 't' }),
        group('t', 'Table', { position: [1, 0, 0] }),
        box('foot', 'Foot', { parent: 'leg' })
      ]
    }
    const copies = duplicateObjects(doc, 't', { count: 2, offset: [0, 0, 2] }, ids())
    expect(copies.map((o) => [o.id, o.name, o.parent])).toEqual([
      ['n1', 'Table 2', undefined],
      ['n2', 'Leg 2', 'n1'],
      ['n3', 'Foot 2', 'n2'],
      ['n4', 'Table 3', undefined],
      ['n5', 'Leg 3', 'n4'],
      ['n6', 'Foot 3', 'n5']
    ])
    // Children keep their place inside the copy.
    expect(copies[2].position).toEqual([0, 0.5, 0])
    const next = applySceneAction(doc, {
      type: 'batch',
      actions: copies.map((object) => ({ type: 'add', object }))
    })
    expect(worldPosition(next.objects, 'n3')).toEqual([1, 1, 2])
  })

  it('replaces a trailing number and skips numbers already taken', () => {
    const doc: SceneDocument = {
      objects: [box('a', 'Leg 1'), box('b', 'leg 2'), box('c', 'Leg 4')]
    }
    expect(namesOf(duplicateObjects(doc, 'a', { count: 2 }, ids()))).toEqual(['Leg 3', 'Leg 5'])
  })

  it('appends the number when replacing would give one copy two equal names', () => {
    // "leg 2" would match "Leg 2", so the copy takes 3.
    const doc: SceneDocument = {
      objects: [
        group('t', 'Table'),
        box('a', 'Leg 1', { parent: 't' }),
        box('b', 'Leg 2', { parent: 't' }),
        box('c', 'leg', { parent: 't' })
      ]
    }
    expect(namesOf(duplicateObjects(doc, 't', { count: 1 }, ids()))).toEqual([
      'Table 3',
      'Leg 1 3',
      'Leg 2 3',
      'leg 3'
    ])
  })

  it('places copies in a ring about the vertical axis through center', () => {
    const doc: SceneDocument = { objects: [box('a', 'Spoke', { position: [3, 0.5, 1] })] }
    const copies = duplicateObjects(
      doc,
      'a',
      { count: 3, angle: Math.PI / 2, center: [2, 1] },
      ids()
    )
    expect(copies.map((o) => [o.position, o.rotation])).toEqual([
      [
        [2, 0.5, 0],
        [0, Math.round((Math.PI / 2) * 1e6) / 1e6, 0]
      ],
      [
        [1, 0.5, 1],
        [-3.141593, 0, -3.141593]
      ],
      [
        [2, 0.5, 2],
        [0, -Math.round((Math.PI / 2) * 1e6) / 1e6, 0]
      ]
    ])
  })

  it('turns about the parent origin by default and keeps the scale', () => {
    const doc: SceneDocument = {
      objects: [box('a', 'Tooth', { position: [1, 0, 0], scale: [2, 1, 1] })]
    }
    const [copy] = duplicateObjects(doc, 'a', { count: 1, angle: Math.PI }, ids())
    expect(copy.position).toEqual([-1, 0, 0])
    expect(copy.scale).toEqual([2, 1, 1])
  })

  it('refuses a count out of range, an unknown id and repeated names inside the subtree', () => {
    const doc: SceneDocument = {
      objects: [
        group('t', 'Table'),
        box('a', 'Leg', { parent: 't' }),
        box('b', 'LEG', { parent: 't' })
      ]
    }
    for (const count of [0, DUPLICATE_MAX + 1, 1.5]) {
      expect(() => duplicateObjects(doc, 'a', { count }, ids())).toThrow(SceneActionError)
    }
    expect(() => duplicateObjects(doc, 'x', { count: 1 }, ids())).toThrow('No object with id "x".')
    expect(() => duplicateObjects(doc, 't', { count: 1 }, ids())).toThrow(
      'Several objects inside "Table" share a name; rename them first with rename_object and nth.'
    )
  })
})
