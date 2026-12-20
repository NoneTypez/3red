import {
  type BufferGeometry,
  DoubleSide,
  FrontSide,
  Group,
  type Matrix4,
  Mesh,
  MeshStandardMaterial,
  type Object3D
} from 'three'
import { buildGeometry, geometryKey } from '../../../shared/geometry'
import { isGroup, type MeshObject, materialOf, type SceneDocument } from '../../../shared/scene'

export type SceneMesh = Mesh<BufferGeometry, MeshStandardMaterial>

function sceneId(object: Object3D): unknown {
  return object.userData.sceneId
}

export function isSceneMesh(node: Object3D): node is SceneMesh {
  // Outline lines (LineSegments2) are meshes too, but never scene shapes.
  return node instanceof Mesh && node.userData.outline !== true
}

/** Frees the GPU resources of every mesh under `node`, the node included. */
export function disposeTree(node: Object3D): void {
  node.traverse((child) => {
    if (isSceneMesh(child)) {
      child.geometry.dispose()
      child.material.dispose()
    }
  })
}

function updateMesh(mesh: SceneMesh, object: MeshObject): void {
  if (mesh.geometry.userData.geometryKey !== geometryKey(object.geometry)) {
    mesh.geometry.dispose()
    mesh.geometry = buildGeometry(object.geometry)
  }
  // A plane has one face; it stays visible from below.
  const side = object.geometry.kind === 'plane' ? DoubleSide : FrontSide
  if (mesh.material.side !== side) {
    mesh.material.side = side
    mesh.material.needsUpdate = true
  }
  const material = materialOf(object)
  mesh.material.color.set(material.color)
  mesh.material.roughness = material.roughness
  mesh.material.metalness = material.metalness
  if (mesh.material.flatShading !== material.flatShading) {
    // Compiled into the shader: three.js rebuilds it only after needsUpdate.
    mesh.material.flatShading = material.flatShading
    mesh.material.needsUpdate = true
  }
}

/**
 * Makes the tree under `root` match the document: one node per object (a mesh, or an empty Group
 * for a group, task 4.4), matched by object id and placed under its parent's node.
 * Existing nodes are updated in place, so changes can be animated (4.7). Removed ones are disposed, or,
 * when `onRemoved` is given, handed to it with the world matrix they had before anything was detached
 * (the callback then owns them: it fades them out, task 4.7). Removed groups are always dropped.
 */
export function syncScene(
  root: Group,
  doc: SceneDocument,
  onRemoved?: (mesh: SceneMesh, world: Matrix4) => void
): void {
  const wanted = new Map(doc.objects.map((o) => [o.id, o]))
  const existing = new Map<string, Object3D>()

  const nodes: Object3D[] = []
  root.traverse((node) => {
    if (node !== root && typeof sceneId(node) === 'string') nodes.push(node)
  })
  const removed: Object3D[] = []
  for (const node of nodes) {
    const id = sceneId(node) as string
    const object = wanted.get(id)
    // An object never changes between mesh and group; a mismatch means a stale node.
    if (object && isGroup(object) !== isSceneMesh(node)) existing.set(id, node)
    else removed.push(node)
  }
  // World matrices first: detaching a removed group would move its removed children.
  if (onRemoved && removed.length > 0) root.updateMatrixWorld(true)
  const worlds = new Map(
    onRemoved ? removed.filter(isSceneMesh).map((node) => [node, node.matrixWorld.clone()]) : []
  )
  for (const node of removed) {
    node.removeFromParent()
    if (!isSceneMesh(node)) continue
    const world = worlds.get(node)
    if (onRemoved && world) onRemoved(node, world)
    else {
      // Its own geometry only: children with a wanted id are reattached below.
      node.geometry.dispose()
      node.material.dispose()
    }
  }

  for (const object of doc.objects) {
    let node = existing.get(object.id)
    if (!node) {
      node = isGroup(object)
        ? new Group()
        : // Fog fades only the floor grid; the model keeps its true colours (task 3.8). No emissive
          // light until the live glow lights it (4.7).
          new Mesh(
            buildGeometry(object.geometry),
            new MeshStandardMaterial({ fog: false, emissiveIntensity: 0 })
          )
      node.userData.sceneId = object.id
      existing.set(object.id, node)
    }
    if (!isGroup(object)) updateMesh(node as SceneMesh, object)
    node.name = object.name
    node.position.set(...object.position)
    node.rotation.set(...object.rotation)
    node.scale.set(...object.scale)
  }

  for (const object of doc.objects) {
    const node = existing.get(object.id) as Object3D
    const parent = (object.parent !== undefined && existing.get(object.parent)) || root
    if (node.parent !== parent) parent.add(node)
  }
}
