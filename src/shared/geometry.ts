// Scene geometry as three.js meshes data (task 4.1; boolean recipes since 4.5). Shared: the renderer
// draws with it, and main builds the three CSG parts of a boolean step to refuse an empty or no-op one.

import {
  Box3,
  BoxGeometry,
  type BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  PlaneGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3
} from 'three'
import { ADDITION, Brush, Evaluator, INTERSECTION, SUBTRACTION } from 'three-bvh-csg'
import {
  type BooleanGeometry,
  type BooleanOperation,
  type BooleanStep,
  type Geometry,
  minorSegments,
  type PrimitiveGeometry
} from './scene'

const csgOperations: Readonly<Record<BooleanOperation, number>> = {
  union: ADDITION,
  subtract: SUBTRACTION,
  intersect: INTERSECTION
}

function buildPrimitive(geometry: PrimitiveGeometry): BufferGeometry {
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
}

function evaluator(): Evaluator {
  const made = new Evaluator()
  made.attributes = ['position', 'normal']
  made.useGroups = false
  return made
}

/** The step's tool as a brush placed in the target's own space. */
function toolBrush(step: Omit<BooleanStep, 'operation'>): Brush {
  const tool = new Brush(build(step.geometry))
  tool.position.set(...step.position)
  tool.rotation.set(...step.rotation)
  tool.scale.set(...step.scale)
  tool.updateMatrixWorld()
  return tool
}

/** Applies the recipe step by step with three-bvh-csg; every intermediate geometry is freed. */
function buildBoolean(geometry: BooleanGeometry): BufferGeometry {
  const csg = evaluator()
  let result = new Brush(build(geometry.base))
  result.updateMatrixWorld()
  for (const step of geometry.steps) {
    const tool = toolBrush(step)
    const next = csg.evaluate(result, tool, csgOperations[step.operation])
    result.geometry.dispose()
    tool.geometry.dispose()
    result = next
    result.updateMatrixWorld()
  }
  // One material per object: a single draw range, no material groups.
  result.geometry.clearGroups()
  return result.geometry
}

function build(geometry: Geometry): BufferGeometry {
  return geometry.kind === 'boolean' ? buildBoolean(geometry) : buildPrimitive(geometry)
}

/** The three.js geometry for a scene geometry; `userData.geometryKey` records its source. */
export function buildGeometry(geometry: Geometry): BufferGeometry {
  const built = build(geometry)
  built.userData.geometryKey = geometryKey(geometry)
  return built
}

export function geometryKey(geometry: Geometry): string {
  return JSON.stringify(geometry)
}

/** Which of the three ways a target and a step's tool can combine hold any solid. */
export interface BooleanParts {
  /** Where both are: empty when they are apart or only touch. */
  readonly overlap: boolean
  /** The target outside the tool: empty when the tool covers it. */
  readonly targetOutside: boolean
  /** The tool outside the target: empty when the target holds it. */
  readonly toolOutside: boolean
}

/**
 * Thinner than this share of the shapes' size counts as no solid: faces that only touch can leave
 * slivers of float32 noise about 1e-7 thick, while a 0.0001 graze of a unit box is 1e-4 (review, 4.5).
 */
const SLIVER = 1e-5

/** Surface area of a built geometry. */
function surfaceArea(geometry: BufferGeometry): number {
  const position = geometry.getAttribute('position')
  const index = geometry.index
  const count = index ? index.count : position.count
  const corner = (i: number) =>
    new Vector3().fromBufferAttribute(position, index ? index.getX(i) : i)
  let total = 0
  for (let i = 0; i + 2 < count; i += 3) {
    const a = corner(i)
    total +=
      corner(i + 1)
        .sub(a)
        .cross(corner(i + 2).sub(a))
        .length() / 2
  }
  return total
}

/**
 * Whether a CSG part is a solid rather than nothing or a sliver: its mean thickness 3V/A. The part is
 * centred first: an open sliver has no true volume, and its signed volume about a far origin grows
 * with that distance instead of its thickness (review, 4.5).
 */
function isSolid(geometry: BufferGeometry, size: number): boolean {
  if (triangleCount(geometry) === 0) return false
  geometry.computeBoundingBox()
  const centre = geometry.boundingBox?.getCenter(new Vector3()) ?? new Vector3()
  geometry.translate(-centre.x, -centre.y, -centre.z)
  const area = surfaceArea(geometry)
  return area > 0 && (3 * Math.abs(meshVolume(geometry))) / area > SLIVER * size
}

/**
 * Measures a step before it is applied (review, 4.5), so a tool that is apart from the target,
 * only touches it, holds it or sits inside it is told apart at any size.
 */
export function booleanParts(target: Geometry, step: Omit<BooleanStep, 'operation'>): BooleanParts {
  const csg = evaluator()
  const base = new Brush(build(target))
  base.updateMatrixWorld()
  const tool = toolBrush(step)
  const bounds = new Box3().setFromObject(base).union(new Box3().setFromObject(tool))
  const size = Math.max(
    ...bounds.min.toArray().map(Math.abs),
    ...bounds.max.toArray().map(Math.abs)
  )
  const solid = (a: Brush, b: Brush, operation: number) => {
    const result = csg.evaluate(a, b, operation)
    const found = isSolid(result.geometry, size)
    result.geometry.dispose()
    return found
  }
  try {
    return {
      overlap: solid(base, tool, INTERSECTION),
      targetOutside: solid(base, tool, SUBTRACTION),
      toolOutside: solid(tool, base, SUBTRACTION)
    }
  } finally {
    base.geometry.dispose()
    tool.geometry.dispose()
  }
}

/** Volume enclosed by a built closed geometry (sum of signed tetrahedra). */
export function meshVolume(geometry: BufferGeometry): number {
  const position = geometry.getAttribute('position')
  const index = geometry.index
  const count = index ? index.count : position.count
  const vertex = (i: number) => (index ? index.getX(i) : i)
  let total = 0
  for (let i = 0; i + 2 < count; i += 3) {
    const a = vertex(i)
    const b = vertex(i + 1)
    const c = vertex(i + 2)
    const [ax, ay, az] = [position.getX(a), position.getY(a), position.getZ(a)]
    const [bx, by, bz] = [position.getX(b), position.getY(b), position.getZ(b)]
    const [cx, cy, cz] = [position.getX(c), position.getY(c), position.getZ(c)]
    total += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6
  }
  return total
}

/** Triangles in a built geometry. */
export function triangleCount(geometry: BufferGeometry): number {
  const count = geometry.index ? geometry.index.count : geometry.getAttribute('position').count
  return Math.floor(count / 3)
}
