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
 * Rotations closer than this (1 - |q1 . q2|) count as the same: about 2.8e-6 rad, well under the
 * 6-place rounding, while float noise stays near 1e-16 (review, 4.4).
 */
const SAME_ROTATION = 1e-12
/** Scales closer than this on every axis count as the same. */
const SAME_SCALE = 1e-9

/** An angle folded into [-PI, PI]. */
function wrap(angle: number): number {
  return angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI))
}

/** How far apart two Euler triples are, each angle compared modulo a full turn. */
function angleDistance(a: Vec3, b: Vec3): number {
  return a.reduce((sum, v, axis) => sum + Math.abs(wrap(v - (b[axis] ?? 0))), 0)
}

/**
 * Of the two XYZ Euler triples for the same rotation, [x, y, z] and [x + PI, PI - y, z + PI], the
 * one closer to `near`: [0, 2.14, 0] stays that way instead of [-PI, 1, -PI] (review, 4.4).
 */
function closestEuler(rotation: Euler, near: Vec3): Vec3 {
  const first = vec(rotation.x, rotation.y, rotation.z)
  const second = vec(
    wrap(rotation.x + Math.PI),
    wrap(Math.PI - rotation.y),
    wrap(rotation.z + Math.PI)
  )
  return angleDistance(second, near) < angleDistance(first, near) ? second : first
}

/**
 * The local transform that keeps the node where it is in the scene once `parent` (an id, or null
 * for the scene root) becomes its parent. A rotation or scale that does not change relative to the
 * parent keeps the node's own numbers: Euler angles rebuilt from a quaternion may differ, e.g.
 * [0, PI, 0] comes back as [-PI, 0, -PI], and the agent then edits the wrong axis (review, 4.4).
 */
export function keepWorldUnder(
  nodes: readonly HierarchyNode[],
  id: string,
  parent: string | null
): Transform {
  const world = worldMatrix(nodes, id)
  const local = parent === null ? world : worldMatrix(nodes, parent).invert().multiply(world)
  const next = decompose(local)
  const node = nodes.find((n) => n.id === id)
  if (!node) return next

  const quaternion = new Quaternion()
  local.decompose(new Vector3(), quaternion, new Vector3())
  const own = new Quaternion().setFromEuler(new Euler(...node.rotation, 'XYZ'))
  const sameRotation = 1 - Math.abs(quaternion.dot(own)) < SAME_ROTATION
  const sameScale = next.scale.every(
    (v, axis) => Math.abs(v - (node.scale[axis] ?? 0)) < SAME_SCALE
  )
  return {
    position: next.position,
    rotation: sameRotation
      ? node.rotation
      : closestEuler(new Euler().setFromQuaternion(quaternion, 'XYZ'), node.rotation),
    scale: sameScale ? node.scale : next.scale
  }
}

/**
 * Whether `transform` places the node as its true matrix under `parent` does. False when that matrix
 * holds a shear (a rotation under an unequal scale), which a position, rotation and scale cannot
 * express (review, 4.5).
 */
export function matchesWorld(
  nodes: readonly HierarchyNode[],
  id: string,
  parent: string | null,
  transform: Transform
): boolean {
  const world = worldMatrix(nodes, id)
  const local = parent === null ? world : worldMatrix(nodes, parent).invert().multiply(world)
  const expected = local.elements
  const actual = localMatrix(transform).elements
  const size = Math.max(1, ...expected.map(Math.abs))
  // The transform is rounded to 6 places; a shear shows far above that.
  return expected.every((v, i) => Math.abs(v - (actual[i] ?? 0)) <= 1e-4 * size)
}

/** The node's centre in scene space. */
export function worldPosition(nodes: readonly HierarchyNode[], id: string): Vec3 {
  const p = new Vector3().setFromMatrixPosition(worldMatrix(nodes, id))
  return [p.x, p.y, p.z]
}
