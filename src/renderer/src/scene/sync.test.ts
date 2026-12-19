import { type BoxGeometry, Group, type Mesh, type MeshStandardMaterial } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { emptyScene, type SceneDocument, type SceneObject } from '../../../shared/scene'
import { syncScene } from './sync'

type BoxMesh = Mesh<BoxGeometry, MeshStandardMaterial>

function box(id: string, overrides: Partial<SceneObject> = {}): SceneObject {
  return {
    id,
    name: `Box ${id}`,
    geometry: { kind: 'box', width: 1, height: 2, depth: 3 },
    position: [1, 2, 3],
    rotation: [0, Math.PI / 2, 0],
    scale: [1, 1, 2],
    color: '#ff0000',
    ...overrides
  }
}

const meshes = (root: Group) => root.children as BoxMesh[]

describe('syncScene', () => {
  it('turns a document object into a mesh in the three.js scene', () => {
    const root = new Group()
    syncScene(root, { objects: [box('a')] })

    expect(meshes(root)).toHaveLength(1)
    const mesh = meshes(root)[0] as BoxMesh
    expect(mesh.isMesh).toBe(true)
    expect(mesh.userData.sceneId).toBe('a')
    expect(mesh.name).toBe('Box a')
    expect(mesh.geometry.parameters).toMatchObject({ width: 1, height: 2, depth: 3 })
    expect(mesh.position.toArray()).toEqual([1, 2, 3])
    expect(mesh.rotation.y).toBeCloseTo(Math.PI / 2)
    expect(mesh.scale.toArray()).toEqual([1, 1, 2])
    expect(mesh.material.color.getHexString()).toBe('ff0000')
    // Only the floor grid fades into the fog; the model keeps its colours.
    expect(mesh.material.fog).toBe(false)
  })

  it('keeps the same mesh when an object changes and updates it', () => {
    const root = new Group()
    syncScene(root, { objects: [box('a')] })
    const before = meshes(root)[0]

    syncScene(root, { objects: [box('a', { position: [5, 0, 0], color: '#00ff00' })] })

    expect(meshes(root)[0]).toBe(before)
    expect(before?.position.toArray()).toEqual([5, 0, 0])
    expect(before?.material.color.getHexString()).toBe('00ff00')
  })

  it('replaces the geometry when the box size changes', () => {
    const root = new Group()
    syncScene(root, { objects: [box('a')] })
    const mesh = meshes(root)[0] as BoxMesh
    const oldGeometry = mesh.geometry
    const dispose = vi.spyOn(oldGeometry, 'dispose')

    syncScene(root, {
      objects: [box('a', { geometry: { kind: 'box', width: 4, height: 4, depth: 4 } })]
    })

    expect(mesh.geometry).not.toBe(oldGeometry)
    expect(mesh.geometry.parameters.width).toBe(4)
    expect(dispose).toHaveBeenCalled()
  })

  it('removes and disposes meshes whose objects are gone', () => {
    const root = new Group()
    const doc: SceneDocument = { objects: [box('a'), box('b')] }
    syncScene(root, doc)
    const removed = meshes(root)[0] as BoxMesh
    const geometryDispose = vi.spyOn(removed.geometry, 'dispose')
    const materialDispose = vi.spyOn(removed.material, 'dispose')

    syncScene(root, { objects: [box('b')] })

    expect(meshes(root).map((m) => m.userData.sceneId)).toEqual(['b'])
    expect(geometryDispose).toHaveBeenCalled()
    expect(materialDispose).toHaveBeenCalled()

    syncScene(root, emptyScene)
    expect(root.children).toHaveLength(0)
  })
})
