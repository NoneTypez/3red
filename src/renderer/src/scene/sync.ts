import {
  BoxGeometry,
  type BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  FrontSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  SphereGeometry,
  TorusGeometry
} from 'three'
import {
  type Geometry,
  isGroup,
  type MeshObject,
  materialOf,
  minorSegments,
  type SceneDocument
} from '../../../shared/scene'

export type SceneMesh = Mesh<BufferGeometry, MeshStandardMaterial>

function sceneId(object: Object3D): unknown {
  return object.userData.sceneId
}

/** The three.js geometry for a scene geometry (task 4.1); `userData.geometryKey` records its source. */
export function buildGeometry(geometry: Geometry): BufferGeometry {
  const built = (() => {
    switch (geometry.kind) {
      case 'box':
        return new BoxGeometry(geometry.width, geometry.height, geometry.depth)
      case 'sphere':
        return new SphereGeometry(
          geometry.radius,
          geometry.segments,
          minorSegments(geometry.segments)
        )
      case 'cylinder':
        return new CylinderGeometry(
          geometry.radius,
          geometry.radius,
          geometry.height,
          geometry.segments
        )
      case 'cone':
        return new ConeGeometry(geometry.radius, geometry.height, geometry.segments)
      case 'torus':
        return new TorusGeometry(
          geometry.radius,
          geometry.tube,
          minorSegments(geometry.segments),
          geometry.segments
        )
      case 'plane':
        // Lies flat on the ground plane, facing up: the object's own rotation stays the agent's.
        return new PlaneGeometry(geometry.width, geometry.depth).rotateX(-Math.PI / 2)
    }
  })()
  built.userData.geometryKey = geometryKey(geometry)
  return built
}

function geometryKey(geometry: Geometry): string {
  return JSON.stringify(geometry)
}

export function isSceneMesh(node: Object3D): node is SceneMesh {
  return node instanceof Mesh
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
 * Existing nodes are updated in place, so later tasks can animate changes; removed ones are disposed.
 */
export function syncScene(root: Group, doc: SceneDocument): void {
  const wanted = new Map(doc.objects.map((o) => [o.id, o]))
  const existing = new Map<string, Object3D>()

  const nodes: Object3D[] = []
  root.traverse((node) => {
    if (node !== root && typeof sceneId(node) === 'string') nodes.push(node)
  })
  for (const node of nodes) {
    const id = sceneId(node) as string
    const object = wanted.get(id)
    // An object never changes between mesh and group; a mismatch means a stale node.
    if (object && isGroup(object) !== isSceneMesh(node)) {
      existing.set(id, node)
    } else {
      node.removeFromParent()
      // Its own geometry only: children with a wanted id are reattached below.
      if (isSceneMesh(node)) {
        node.geometry.dispose()
        node.material.dispose()
      }
    }
  }

  for (const object of doc.objects) {
    let node = existing.get(object.id)
    if (!node) {
      node = isGroup(object)
        ? new Group()
        : // Fog fades only the floor grid; the model keeps its true colours (task 3.8).
          new Mesh(buildGeometry(object.geometry), new MeshStandardMaterial({ fog: false }))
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
