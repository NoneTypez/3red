import { describe, expect, it } from 'vitest'
import type { GroupObject, MeshObject, SceneDocument } from '../../../shared/scene'
import { diffScene, glowTargets } from './diff'

function box(id: string, overrides: Partial<MeshObject> = {}): MeshObject {
  return {
    id,
    name: `Box ${id}`,
    geometry: { kind: 'box', width: 1, height: 1, depth: 1 },
    position: [0, 0.5, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    color: '#ff0000',
    ...overrides
  }
}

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

const doc = (...objects: SceneDocument['objects']): SceneDocument => ({ objects })
const ids = (set: Set<string>) => [...set].sort()

describe('diffScene (4.7)', () => {
  it('finds nothing between equal documents with new references', () => {
    const a = doc(box('a'), group('g'), box('b', { parent: 'g' }))
    const b = structuredClone(a)
    expect(diffScene(a, b).empty).toBe(true)
  })

  it('treats every object as added when there was no document', () => {
    expect(ids(diffScene(null, doc(box('a'), group('g'))).added)).toEqual(['a', 'g'])
  })

  it('finds added and removed objects', () => {
    const diff = diffScene(doc(box('a'), box('b')), doc(box('a'), box('c')))
    expect(ids(diff.added)).toEqual(['c'])
    expect(ids(diff.removed)).toEqual(['b'])
    expect(diff.empty).toBe(false)
  })

  it('finds moved, reparented, restyled and reshaped objects', () => {
    const before = doc(group('g'), box('a'), box('b'), box('c'), box('d'), box('e'), box('f'))
    const after = doc(
      group('g'),
      box('a', { position: [2, 0.5, 0] }),
      box('b', { parent: 'g', position: [5, 5, 5] }),
      box('c', { color: '#00ff00' }),
      box('d', { geometry: { kind: 'box', width: 2, height: 1, depth: 1 } }),
      box('e', { roughness: 0.2 }),
      box('f', { texture: { pattern: 'noise', color2: '#000000', scale: 1 } })
    )
    const diff = diffScene(before, after)
    expect(ids(diff.moved)).toEqual(['a'])
    expect(ids(diff.reparented)).toEqual(['b'])
    expect(ids(diff.restyled)).toEqual(['c', 'e', 'f'])
    expect(ids(diff.reshaped)).toEqual(['d'])
  })

  it('ignores a rename', () => {
    expect(diffScene(doc(box('a')), doc(box('a', { name: 'Crate' }))).empty).toBe(true)
  })
})

describe('glowTargets (4.7)', () => {
  it('lights the meshes of an added group, not the group', () => {
    const next = doc(group('g'), box('a', { parent: 'g' }), box('b', { parent: 'g' }))
    expect(ids(glowTargets(diffScene(null, next), next))).toEqual(['a', 'b'])
  })

  it('lights the descendant meshes of a moved group', () => {
    const before = doc(group('g'), group('h', { parent: 'g' }), box('a', { parent: 'h' }), box('z'))
    const after = doc(
      group('g', { position: [1, 0, 0] }),
      group('h', { parent: 'g' }),
      box('a', { parent: 'h' }),
      box('z')
    )
    expect(ids(glowTargets(diffScene(before, after), after))).toEqual(['a'])
  })

  it('lights reparented, restyled and reshaped meshes, never removed ones', () => {
    const before = doc(group('g'), box('a'), box('b'), box('c'), box('gone'))
    const after = doc(
      group('g'),
      box('a', { parent: 'g' }),
      box('b', { color: '#0000ff' }),
      box('c', { geometry: { kind: 'box', width: 3, height: 1, depth: 1 } })
    )
    expect(ids(glowTargets(diffScene(before, after), after))).toEqual(['a', 'b', 'c'])
  })
})
