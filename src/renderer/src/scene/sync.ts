import { BoxGeometry, type Group, Mesh, MeshStandardMaterial, type Object3D } from 'three'
import type { SceneDocument, SceneObject } from '../../../shared/scene'

type BoxMesh = Mesh<BoxGeometry, MeshStandardMaterial>

function sceneId(object: Object3D): unknown {
  return object.userData.sceneId
}

function boxGeometry({ geometry }: SceneObject): BoxGeometry {
  return new BoxGeometry(geometry.width, geometry.height, geometry.depth)
}

function sameSize(mesh: BoxMesh, { geometry }: SceneObject): boolean {
  const { width, height, depth } = mesh.geometry.parameters
  return width === geometry.width && height === geometry.height && depth === geometry.depth
}

function disposeMesh(mesh: BoxMesh): void {
  mesh.geometry.dispose()
  mesh.material.dispose()
}

/**
 * Makes the children of `root` match the document: one mesh per object, matched by object id.
 * Existing meshes are updated in place, so later tasks can animate changes; removed ones are disposed.
 */
export function syncScene(root: Group, doc: SceneDocument): void {
  const wanted = new Set(doc.objects.map((o) => o.id))
  const existing = new Map<unknown, BoxMesh>()

  for (const child of [...root.children]) {
    const mesh = child as BoxMesh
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
      mesh = new Mesh(boxGeometry(object), new MeshStandardMaterial({ fog: false }))
      mesh.userData.sceneId = object.id
      root.add(mesh)
    } else if (!sameSize(mesh, object)) {
      mesh.geometry.dispose()
      mesh.geometry = boxGeometry(object)
    }
    mesh.name = object.name
    mesh.position.set(...object.position)
    mesh.rotation.set(...object.rotation)
    mesh.scale.set(...object.scale)
    mesh.material.color.set(object.color)
  }
}
