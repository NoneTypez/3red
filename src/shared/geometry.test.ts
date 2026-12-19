import type { BufferGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import { buildGeometry, triangleCount } from './geometry'
import type { BooleanGeometry, BooleanStep, Geometry } from './scene'

/** Signed volume of a closed triangle mesh (divergence theorem); a hole shows as less volume. */
function volume(geometry: BufferGeometry): number {
  const position = geometry.getAttribute('position')
  const index = geometry.index
  const count = index ? index.count : position.count
  const at = (i: number) => {
    const v = index ? index.getX(i) : i
    return [position.getX(v), position.getY(v), position.getZ(v)] as const
  }
  let total = 0
  for (let i = 0; i < count; i += 3) {
    const [ax, ay, az] = at(i)
    const [bx, by, bz] = at(i + 1)
    const [cx, cy, cz] = at(i + 2)
    total += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6
  }
  return total
}

const cube: Geometry = { kind: 'box', width: 1, height: 1, depth: 1 }
// A 12-sided prism: its cross-section is 3 r^2 = 0.27 for r = 0.3.
const rod: Geometry = { kind: 'cylinder', radius: 0.3, height: 2, segments: 12 }

function step(operation: BooleanStep['operation'], fields: Partial<BooleanStep> = {}): BooleanStep {
  return {
    operation,
    geometry: rod,
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    ...fields
  }
}

function recipe(...steps: BooleanStep[]): BooleanGeometry {
  return { kind: 'boolean', base: cube, steps }
}

describe('boolean geometry (4.5)', () => {
  it('cuts a cylinder out of a box into a valid closed mesh', () => {
    const built = buildGeometry(recipe(step('subtract')))
    const position = built.getAttribute('position')
    expect(triangleCount(built)).toBeGreaterThan(12)
    expect(Array.from(position.array).every(Number.isFinite)).toBe(true)
    expect(volume(built)).toBeCloseTo(1 - 0.27, 3)
    built.computeBoundingBox()
    expect(built.boundingBox?.min.toArray()).toEqual([-0.5, -0.5, -0.5])
    expect(built.boundingBox?.max.toArray()).toEqual([0.5, 0.5, 0.5])
    expect(built.getAttribute('normal')).toBeDefined()
    expect(built.groups).toEqual([])
  })

  it('joins and intersects, and places the tool by its step transform', () => {
    expect(volume(buildGeometry(recipe(step('union'))))).toBeCloseTo(1 + 0.27, 3)
    expect(volume(buildGeometry(recipe(step('intersect'))))).toBeCloseTo(0.27, 3)
    // Turned onto its side (length 2 along X) and moved to x = 1: it reaches only half way in.
    const sideways = step('subtract', { position: [1, 0, 0], rotation: [0, 0, Math.PI / 2] })
    expect(volume(buildGeometry(recipe(sideways)))).toBeCloseTo(1 - 0.27 * 0.5, 3)
  })

  it('applies the steps in order and nests recipes', () => {
    const twoHoles = recipe(
      step('subtract', { position: [-0.25, 0, 0], scale: [0.5, 1, 0.5] }),
      step('subtract', { position: [0.25, 0, 0], scale: [0.5, 1, 0.5] })
    )
    expect(volume(buildGeometry(twoHoles))).toBeCloseTo(1 - 2 * 0.27 * 0.25, 3)
    const nested: BooleanGeometry = {
      kind: 'boolean',
      base: { kind: 'box', width: 2, height: 1, depth: 2 },
      steps: [{ ...step('subtract'), geometry: twoHoles }]
    }
    expect(volume(buildGeometry(nested))).toBeCloseTo(2 * 1 * 2 - (1 - 2 * 0.27 * 0.25), 3)
  })

  it('gives an empty result when the shapes do not overlap', () => {
    const apart = recipe(step('intersect', { position: [5, 0, 0] }))
    expect(triangleCount(buildGeometry(apart))).toBe(0)
  })

  it('records the recipe it was built from', () => {
    const geometry = recipe(step('subtract'))
    expect(buildGeometry(geometry).userData.geometryKey).toBe(JSON.stringify(geometry))
  })
})
