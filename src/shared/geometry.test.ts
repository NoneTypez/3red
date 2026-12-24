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

describe('extrude geometry (13.3)', () => {
  // A triangle with a notch: 5 points, not convex.
  const points = [
    [0, 0],
    [4, 0],
    [4, 2],
    [2, 1],
    [0, 2]
  ] as const

  it('extrudes the outline along Z, centred on its bounds, with flat caps and no bevel', () => {
    const built = buildGeometry({ kind: 'extrude', points, depth: 0.5 })
    // 2 caps of n - 2 triangles and n sides of 2.
    expect(triangleCount(built)).toBe(2 * 3 + 2 * 5)
    built.computeBoundingBox()
    expect(built.boundingBox?.min.toArray()).toEqual([-2, -1, -0.25])
    expect(built.boundingBox?.max.toArray()).toEqual([2, 1, 0.25])
    // Area 8 - 2 (the notch) = 6, times the depth.
    expect(volume(built)).toBeCloseTo(3, 6)
    expect(built.groups).toEqual([])
  })

  it('faces outward for a clockwise outline too', () => {
    const reversed = buildGeometry({ kind: 'extrude', points: [...points].reverse(), depth: 0.5 })
    expect(volume(reversed)).toBeCloseTo(3, 6)
  })

  it('works as a boolean target and as its tool', () => {
    const prism: Geometry = { kind: 'extrude', points, depth: 0.5 }
    const cut = buildGeometry({ kind: 'boolean', base: prism, steps: [step('subtract')] })
    expect(volume(cut)).toBeLessThan(3)
    expect(volume(cut)).toBeGreaterThan(2)
    const carved = buildGeometry({
      kind: 'boolean',
      base: cube,
      steps: [step('subtract', { geometry: prism, scale: [0.1, 0.1, 4] })]
    })
    // The prism, scaled to 0.4 x 0.2 x 2, cuts through the cube: area 0.06, length 1.
    expect(volume(carved)).toBeCloseTo(1 - 0.06, 3)
  })
})

describe('lathe geometry (13.4)', () => {
  // A cylinder of radius 1 and height 2: its 12-sided cross-section is 3 r^2 = 3.
  const can = [
    [0, 0],
    [1, 0],
    [1, 2],
    [0, 2]
  ] as const

  function zeroAreaTriangles(geometry: ReturnType<typeof buildGeometry>): number {
    const position = geometry.getAttribute('position')
    let count = 0
    for (let v = 0; v < position.count; v += 3) {
      const [a, b, c] = [v, v + 1, v + 2].map((i) => [
        position.getX(i),
        position.getY(i),
        position.getZ(i)
      ])
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
      const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
      if (n[0] === 0 && n[1] === 0 && n[2] === 0) count++
    }
    return count
  }

  it('turns the profile about Y, centred along Y only, without the triangles at the axis', () => {
    const built = buildGeometry({ kind: 'lathe', points: can, segments: 12 })
    // 3 profile segments x 12 x 2 triangles, less the 12 flat ones on each end at the axis.
    expect(triangleCount(built)).toBe(3 * 12 * 2 - 2 * 12)
    expect(zeroAreaTriangles(built)).toBe(0)
    built.computeBoundingBox()
    expect(built.boundingBox?.min.y).toBeCloseTo(-1, 6)
    expect(built.boundingBox?.max.y).toBeCloseTo(1, 6)
    expect(built.boundingBox?.max.x).toBeCloseTo(1, 6)
    expect(volume(built)).toBeCloseTo(6, 5)
  })

  it('keeps the axis where it is: an off-centre profile is not moved sideways', () => {
    const ring = buildGeometry({
      kind: 'lathe',
      points: [
        [1, 0],
        [2, 0],
        [2, 1],
        [1, 1],
        [1, 0]
      ],
      segments: 12
    })
    ring.computeBoundingBox()
    expect(ring.boundingBox?.max.x).toBeCloseTo(2, 6)
    expect(ring.boundingBox?.min.x).toBeCloseTo(-2, 6)
    // 12-gon areas 3 x (4 - 1), height 1.
    expect(volume(ring)).toBeCloseTo(9, 5)
  })

  it('keeps the axis on the origin with odd segments, though x/z bounds come out uneven', () => {
    const five = buildGeometry({ kind: 'lathe', points: can, segments: 5 })
    five.computeBoundingBox()
    // three puts the first slice on +Z; with 5 the far side reaches only cos 144 deg.
    expect(five.boundingBox?.max.z).toBeCloseTo(1, 6)
    expect(five.boundingBox?.min.z).toBeCloseTo(Math.cos((4 * Math.PI) / 5), 6)
  })

  it('faces outward whichever way the profile runs', () => {
    const reversed = buildGeometry({ kind: 'lathe', points: [...can].reverse(), segments: 12 })
    expect(volume(reversed)).toBeCloseTo(6, 5)
    const ring = [
      [1, 0],
      [1, 1],
      [2, 1],
      [2, 0],
      [1, 0]
    ] as const
    expect(volume(buildGeometry({ kind: 'lathe', points: ring, segments: 12 }))).toBeCloseTo(9, 5)
  })

  it('builds an open profile as a shell without flat triangles', () => {
    const vase = buildGeometry({
      kind: 'lathe',
      points: [
        [0, 0],
        [1, 0.2],
        [0.6, 1],
        [0.8, 1.6]
      ],
      segments: 8
    })
    expect(triangleCount(vase)).toBe(3 * 8 * 2 - 8)
    expect(zeroAreaTriangles(vase)).toBe(0)
  })

  it('works as a boolean target and as its tool', () => {
    const lathe: Geometry = { kind: 'lathe', points: can, segments: 12 }
    const cut = buildGeometry({ kind: 'boolean', base: lathe, steps: [step('subtract')] })
    // The rod (cross-section 0.27) runs through the can along Y for its whole height 2.
    expect(volume(cut)).toBeCloseTo(6 - 0.54, 3)
    const carved = buildGeometry({
      kind: 'boolean',
      base: cube,
      steps: [step('subtract', { geometry: lathe, scale: [0.2, 1, 0.2] })]
    })
    // The can, scaled to radius 0.2, height 2, cuts through the cube: 3 x 0.04 x 1.
    expect(volume(carved)).toBeCloseTo(1 - 0.12, 3)
  })
})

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
