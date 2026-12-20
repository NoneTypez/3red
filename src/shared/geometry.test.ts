import { describe, expect, it } from 'vitest'
import { booleanParts, buildGeometry, triangleCount, meshVolume as volume } from './geometry'
import type { BooleanGeometry, BooleanStep, Geometry } from './scene'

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

describe('booleanParts (4.5)', () => {
  const block: Geometry = { kind: 'box', width: 20, height: 20, depth: 20 }
  const pin: Geometry = { kind: 'cylinder', radius: 0.005, height: 1, segments: 12 }
  const placed = (geometry: Geometry, fields: Partial<BooleanStep> = {}) => ({
    ...step('subtract', fields),
    geometry
  })

  it('finds a real overlap however small', () => {
    // A pin 0.01 across, sunk 0.0005 into the top of a block 20 across.
    expect(booleanParts(block, placed(pin, { position: [0, 10.4995, 0] }))).toEqual({
      overlap: true,
      targetOutside: true,
      toolOutside: true
    })
  })

  it('counts faces that only touch as apart, also when turned', () => {
    const plate: Geometry = { kind: 'box', width: 10, height: 0.1, depth: 10 }
    const cutter: Geometry = { kind: 'box', width: 4, height: 2, depth: 4 }
    expect(
      booleanParts(plate, placed(cutter, { position: [1.3, 1.05, 2.7], rotation: [0, 0.7, 0] }))
        .overlap
    ).toBe(false)
    const nub: Geometry = { kind: 'box', width: 0.5, height: 0.5, depth: 0.5 }
    expect(booleanParts(block, placed(nub, { position: [10.25, 0, 0] })).overlap).toBe(false)
    expect(booleanParts(block, placed(nub, { position: [30, 0, 0] })).overlap).toBe(false)
  })

  it('counts a ring lying on the top as apart, away from the origin too', () => {
    // An open one-triangle sliver: its signed volume about the origin is not its thickness.
    const ring: Geometry = { kind: 'torus', radius: 1, tube: 0.2, segments: 12 }
    const lying = { position: [0, 10.2, 0], rotation: [Math.PI / 2, 0, 0] } as const
    expect(booleanParts(block, placed(ring, lying))).toEqual({
      overlap: false,
      targetOutside: true,
      toolOutside: true
    })
  })

  it('shrinks a stretched tool by the gap in the target space, not in its own', () => {
    // A unit box stretched 100 along x, sunk 0.005 into a unit box: the gap (about 0.001) must not
    // grow 100 times with the step's scale.
    const stretched = { position: [50.495, 0, 0], scale: [100, 0.1, 0.1] } as const
    expect(booleanParts(cube, placed(cube, stretched)).overlap).toBe(true)
  })

  it('finds a small overlap on a small target, with no size floor', () => {
    // A block 0.2 across (scale 100 in the scene) and a pin sunk 0.000003 into its top.
    const small: Geometry = { kind: 'box', width: 0.2, height: 0.2, depth: 0.2 }
    const thin: Geometry = { kind: 'cylinder', radius: 0.0002, height: 0.01, segments: 12 }
    expect(booleanParts(small, placed(thin, { position: [0, 0.104997, 0] })).overlap).toBe(true)
  })

  it('tells a tool inside the target and a tool covering it', () => {
    expect(booleanParts(block, placed(pin)).toolOutside).toBe(false)
    const big: Geometry = { kind: 'box', width: 30, height: 30, depth: 30 }
    expect(booleanParts(block, placed(big)).targetOutside).toBe(false)
  })
})
