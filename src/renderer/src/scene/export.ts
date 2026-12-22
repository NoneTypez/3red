// GLB export spike (task 1.9): the scene document becomes binary glTF through three's GLTFExporter.
// The meshes are built by the same `syncScene` the live view uses, so the file matches the screen.

import { Group, Mesh, type MeshStandardMaterial } from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import type { SceneDocument } from '../../../shared/scene'
import { disposeTree, syncScene } from './sync'

/**
 * GLB bytes for the document: one node per object, nested as in the scene (groups are empty nodes,
 * task 4.4), with translation, rotation and scale (not a matrix). Flat-shaded meshes get faceted
 * normals (7.1). Uses FileReader, so it runs in the renderer, not in main.
 */
export async function exportGlb(doc: SceneDocument): Promise<Uint8Array> {
  const root = new Group()
  syncScene(root, doc)
  facetFlatMeshes(root)
  try {
    const result = await new GLTFExporter().parseAsync(root.children, { binary: true, trs: true })
    if (!(result instanceof ArrayBuffer)) throw new Error('GLTFExporter did not return GLB bytes')
    return new Uint8Array(result)
  } finally {
    disposeTree(root)
  }
}

/**
 * glTF has no flat-shading flag (4.3): a flat-shaded mesh gets one normal per face instead, so a
 * game engine shows the facets the app shows.
 */
function facetFlatMeshes(root: Group): void {
  root.traverse((node) => {
    if (!(node instanceof Mesh) || !(node.material as MeshStandardMaterial).flatShading) return
    // Unshared vertices: computeVertexNormals then gives each triangle its own face normal.
    if (node.geometry.index) {
      const faceted = node.geometry.toNonIndexed()
      node.geometry.dispose()
      node.geometry = faceted
    }
    node.geometry.computeVertexNormals()
  })
}
