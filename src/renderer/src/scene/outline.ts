import { EdgesGeometry, type Object3D, type Vector2 } from 'three'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { isSceneMesh } from './sync'

/** DESIGN.md `indigo`: the only colour that marks the selected object (The Live Indigo Rule). */
export const outlineColor = '#7c8cf8'

/** Edge width on screen, in CSS pixels. */
export const outlineWidth = 3

/**
 * Draws the edges of the object `id` (every mesh in its subtree) as 3 px indigo lines, after removing and
 * freeing any earlier outline under `root`. `resolution` is the drawing size in CSS pixels; the view keeps
 * it current on resize, and every line material shares it. Lines carry no `sceneId`, so `syncScene` ignores them;
 * the view clears them before every sync so none travels with a removed mesh.
 */
export function setOutline(root: Object3D, id: string | null, resolution: Vector2): void {
  const old: Object3D[] = []
  let selected: Object3D | undefined
  root.traverse((node) => {
    if (node.userData.outline) old.push(node)
    else if (id !== null && node.userData.sceneId === id) selected = node
  })
  for (const line of old as LineSegments2[]) {
    line.removeFromParent()
    line.geometry.dispose()
    line.material.dispose()
  }
  selected?.traverse((node) => {
    if (!isSceneMesh(node)) return
    const material = new LineMaterial({
      color: outlineColor,
      linewidth: outlineWidth,
      worldUnits: false
    })
    material.uniforms.resolution.value = resolution
    const line = new LineSegments2(
      new LineSegmentsGeometry().fromEdgesGeometry(new EdgesGeometry(node.geometry)),
      material
    )
    line.userData.outline = true
    node.add(line)
  })
}
