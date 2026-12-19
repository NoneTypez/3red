// Scene geometry as three.js meshes data (task 4.1; boolean recipes since 4.5). Shared: the renderer
// draws with it, and main builds a boolean result once to refuse an empty or broken one.

import {
  BoxGeometry,
  type BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  PlaneGeometry,
  SphereGeometry,
  TorusGeometry
} from 'three'
import { ADDITION, Brush, Evaluator, INTERSECTION, SUBTRACTION } from 'three-bvh-csg'
import {
  type BooleanGeometry,
  type BooleanOperation,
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

/** Applies the recipe step by step with three-bvh-csg; every intermediate geometry is freed. */
function buildBoolean(geometry: BooleanGeometry): BufferGeometry {
  const evaluator = new Evaluator()
  evaluator.attributes = ['position', 'normal']
  evaluator.useGroups = false
  let result = new Brush(build(geometry.base))
  result.updateMatrixWorld()
  for (const step of geometry.steps) {
    const tool = new Brush(build(step.geometry))
    tool.position.set(...step.position)
    tool.rotation.set(...step.rotation)
    tool.scale.set(...step.scale)
    tool.updateMatrixWorld()
    const next = evaluator.evaluate(result, tool, csgOperations[step.operation])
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

/** Triangles in a built geometry. */
export function triangleCount(geometry: BufferGeometry): number {
  const count = geometry.index ? geometry.index.count : geometry.getAttribute('position').count
  return Math.floor(count / 3)
}
