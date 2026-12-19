import {
  BoxGeometry,
  type BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  FrontSide,
  type Group,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  SphereGeometry,
  TorusGeometry
} from 'three'
import { type Geometry, materialOf, minorSegments, type SceneDocument } from '../../../shared/scene'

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

function disposeMesh(mesh: SceneMesh): void {
  mesh.geometry.dispose()
  mesh.material.dispose()
}

/**
 * Makes the children of `root` match the document: one mesh per object, matched by object id.
 * Existing meshes are updated in place, so later tasks can animate changes; removed ones are disposed.
 */
export function syncScene(root: Group, doc: SceneDocument): void {
  const wanted = new Set(doc.objects.map((o) => o.id))
  const existing = new Map<unknown, SceneMesh>()

  for (const child of [...root.children]) {
    const mesh = child as SceneMesh
    if (wanted.has(sceneId(mesh) as string)) {
      existing.set(sceneId(mesh), mesh)
    } else {
      root.remove(mesh)
      disposeMesh(mesh)
    }
  }

  for (const object of doc.objects) {
    let mesh = existing.get(object.id)
    if (!mesh) {
      // Fog fades only the floor grid; the model keeps its true colours (task 3.8).
      mesh = new Mesh(buildGeometry(object.geometry), new MeshStandardMaterial({ fog: false }))
      mesh.userData.sceneId = object.id
      root.add(mesh)
    } else if (mesh.geometry.userData.geometryKey !== geometryKey(object.geometry)) {
      mesh.geometry.dispose()
      mesh.geometry = buildGeometry(object.geometry)
    }
    // A plane has one face; it stays visible from below.
    const side = object.geometry.kind === 'plane' ? DoubleSide : FrontSide
    if (mesh.material.side !== side) {
      mesh.material.side = side
      mesh.material.needsUpdate = true
    }
    mesh.name = object.name
    mesh.position.set(...object.position)
    mesh.rotation.set(...object.rotation)
    mesh.scale.set(...object.scale)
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
}
