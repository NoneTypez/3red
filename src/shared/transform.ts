// Object hierarchy math (task 4.4): world transforms and "keep transform" when an object changes
// parent. three.js math classes only (no rendering), so main and the renderer share the same numbers.

import { Euler, Matrix4, Quaternion, Vector3 } from 'three'

type Vec3 = readonly [number, number, number]

export interface Transform {
  position: Vec3
  rotation: Vec3
  scale: Vec3
}

/** The fields hierarchy math needs; SceneObject has them all. */
export interface HierarchyNode extends Transform {
  readonly id: string
  readonly parent?: string
}

/** Decimal places kept after a recomputed transform: drops float noise such as 0.30000000000000004. */
const PLACES = 6

function round(value: number): number {
  const rounded = Number(value.toFixed(PLACES))
  // -0 reads oddly in list_objects.
  return rounded === 0 ? 0 : rounded
}

/** A vector rounded like every recomputed transform. */
export function vec(x: number, y: number, z: number): Vec3 {
  return [round(x), round(y), round(z)]
}

export function localMatrix(node: Transform): Matrix4 {
  return new Matrix4().compose(
    new Vector3(...node.position),
    new Quaternion().setFromEuler(new Euler(...node.rotation, 'XYZ')),
    new Vector3(...node.scale)
  )
}

/** The node's matrix in scene space: its local matrix under every ancestor's. */
export function worldMatrix(nodes: readonly HierarchyNode[], id: string): Matrix4 {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const matrix = new Matrix4()
  const seen = new Set<string>()
  let current = byId.get(id)
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    matrix.premultiply(localMatrix(current))
    current = current.parent === undefined ? undefined : byId.get(current.parent)
  }
  return matrix
}

/** Position, Euler XYZ rotation and scale of a matrix, rounded. A shear (from a rotation under an
 * unequal scale) cannot be kept: the nearest transform without it is returned (owner, 4.4). */
export function decompose(matrix: Matrix4): Transform {
  const position = new Vector3()
  const quaternion = new Quaternion()
  const scale = new Vector3()
  matrix.decompose(position, quaternion, scale)
  const rotation = new Euler().setFromQuaternion(quaternion, 'XYZ')
  return {
    position: vec(position.x, position.y, position.z),
    rotation: vec(rotation.x, rotation.y, rotation.z),
    scale: vec(scale.x, scale.y, scale.z)
  }
}

/**
 * The local transform that keeps the node where it is in the scene once `parent` (an id, or null
 * for the scene root) becomes its parent.
 */
export function keepWorldUnder(
  nodes: readonly HierarchyNode[],
  id: string,
  parent: string | null
): Transform {
  const world = worldMatrix(nodes, id)
  if (parent === null) return decompose(world)
  return decompose(worldMatrix(nodes, parent).invert().multiply(world))
}

/** The node's centre in scene space. */
export function worldPosition(nodes: readonly HierarchyNode[], id: string): Vec3 {
  const p = new Vector3().setFromMatrixPosition(worldMatrix(nodes, id))
  return [p.x, p.y, p.z]
}
