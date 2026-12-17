// GLB export spike (task 1.9): the scene document becomes binary glTF through three's GLTFExporter.
// The meshes are built by the same `syncScene` the live view uses, so the file matches the screen.

import { type BoxGeometry, Group, type Mesh, type MeshStandardMaterial } from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import type { SceneDocument } from '../../../shared/scene'
import { syncScene } from './sync'

/**
 * GLB bytes for the document: one top-level node per object, with translation, rotation and scale
 * (not a matrix). Uses FileReader, so it runs in the renderer, not in main.
 */
export async function exportGlb(doc: SceneDocument): Promise<Uint8Array> {
  const root = new Group()
  syncScene(root, doc)
  try {
    const result = await new GLTFExporter().parseAsync(root.children, { binary: true, trs: true })
    if (!(result instanceof ArrayBuffer)) throw new Error('GLTFExporter did not return GLB bytes')
    return new Uint8Array(result)
  } finally {
    for (const child of root.children) {
      const mesh = child as Mesh<BoxGeometry, MeshStandardMaterial>
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
  }
}
