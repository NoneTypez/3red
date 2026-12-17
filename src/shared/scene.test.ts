import { describe, expect, it } from 'vitest'
import {
  applySceneAction,
  emptyScene,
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
      box('')
    ]) {
      expect(() => applySceneAction(emptyScene, { type: 'add', object: invalid })).toThrow(
        SceneActionError
      )
    }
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
