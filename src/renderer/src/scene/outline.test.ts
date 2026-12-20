import { Group, type Object3D } from 'three'
import type { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { describe, expect, it, vi } from 'vitest'
import type { GroupObject, MeshObject, SceneDocument } from '../../../shared/scene'
import { setOutline } from './outline'
import { isSceneMesh, syncScene } from './sync'

function box(id: string, parent?: string): MeshObject {
  return {
    id,
    name: `Box ${id}`,
    geometry: { kind: 'box', width: 1, height: 1, depth: 1 },
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    color: '#ff0000',
    ...(parent === undefined ? {} : { parent })
  }
}

function group(id: string, parent?: string): GroupObject {
  return {
    id,
    name: `Group ${id}`,
    kind: 'group',
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    ...(parent === undefined ? {} : { parent })
  }
}

function build(doc: SceneDocument): Group {
  const root = new Group()
  syncScene(root, doc)
  return root
}

function lines(root: Object3D): LineSegments2[] {
  const found: LineSegments2[] = []
  root.traverse((node) => {
    if (node instanceof LineSegments2) found.push(node)
  })
  return found
}

function nodeOf(root: Object3D, id: string): Object3D {
  let hit: Object3D | undefined
  root.traverse((node) => {
    if (node.userData.sceneId === id) hit = node
  })
  return hit as Object3D
}

describe('setOutline', () => {
  it('outlines a selected mesh with indigo edge lines', () => {
    const root = build({ objects: [box('a'), box('b')] })
    setOutline(root, 'a')

    const own = nodeOf(root, 'a').children.filter((c) => c instanceof LineSegments2)
    expect(own).toHaveLength(1)
    const line = own[0] as LineSegments2
    expect((line.material as LineMaterial).color.getHexString()).toBe('7c8cf8')
    expect((line.material as LineMaterial).linewidth).toBe(3)
    expect((line.material as LineMaterial).worldUnits).toBe(false)
    expect(line.userData.outline).toBe(true)
    expect(line.userData.sceneId).toBeUndefined()
    expect(lines(root)).toHaveLength(1)
  })

  it('never treats an outline line as a scene shape', () => {
    const root = build({ objects: [box('a')] })
    setOutline(root, 'a')
    const line = lines(root)[0] as LineSegments2
    expect(line.isMesh).toBe(true)
    expect(isSceneMesh(line)).toBe(false)
    expect(isSceneMesh(nodeOf(root, 'a'))).toBe(true)
    // Re-outlining the same object adds no outline to the outline.
    setOutline(root, 'a')
    expect(lines(root)).toHaveLength(1)
  })

  it('outlines every shape inside a selected group, nested groups included', () => {
    const root = build({
      objects: [group('g'), box('a', 'g'), group('h', 'g'), box('b', 'h'), box('c')]
    })
    setOutline(root, 'g')

    expect(lines(nodeOf(root, 'a'))).toHaveLength(1)
    expect(lines(nodeOf(root, 'b'))).toHaveLength(1)
    expect(lines(nodeOf(root, 'c'))).toHaveLength(0)
    expect(lines(root)).toHaveLength(2)
  })

  it('moves the outline on a new selection and clears it with null, freeing the lines', () => {
    const root = build({ objects: [box('a'), box('b')] })
    setOutline(root, 'a')
    const old = lines(root)[0] as LineSegments2
    const geometryDispose = vi.spyOn(old.geometry, 'dispose')
    const materialDispose = vi.spyOn(old.material as LineMaterial, 'dispose')

    setOutline(root, 'b')
    expect(lines(nodeOf(root, 'a'))).toHaveLength(0)
    expect(lines(nodeOf(root, 'b'))).toHaveLength(1)
    expect(geometryDispose).toHaveBeenCalledOnce()
    expect(materialDispose).toHaveBeenCalledOnce()

    setOutline(root, null)
    expect(lines(root)).toHaveLength(0)
  })

  it('draws nothing for an id not in the tree', () => {
    const root = build({ objects: [box('a')] })
    setOutline(root, 'a')
    setOutline(root, 'missing')
    expect(lines(root)).toHaveLength(0)
  })

  it('leaves no line behind when the view clears it before syncing a removal', () => {
    const root = build({ objects: [box('a'), box('b')] })
    setOutline(root, 'a')
    const old = lines(root)[0] as LineSegments2
    const geometryDispose = vi.spyOn(old.geometry, 'dispose')
    const materialDispose = vi.spyOn(old.material as LineMaterial, 'dispose')

    setOutline(root, null)
    syncScene(root, { objects: [box('b')] })

    expect(lines(root)).toHaveLength(0)
    expect(geometryDispose).toHaveBeenCalledOnce()
    expect(materialDispose).toHaveBeenCalledOnce()
    expect(nodeOf(root, 'b').userData.sceneId).toBe('b')
  })
})
