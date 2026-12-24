// GLB export spike (task 1.9): the scene document becomes binary glTF through three's GLTFExporter.
// The meshes are built by the same `syncScene` the live view uses, so the file matches the screen.

import { Group, Mesh, type MeshStandardMaterial } from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js'
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js'
import type { ExportFormat } from '../../../shared/ipc'
import type { SceneDocument } from '../../../shared/scene'
import { disposeTree, syncScene } from './sync'

/**
 * GLB bytes for the document: one node per object, nested as in the scene (groups are empty nodes,
 * task 4.4), with translation, rotation and scale (not a matrix). Flat-shaded meshes get faceted
 * normals (7.1). Textures go in as PNG through a canvas, their repeat as KHR_texture_transform (11.3).
 * Uses FileReader and a canvas, so it runs in the renderer, not in main.
 */
export async function exportGlb(doc: SceneDocument): Promise<Uint8Array> {
  const root = new Group()
  syncScene(root, doc)
  prepareMeshes(root)
  try {
    const result = await new GLTFExporter().parseAsync(root.children, { binary: true, trs: true })
    if (!(result instanceof ArrayBuffer)) throw new Error('GLTFExporter did not return GLB bytes')
    return new Uint8Array(result)
  } finally {
    disposeTree(root)
  }
}

/**
 * The scene's file in the format (9.1). OBJ and STL keep only the shape: every mesh in world
 * coordinates, groups flattened, no colours (owner, 2026-12-23).
 */
export async function exportScene(doc: SceneDocument, format: ExportFormat): Promise<Uint8Array> {
  if (format === 'glb') return exportGlb(doc)
  const root = new Group()
  syncScene(root, doc)
  prepareMeshes(root)
  // Neither exporter updates matrices: they read matrixWorld as it is.
  root.updateMatrixWorld(true)
  try {
    if (format === 'stl') {
      const view = new STLExporter().parse(root, { binary: true })
      return new Uint8Array(view.buffer, view.byteOffset, view.byteLength)
    }
    // An `o <name>` line ends at a line break, so a name must not hold one. No `vt` lines: OBJ
    // keeps only the shape (owner, 2026-12-23), and texture UV would otherwise land in it (11.1).
    root.traverse((node) => {
      node.name = node.name.replace(/[\r\n]+/g, ' ')
      if (node instanceof Mesh) node.geometry.deleteAttribute('uv')
    })
    return new TextEncoder().encode(new OBJExporter().parse(root))
  } finally {
    disposeTree(root)
  }
}

/**
 * Makes the view's meshes ready for glTF. glTF has no flat-shading flag (4.3): a flat-shaded mesh
 * gets one normal per face instead, so a game engine shows the facets the app shows.
 */
function prepareMeshes(root: Group): void {
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return
    const material = node.material as MeshStandardMaterial
    // The view keeps the glow off at strength 0 (4.7); with no emissive colour the default 1 looks
    // the same and spares the file a KHR_materials_emissive_strength that validators warn about (7.2).
    material.emissiveIntensity = 1
    if (!material.flatShading) return
    // Unshared vertices: computeVertexNormals then gives each triangle its own face normal.
    if (node.geometry.index) {
      const faceted = node.geometry.toNonIndexed()
      node.geometry.dispose()
      node.geometry = faceted
    }
    node.geometry.computeVertexNormals()
  })
}
