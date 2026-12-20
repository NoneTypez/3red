import { EdgesGeometry, LineBasicMaterial, LineSegments, type Object3D } from 'three'
import { isSceneMesh } from './sync'

/** DESIGN.md `indigo`: the only colour that marks the selected object (The Live Indigo Rule). */
export const outlineColor = '#7c8cf8'

/**
 * Draws the edges of the object `id` (every mesh in its subtree) as indigo lines, after removing and
 * freeing any earlier outline under `root`. Lines carry no `sceneId`, so `syncScene` ignores them;
 * the view clears them before every sync so none travels with a removed mesh.
 */
export function setOutline(root: Object3D, id: string | null): void {
  const old: Object3D[] = []
  let selected: Object3D | undefined
  root.traverse((node) => {
    if (node.userData.outline) old.push(node)
    else if (id !== null && node.userData.sceneId === id) selected = node
  })
  for (const line of old as LineSegments[]) {
    line.removeFromParent()
    line.geometry.dispose()
    ;(line.material as LineBasicMaterial).dispose()
  }
  selected?.traverse((node) => {
    if (!isSceneMesh(node)) return
    const line = new LineSegments(
      new EdgesGeometry(node.geometry),
      new LineBasicMaterial({ color: outlineColor, fog: false })
    )
    line.userData.outline = true
    node.add(line)
  })
}
