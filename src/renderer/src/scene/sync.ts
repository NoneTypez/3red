import {
  type BufferGeometry,
  DataTexture,
  DoubleSide,
  FrontSide,
  Group,
  type Matrix4,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  RepeatWrapping,
  SRGBColorSpace
} from 'three'
import { buildGeometry, geometryKey } from '../../../shared/geometry'
import { latheClosed } from '../../../shared/profile'
import { isGroup, type MeshObject, materialOf, type SceneDocument } from '../../../shared/scene'
import { axisScale, boxUv, TEXTURE_SIZE, texturePixels } from '../../../shared/texture'
import { worldMatrix } from '../../../shared/transform'

export type SceneMesh = Mesh<BufferGeometry, MeshStandardMaterial>

function sceneId(object: Object3D): unknown {
  return object.userData.sceneId
}

export function isSceneMesh(node: Object3D): node is SceneMesh {
  // Outline lines (LineSegments2) are meshes too, but never scene shapes.
  return node instanceof Mesh && node.userData.outline !== true
}

/** Frees the mesh's geometry, material and texture. */
export function disposeMesh(mesh: SceneMesh): void {
  mesh.geometry.dispose()
  mesh.material.map?.dispose()
  mesh.material.dispose()
}

/** Frees the GPU resources of every mesh under `node`, the node included. */
export function disposeTree(node: Object3D): void {
  node.traverse((child) => {
    if (isSceneMesh(child)) disposeMesh(child)
  })
}

/** Box-projection UV depend on the world scale (task 11.1); rounded so float noise rebuilds nothing. */
function meshGeometryKey(object: MeshObject, doc: SceneDocument): string {
  const key = geometryKey(object.geometry)
  if (!object.texture) return key
  const scale = axisScale(worldMatrix(doc.objects, object.id)).map((s) => Number(s.toFixed(4)))
  return `${key} uv ${scale.join(' ')}`
}

/**
 * Plain geometries built during one sync, by geometry key: copies of a boolean shape (13.2) run CSG
 * once, each mesh gets a clone.
 */
type Built = Map<string, BufferGeometry>

function meshGeometry(object: MeshObject, doc: SceneDocument, built: Built): BufferGeometry {
  const key = meshGeometryKey(object, doc)
  const plainKey = geometryKey(object.geometry)
  let shared = built.get(plainKey)
  if (!shared) {
    shared = buildGeometry(object.geometry)
    built.set(plainKey, shared)
  }
  let geometry = shared.clone()
  if (object.texture) {
    const plain = geometry
    geometry = boxUv(plain, axisScale(worldMatrix(doc.objects, object.id)))
    plain.dispose()
  }
  // clone() shares userData by reference: each mesh needs its own key.
  geometry.userData = { geometryKey: key }
  return geometry
}

/** The texture of the object, reused while its pixels stay the same. */
function updateTexture(mesh: SceneMesh, object: MeshObject): void {
  const material = mesh.material
  const texture = object.texture
  const key = texture ? JSON.stringify([texture.pattern, object.color, texture.color2]) : undefined
  if (material.map?.userData.key !== key) {
    material.map?.dispose()
    material.map = null
    if (texture) {
      const map = new DataTexture(texturePixels(texture, object.color), TEXTURE_SIZE, TEXTURE_SIZE)
      // DataTexture defaults: nearest filter, no mipmaps; the pixel look of ADR-012.
      map.colorSpace = SRGBColorSpace
      map.wrapS = map.wrapT = RepeatWrapping
      map.userData.key = key
      map.needsUpdate = true
      material.map = map
    }
    // A map is compiled into the shader.
    material.needsUpdate = true
  }
  material.map?.repeat.setScalar(1 / (texture?.scale ?? 1))
}

function updateMesh(mesh: SceneMesh, object: MeshObject, doc: SceneDocument, built: Built): void {
  if (mesh.geometry.userData.geometryKey !== meshGeometryKey(object, doc)) {
    mesh.geometry.dispose()
    mesh.geometry = meshGeometry(object, doc, built)
  }
  // A plane has one face, an open lathe an inside wall: both stay visible from behind.
  const open =
    object.geometry.kind === 'plane' ||
    (object.geometry.kind === 'lathe' && !latheClosed(object.geometry.points))
  const side = open ? DoubleSide : FrontSide
  if (mesh.material.side !== side) {
    mesh.material.side = side
    mesh.material.needsUpdate = true
  }
  const material = materialOf(object)
  updateTexture(mesh, object)
  // The texture holds both colours; the material colour would tint it.
  mesh.material.color.set(object.texture ? '#ffffff' : material.color)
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
      disposeMesh(node)
    }
  }

  const built: Built = new Map()
  for (const object of doc.objects) {
    let node = existing.get(object.id)
    if (!node) {
      node = isGroup(object)
        ? new Group()
        : // Fog fades only the floor grid; the model keeps its true colours (task 3.8). No emissive
          // light until the live glow lights it (4.7).
          new Mesh(
            meshGeometry(object, doc, built),
            new MeshStandardMaterial({ fog: false, emissiveIntensity: 0 })
          )
      node.userData.sceneId = object.id
      existing.set(object.id, node)
    }
    if (!isGroup(object)) updateMesh(node as SceneMesh, object, doc, built)
    node.name = object.name
    node.position.set(...object.position)
    node.rotation.set(...object.rotation)
    node.scale.set(...object.scale)
  }
  for (const geometry of built.values()) geometry.dispose()

  for (const object of doc.objects) {
    const node = existing.get(object.id) as Object3D
    const parent = (object.parent !== undefined && existing.get(object.parent)) || root
    if (node.parent !== parent) parent.add(node)
  }
}
